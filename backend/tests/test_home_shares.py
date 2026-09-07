"""home.build_category_shares 순수 함수 테스트."""
from app.home import build_category_shares


def test_build_category_shares_null_safe_and_ordered():
    items = [
        {"categoryId": "20"}, {"categoryId": "20"}, {"categoryId": "10"},
        {"categoryId": None}, {},  # categoryId 없음 → 기타
        {"categoryId": "99"},
    ]
    out = build_category_shares(items)
    assert [s["id"] for s in out] == ["10", "20", "24", "25", "17", "1", "28", "23", ""]
    assert out[0]["count"] == 1 and out[1]["count"] == 2
    assert out[-1] == {"id": "", "name": "기타", "count": 3}


def test_build_category_shares_empty_input_has_no_other():
    out = build_category_shares([])
    assert len(out) == 8
    assert all(s["count"] == 0 for s in out)
