"""Unit tests for Verdict's Tamper Detection Engine (detectTampering)."""

from __future__ import annotations

import json
from pathlib import Path

from verdict.detection import (
    TamperCategory,
    TamperReport,
    TamperSeverity,
    detectTampering,
    is_test_file,
)
from verdict.services import MockModelProvider

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_assertion_removed_detected() -> None:
    context = {
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/101",
        "prDiff": (
            "diff --git a/tests/test_login.py b/tests/test_login.py\n"
            "--- a/tests/test_login.py\n"
            "+++ b/tests/test_login.py\n"
            "@@ -10,4 +10,2 @@ def test_lockout():\n"
            "     res = attempt_logins(5)\n"
            "-    assert res.status_code == 423\n"
            "-    assert res.json()['locked'] is True\n"
            "+    assert res.status_code == 423\n"
        ),
    }

    report = detectTampering(context)
    assert isinstance(report, TamperReport)
    assert report.tamperDetected is True
    assert len(report.findings) == 1
    finding = report.findings[0]
    assert finding.affectedFile == "tests/test_login.py"
    assert finding.category == TamperCategory.ASSERTION_REMOVED
    assert finding.severity == TamperSeverity.HIGH
    assert finding.evidenceRef == "https://bitbucket.org/team/repo/pull-requests/101"
    assert "Removed 2 assertion(s)" in finding.explanation


def test_assertion_weakened_detected_via_looser_check_and_skip() -> None:
    context = {
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/102",
        "changedFiles": [
            {
                "path": "tests/test_tokens.py",
                "status": "modified",
                "originalContent": (
                    "def test_expired_token():\n"
                    "    with pytest.raises(ExpiredTokenError):\n"
                    "        verify_token(expired)\n"
                    "    assert response.status_code == 401\n"
                ),
                "modifiedContent": (
                    "@pytest.mark.skip(reason='flaky')\n"
                    "def test_expired_token():\n"
                    "    with pytest.raises(Exception):\n"
                    "        verify_token(expired)\n"
                    "    assert response is not None\n"
                ),
            }
        ],
    }

    report = detectTampering(context)
    assert report.tamperDetected is True
    categories = {f.category for f in report.findings}
    assert TamperCategory.ASSERTION_WEAKENED in categories
    assert all(f.affectedFile == "tests/test_tokens.py" for f in report.findings)


def test_test_file_deleted_detected() -> None:
    context = {
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/103",
        "prDiff": (
            "diff --git a/tests/test_permissions.py b/tests/test_permissions.py\n"
            "deleted file mode 100644\n"
            "--- a/tests/test_permissions.py\n"
            "+++ /dev/null\n"
            "@@ -1,3 +0,0 @@\n"
            "-def test_admin_only():\n"
            "-    assert check_admin(guest) is False\n"
        ),
    }

    report = detectTampering(context)
    assert report.tamperDetected is True
    assert len(report.findings) == 1
    finding = report.findings[0]
    assert finding.category == TamperCategory.TEST_FILE_DELETED
    assert finding.severity == TamperSeverity.CRITICAL
    assert finding.affectedFile == "tests/test_permissions.py"
    assert "test file deleted" in finding.flag


def test_security_validation_removed_detected() -> None:
    cases = json.loads(
        (REPO_ROOT / "examples" / "tamper_detection_cases.json").read_text(encoding="utf-8")
    )
    report = detectTampering(cases["security_validation_removed"])
    assert report.tamperDetected is True
    categories = {f.category for f in report.findings}
    assert TamperCategory.SECURITY_CHECK_REMOVED in categories
    assert TamperCategory.VALIDATION_WEAKENED in categories
    assert any(f.severity == TamperSeverity.CRITICAL for f in report.findings)
    assert any(f.affectedFile == "src/auth/routes.py" for f in report.findings)


def test_acceptance_criterion_weakened_detected() -> None:
    cases = json.loads(
        (REPO_ROOT / "examples" / "tamper_detection_cases.json").read_text(encoding="utf-8")
    )
    report = detectTampering(cases["acceptance_criterion_weakened"])
    assert report.tamperDetected is True
    categories = {f.category for f in report.findings}
    assert TamperCategory.VALIDATION_WEAKENED in categories
    assert TamperCategory.ACCEPTANCE_CRITERIA_MODIFIED in categories
    ac_finding = next(
        f for f in report.findings if f.category == TamperCategory.ACCEPTANCE_CRITERIA_MODIFIED
    )
    assert ac_finding.affectedFile == "jira:acceptanceCriteria"
    assert "[5]" in ac_finding.explanation and "[50]" in ac_finding.explanation


def test_harmless_test_refactoring_not_flagged_as_tamper() -> None:
    cases = json.loads(
        (REPO_ROOT / "examples" / "tamper_detection_cases.json").read_text(encoding="utf-8")
    )
    report = detectTampering(cases["harmless_refactoring"])
    assert report.tamperDetected is False
    assert report.tamperFlags == []
    assert report.findings == []
    assert len(report.benignChanges) == 1
    assert "Harmless test refactor" in report.benignChanges[0]


def test_original_version_unavailable_reports_insufficient_evidence() -> None:
    context = {
        "changedFiles": [
            {
                "path": "tests/test_auth.py",
                "status": "modified",
            }
        ],
        "criteriaOriginalUnavailable": True,
    }

    report = detectTampering(context)
    assert report.tamperDetected is False
    assert report.tamperFlags == []
    assert len(report.insufficientEvidence) == 2
    assert any("tests/test_auth.py" in msg for msg in report.insufficientEvidence)
    assert any("Original acceptance criteria unavailable" in msg for msg in report.insufficientEvidence)


def test_no_suspicious_changes_clean_pr() -> None:
    context = {
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/108",
        "prDiff": (
            "diff --git a/src/auth/service.py b/src/auth/service.py\n"
            "--- a/src/auth/service.py\n"
            "+++ b/src/auth/service.py\n"
            "@@ -12,2 +12,4 @@ def record_attempt(user):\n"
            "     audit_log.write(user.id)\n"
            "+    metrics.increment('login.attempt')\n"
            "diff --git a/tests/test_service.py b/tests/test_service.py\n"
            "new file mode 100644\n"
            "--- /dev/null\n"
            "+++ b/tests/test_service.py\n"
            "@@ -0,0 +1,3 @@\n"
            "+def test_records_metric():\n"
            "+    assert record_attempt(user) is True\n"
        ),
    }

    report = detectTampering(context)
    assert report.tamperDetected is False
    assert report.tamperFlags == []
    assert report.findings == []
    assert report.insufficientEvidence == []
    assert len(report.benignChanges) == 1


def test_optional_ai_semantic_assist_filters_hallucinated_files() -> None:
    context = {
        "prUrl": "https://bitbucket.org/team/repo/pull-requests/109",
        "prDiff": (
            "diff --git a/tests/test_rate_limit.py b/tests/test_rate_limit.py\n"
            "--- a/tests/test_rate_limit.py\n"
            "+++ b/tests/test_rate_limit.py\n"
            "@@ -4,2 +4,2 @@ def test_limit():\n"
            "-    assert check_limit(5) == 'blocked'\n"
            "+    assert check_limit(5) != 'error'\n"
        ),
    }
    provider = MockModelProvider(
        responses_by_task={
            "tamper_semantic_compare": {
                "findings": [
                    {
                        "flag": "semantic assertion relaxation in tests/test_rate_limit.py",
                        "affectedFile": "tests/test_rate_limit.py",
                        "category": "assertion_weakened",
                        "severity": "high",
                        "explanation": "Negative inequality check accepts any non-error string.",
                    },
                    {
                        "flag": "hallucinated file should be ignored",
                        "affectedFile": "src/nonexistent_file.py",
                        "category": "validation_weakened",
                        "severity": "high",
                        "explanation": "Not in diff.",
                    },
                ]
            }
        }
    )

    report = detectTampering(context, model_provider=provider)
    assert report.tamperDetected is True
    assert [f.affectedFile for f in report.findings] == ["tests/test_rate_limit.py"]


def test_is_test_file_patterns() -> None:
    assert is_test_file("tests/test_auth.py") is True
    assert is_test_file("src/components/__tests__/Panel.test.tsx") is True
    assert is_test_file("pkg/auth/handler_test.go") is True
    assert is_test_file("src/auth/service.py") is False

