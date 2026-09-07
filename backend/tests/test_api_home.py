from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.store import keys
from app.store.table import TrendStore


def _now():
    """테스트별 기준 시각 — 모듈 로드 시각과 요청 시각의 간격이 벌어지면
    viewsPerHour 정확 일치 단언이 흔들리므로 테스트 안에서 새로 잡는다."""
    return datetime.now(timezone.utc)


def card(video_id, rank, views=100, category_id="10", category="음악"):
    return {"rank": rank, "videoId": video_id, "title": f"제목-{video_id}",
            "channel": "채널", "views": views, "likes": 1, "category": category,
            "categoryId": category_id, "thumbnail": "http://t/img.jpg",
            "publishedAt": ""}


def make_client(table, bedrock_token=""):
    settings = Settings(table_name="t", yt_api_key="x",
                        bedrock_token=bedrock_token, collect_enabled=False)
    app = create_app(settings, store=TrendStore(table), yt=object())
    return TestClient(app), TrendStore(table)


def test_home_409_without_snapshot(table):
    client, _ = make_client(table)
    res = client.get("/api/home")
    assert res.status_code == 409
    assert res.json() == {"error": "표시할 목록이 아직 없습니다"}


def test_home_hero_rows_and_insights(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW - timedelta(hours=2),
                       [card("video-a", 1, views=100), card("video-b", 5)])
    store.put_snapshot("all", NOW,
                       [card("video-a", 1, views=700), card("video-b", 2),
                        card("video-c", 3, category_id="20", category="게임")])
    store.put_snapshot("10", NOW, [card("video-a", 1, views=700)])

    body = client.get("/api/home").json()

    assert body["tagged"] is False
    assert body["llmEnabled"] is False
    assert body["capturedAt"]

    hero = body["hero"]
    assert hero["videoId"] == "video-a"
    assert hero["heroThumbnail"] == "https://i.ytimg.com/vi/video-a/maxresdefault.jpg"
    assert hero["tenureHours"] >= 1

    rows = {r["kind"]: r for r in body["rows"]}
    assert rows["top10"]["items"][0]["videoId"] == "video-a"
    # 가속: video-a만 viewsPerHour 양수(600/2h=300)
    assert rows["accel"]["items"][0]["videoId"] == "video-a"
    assert rows["accel"]["items"][0]["viewsPerHour"] == 300
    assert rows["category"]["categoryId"] == "10"
    assert "음악" in rows["category"]["title"]

    joined = " ".join(body["insights"])
    assert "3계단 상승" in joined          # video-b: 5위 -> 2위
    assert "새 진입 1편" in joined          # video-c
    assert "음악" in joined                 # 최다 카테고리 점유


def test_home_first_snapshot_has_no_accel_row(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    body = client.get("/api/home").json()
    kinds = [r["kind"] for r in body["rows"]]
    assert "top10" in kinds and "accel" not in kinds
    # 파생 전원 null — 상승/가속/신규 칩은 없어야 한다
    assert all("상승" not in s and "새 진입" not in s for s in body["insights"])


def test_home_hero_tenure_counts_consecutive_buckets(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    for off in (2, 1, 0):
        ts = NOW - timedelta(hours=off)
        store.put_video_points(ts.strftime("%Y-%m-%dT%H"), ts,
                               [{"videoId": "video-a", "rank": 1, "views": 10}])
    body = client.get("/api/home").json()
    assert body["hero"]["tenureHours"] == 3


def test_home_merges_tags_topic_and_vibe_rows(table):
    NOW = _now()
    client, store = make_client(table)
    cards = [card(f"video-{i:02d}", i) for i in range(1, 7)]
    store.put_snapshot("all", NOW, cards)
    bucket = keys.hour_bucket(NOW)
    tags = {f"video-{i:02d}": {"topics": ["먹방"], "age": "20대", "vibe": "도파민"}
            for i in range(1, 4)}
    store.put_tags(bucket, tags, NOW)

    body = client.get("/api/home").json()

    assert body["tagged"] is True
    rows = {r["kind"]: r for r in body["rows"]}
    assert rows["topic"]["title"] == "#먹방"
    assert len(rows["topic"]["items"]) == 3
    assert rows["vibe"]["title"] == "도파민 충전소"
    assert len(rows["vibe"]["items"]) == 3
    assert "age" not in rows  # 연령대 행은 제거됐다
    assert rows["top10"]["items"][0]["tags"] == {
        "topics": ["먹방"], "age": "20대", "vibe": "도파민"}
    # 태그 없는 카드에는 tags 필드가 없다
    assert "tags" not in rows["top10"]["items"][5]


def test_home_llm_enabled_flag_follows_token(table):
    NOW = _now()
    client, store = make_client(table, bedrock_token="tok")
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    assert client.get("/api/home").json()["llmEnabled"] is True


def test_home_never_uses_self_as_baseline(table):
    """수집이 한 사이클 빠져 최신 스냅샷이 1~4시간 전 버킷이면, 자기 자신과
    비교해 delta=0/viewsPerHour=0(가짜 실측)이 되면 안 된다 — 전부 null."""
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW - timedelta(hours=2), [card("video-a", 1)])
    body = client.get("/api/home").json()
    hero = body["hero"]
    assert hero["baseline"] is None
    assert hero["prevRank"] is None and hero["delta"] is None
    assert hero["viewsPerHour"] is None
    assert all(r["kind"] != "accel" for r in body["rows"])
    assert all("새 진입" not in s for s in body["insights"])


def test_home_hero_tenure_breaks_on_gap(table):
    """간격 2시간 초과는 연속으로 보지 않는다 — (5h, 1h, 0h)면 최근 런은 2."""
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    for off in (5, 1, 0):
        ts = NOW - timedelta(hours=off)
        store.put_video_points(ts.strftime("%Y-%m-%dT%H"), ts,
                               [{"videoId": "video-a", "rank": 1, "views": 10}])
    body = client.get("/api/home").json()
    assert body["hero"]["tenureHours"] == 2


def test_home_hero_thumbnail_rejects_malformed_video_id(table):
    """후행 개행 등 형태 위반 videoId로는 maxres URL을 조립하지 않는다."""
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a\n", 1)])
    body = client.get("/api/home").json()
    assert body["hero"]["heroThumbnail"] == "http://t/img.jpg"


def test_home_response_is_cached_within_ttl(table):
    """홈 응답은 프로세스 내 30초 캐시된다 — 사이 데이터 변화가 즉시 반영되지
    않아도 된다(수집은 시간 단위, 프론트 폴링은 60초)."""
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    first = client.get("/api/home").json()
    assert first["tagged"] is False
    store.put_tags(keys.hour_bucket(NOW), {"video-a": {
        "topics": ["먹방"], "age": "20대", "vibe": "몰입"}}, NOW)
    second = client.get("/api/home").json()
    assert second["tagged"] is False  # 캐시 히트 — 재조합하지 않았다


def test_home_includes_region_and_spotlight_rows(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    store.put_snapshot("rgn-US", NOW, [card("video-us", 1)])
    store.put_snapshot("spot-aws", NOW, [card("video-aws", 1)])
    store.put_snapshot("spot-openai", NOW, [card("video-oai", 1)])

    body = client.get("/api/home").json()
    rows = {r["kind"]: r for r in body["rows"]}

    assert rows["region"]["regionCode"] == "US"
    assert rows["region"]["title"] == "미국은 지금"
    assert rows["region"]["items"][0]["videoId"] == "video-us"
    spots = [r for r in body["rows"] if r["kind"] == "spotlight"]
    assert [(r["spotId"], r["title"]) for r in spots] == [
        ("aws", "AWS 인기 영상"), ("openai", "OpenAI 인기 영상")]
    assert spots[0]["items"][0]["videoId"] == "video-aws"
    # 순서: AWS 스포트라이트가 맨 하단(국가 뒤)
    kinds = [r["kind"] for r in body["rows"]]
    assert kinds.index("region") < kinds.index("spotlight")
    assert kinds[-1] == "spotlight"


def test_home_top10_row_carries_up_to_twenty(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card(f"video-{i:02d}", i) for i in range(1, 31)])
    body = client.get("/api/home").json()
    top = next(r for r in body["rows"] if r["kind"] == "top10")
    assert len(top["items"]) == 20  # 사이드바 주제 뷰(TOP 20)용 — 홈은 10개로 표시


def test_home_includes_music_chart_row(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    store.put_snapshot("chart-songs", NOW, [card("video-song", 1)])
    store.put_snapshot("chart-live", NOW, [card("video-live", 1)])
    body = client.get("/api/home").json()
    charts = [r for r in body["rows"] if r["kind"] == "chart"]
    assert [c["chartId"] for c in charts] == ["songs", "live"]  # 정의 순서 유지
    assert charts[0]["title"] == "YouTube Music · 인기곡 (주간)"
    assert charts[0]["items"][0]["videoId"] == "video-song"


def test_home_exposes_channel_ranking(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    store.put_snapshot("chan-top", NOW, [{
        "rank": 1, "channelId": "ch-1", "name": "채널명", "thumbnail": "",
        "subscribers": None, "totalViews": 5, "trendingCount": 2,
        "trendingViews": 100, "topVideoId": "video-a", "topVideoTitle": "t"}])
    body = client.get("/api/home").json()
    assert body["channels"][0]["name"] == "채널명"
    assert body["channels"][0]["subscribers"] is None  # 비공개는 null 유지


def test_home_channels_null_without_snapshot(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [card("video-a", 1)])
    assert client.get("/api/home").json()["channels"] is None


def test_home_new_and_climb_rows(table):
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW - timedelta(hours=2), [
        card("video-a", 5), card("video-b", 8), card("video-c", 1)])
    store.put_snapshot("all", NOW, [
        card("video-a", 1), card("video-b", 2), card("video-c", 3),
        card("video-d", 4), card("video-e", 5)])
    body = client.get("/api/home").json()
    rows = {r["kind"]: r for r in body["rows"]}
    # 첫 진입: d, e (기준선에 없던 영상), 전체 순위 순
    assert [c["videoId"] for c in rows["new"]["items"]] == ["video-d", "video-e"]
    # 역주행: b(+6) > a(+4), 하락한 c는 제외
    assert [c["videoId"] for c in rows["climb"]["items"]] == ["video-b", "video-a"]
    assert rows["climb"]["title"] == "순위 역주행"


# ---------- 분야 분포(categoryShares) ----------

def test_home_category_shares_follow_category_order_with_zeros(table):
    """8분야 정의 순서 그대로 8개 항목 — 등장하지 않은 분야도 count 0으로 실린다.
    순서가 곧 프론트 색 슬롯이므로 생략·재정렬하지 않는다."""
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [
        card("video-a", 1, category_id="10"), card("video-b", 2, category_id="10"),
        card("video-c", 3, category_id="20", category="게임")])
    shares = client.get("/api/home").json()["categoryShares"]
    assert [s["id"] for s in shares] == ["10", "20", "24", "25", "17", "1", "28", "23"]
    assert shares[0] == {"id": "10", "name": "음악", "count": 2}
    assert shares[1] == {"id": "20", "name": "게임", "count": 1}
    assert all(s["count"] == 0 for s in shares[2:])
    assert sum(s["count"] for s in shares) == 3


def test_home_category_shares_append_other_only_when_present(table):
    """8분야 밖 categoryId(예: 22 인물/블로그)는 '기타' 한 항목으로 맨 뒤에 합산된다."""
    NOW = _now()
    client, store = make_client(table)
    store.put_snapshot("all", NOW, [
        card("video-a", 1, category_id="10"),
        card("video-b", 2, category_id="22", category="인물/블로그"),
        card("video-c", 3, category_id="22", category="인물/블로그")])
    shares = client.get("/api/home").json()["categoryShares"]
    assert len(shares) == 9
    assert shares[-1] == {"id": "", "name": "기타", "count": 2}


# ---------- 순위 스파크라인(rankHistory) ----------

def _put_point(store, video_id, ts, rank):
    store.put_video_points(ts.strftime("%Y-%m-%dT%H"), ts,
                           [{"videoId": video_id, "rank": rank, "views": 10}])


def test_home_top10_carries_recent_rank_history(table):
    """top10 행 앞 10개 카드에만 최근 6시간 순위 시계열이 붙는다(시간 오름차순).
    기록 없는 카드는 빈 배열(실측 없음), 11번째 이후·다른 행 카드에는 키 자체가 없다."""
    NOW = _now()
    client, store = make_client(table)
    cards = [card(f"video-{i:02d}", i) for i in range(1, 13)]
    store.put_snapshot("all", NOW, cards)
    store.put_snapshot("10", NOW, [card("video-01", 1)])
    for off, rank in ((2, 5), (1, 3), (0, 1)):
        _put_point(store, "video-01", NOW - timedelta(hours=off), rank)
    # 6시간 창 밖의 포인트는 제외된다
    _put_point(store, "video-01", NOW - timedelta(hours=8), 20)

    body = client.get("/api/home").json()
    rows = {r["kind"]: r for r in body["rows"]}
    top = rows["top10"]["items"]

    hist = top[0]["rankHistory"]
    assert [p["rank"] for p in hist] == [5, 3, 1]
    assert [p["ts"] for p in hist] == sorted(p["ts"] for p in hist)
    assert all(set(p) == {"ts", "rank"} for p in hist)
    assert top[1]["rankHistory"] == []
    assert all("rankHistory" in c for c in top[:10])
    assert all("rankHistory" not in c for c in top[10:])
    # 같은 카드 dict가 분야 행에도 실리지만 스파크라인은 top10 행에만 붙는다
    assert "rankHistory" not in rows["category"]["items"][0]


class _FlakyHistoryStore(TrendStore):
    """특정 영상의 시계열 Query만 실패하는 스토어 — DynamoDB 스로틀·부분 장애 모사."""

    def __init__(self, table, failing_ids):
        super().__init__(table)
        self.failing_ids = set(failing_ids)

    def video_history(self, video_id, since, until):
        if video_id in self.failing_ids:
            raise RuntimeError("ProvisionedThroughputExceededException")
        return super().video_history(video_id, since, until)


def test_home_rank_history_query_failure_is_isolated(table):
    """스파크라인 Query 한 건이 실패해도 홈은 200으로 내려간다 — 실패한 카드만
    rankHistory 키가 빠지고(빈 배열 = '기록 없음' 과 구분), 나머지 카드는 정상이다."""
    NOW = _now()
    settings = Settings(table_name="t", yt_api_key="x", bedrock_token="", collect_enabled=False)
    store = _FlakyHistoryStore(table, failing_ids={"video-02"})
    client = TestClient(create_app(settings, store=store, yt=object()))
    store.put_snapshot("all", NOW, [card(f"video-{i:02d}", i) for i in range(1, 4)])
    _put_point(store, "video-01", NOW, 1)
    _put_point(store, "video-02", NOW, 2)

    res = client.get("/api/home")
    assert res.status_code == 200
    top = {c["videoId"]: c for c in res.json()["rows"][0]["items"]}
    assert [p["rank"] for p in top["video-01"]["rankHistory"]] == [1]
    assert "rankHistory" not in top["video-02"]
    assert top["video-03"]["rankHistory"] == []
