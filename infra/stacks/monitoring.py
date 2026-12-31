"""수집 중단 경보 — 매시 정각 수집의 성공 로그가 끊기면 SNS 이메일로 알린다.

실패 로그가 아니라 성공 로그의 부재를 본다. 태스크나 스케줄러가 멈추면 실패 로그도 남지 않는다."""
from aws_cdk import (
    Annotations, Duration,
    aws_cloudwatch as cw, aws_cloudwatch_actions as cw_actions,
    aws_logs as logs, aws_sns as sns, aws_sns_subscriptions as subs,
)
from constructs import Construct

ALARM_NAME = "youtube-trends-collection-stalled"
# backend/app/collector/run.py의 성공 로그 문구와 같아야 한다(tests/test_monitoring.py가 확인).
COLLECT_DONE_TEXT = "collect done bucket="


def add_collection_alarm(scope: Construct, log_group: logs.ILogGroup,
                         email: str | None) -> cw.Alarm:
    success = logs.MetricFilter(
        scope, "CollectSuccessFilter", log_group=log_group,
        filter_pattern=logs.FilterPattern.all_terms(COLLECT_DONE_TEXT),
        metric_namespace="YoutubeTrends", metric_name="CollectSuccess",
        metric_value="1", default_value=0,
    ).metric(statistic="Sum", period=Duration.minutes(5))

    # 정각 간격 60분 + 스케줄러 지연 허용 5분(misfire_grace_time) + 로그·지표 지연 여유 10분.
    # 주기를 1시간으로 두면 CloudWatch가 3시간치를 조회해 알림이 늦어지므로 5분으로 나눈다.
    alarm = success.create_alarm(
        scope, "CollectionStalledAlarm", alarm_name=ALARM_NAME,
        alarm_description="No successful hourly collection for 75 minutes. "
                          "See docs/runbooks/collection-alarm.md",
        threshold=1, comparison_operator=cw.ComparisonOperator.LESS_THAN_THRESHOLD,
        evaluation_periods=15,
        treat_missing_data=cw.TreatMissingData.BREACHING)

    topic = sns.Topic(scope, "AlarmTopic", display_name="YouTube Trends")
    action = cw_actions.SnsAction(topic)
    alarm.add_alarm_action(action)
    alarm.add_ok_action(action)

    email = (email or "").strip()
    if email:
        topic.add_subscription(subs.EmailSubscription(email))
    else:
        Annotations.of(scope).add_warning_v2(
            "youtube-trends:alarm-email",
            "ALARM_EMAIL이 비어 있어 수집 중단 경보가 이메일로 발송되지 않는다")
    return alarm
