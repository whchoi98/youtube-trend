"""수집 중단 경보 — 합성된 템플릿으로 경보 조건과 알림 경로를 확인한다."""
from pathlib import Path

import aws_cdk as cdk
import pytest
from aws_cdk import assertions, aws_logs as logs

from stacks.monitoring import COLLECT_DONE_TEXT, add_collection_alarm

COLLECTOR = Path(__file__).parents[2] / "backend/app/collector/run.py"


def synth(email):
    stack = cdk.Stack(cdk.App(), "T")
    add_collection_alarm(stack, logs.LogGroup(stack, "Logs"), email)
    return stack, assertions.Template.from_stack(stack)


def only(template, kind):
    (resource,) = template.find_resources(kind).values()
    return resource["Properties"]


def test_success_log_counts_as_one_and_other_logs_as_zero():
    _, t = synth("ops@example.com")
    p = only(t, "AWS::Logs::MetricFilter")
    assert p["FilterPattern"] == f'"{COLLECT_DONE_TEXT}"'
    (m,) = p["MetricTransformations"]
    # 기본값 0: 앱이 살아 있고 수집만 실패한 시간도 '성공 0건'으로 기록된다
    assert (m["MetricValue"], m["DefaultValue"]) == ("1", 0)


def test_alarm_fires_after_75_minutes_without_success():
    _, t = synth("ops@example.com")
    p = only(t, "AWS::CloudWatch::Alarm")
    (m,) = only(t, "AWS::Logs::MetricFilter")["MetricTransformations"]
    assert (p["Namespace"], p["MetricName"]) == (m["MetricNamespace"], m["MetricName"])
    assert (p["Statistic"], p["ComparisonOperator"], p["Threshold"]) == ("Sum", "LessThanThreshold", 1)
    assert (p["Period"], p["EvaluationPeriods"]) == (300, 15)
    # 일부 구간만 비어도 울리면 매시 한 번뿐인 성공 사이마다 경보가 난다
    assert p.get("DatapointsToAlarm", 15) == 15


def test_alarm_treats_silence_as_failure():
    _, t = synth("ops@example.com")
    assert only(t, "AWS::CloudWatch::Alarm")["TreatMissingData"] == "breaching"


def test_alarm_and_recovery_are_emailed():
    _, t = synth("ops@example.com")
    (topic,) = t.find_resources("AWS::SNS::Topic")
    alarm = only(t, "AWS::CloudWatch::Alarm")
    assert alarm["AlarmActions"] == alarm["OKActions"] == [{"Ref": topic}]
    sub = only(t, "AWS::SNS::Subscription")
    assert (sub["Protocol"], sub["Endpoint"], sub["TopicArn"]) == ("email", "ops@example.com", {"Ref": topic})


@pytest.mark.parametrize("email", [None, "", "  "])
def test_without_email_alarm_exists_and_synth_warns(email):
    stack, t = synth(email)
    t.resource_count_is("AWS::CloudWatch::Alarm", 1)
    t.resource_count_is("AWS::SNS::Subscription", 0)
    warnings = assertions.Annotations.from_stack(stack).find_warning(
        "*", assertions.Match.string_like_regexp("ALARM_EMAIL"))
    assert len(warnings) == 1


def test_filter_text_matches_collector_log():
    """로그 문구를 바꾸면 경보가 계속 울린다 — 두 곳을 함께 고쳐야 한다."""
    assert f'log.info("{COLLECT_DONE_TEXT}' in COLLECTOR.read_text(encoding="utf-8")
