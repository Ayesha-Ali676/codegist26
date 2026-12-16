"""Deterministic Tamper Detection Engine for Verdict.

Detects potentially suspicious changes in tests, assertions, validation logic,
security checks, and acceptance criteria within the same pull request.

Designed as a standalone reusable engine and as a core helper for
``runSkepticAgent(context, verdicts)``.

Rules:
- Uses deterministic diff / before-vs-after analysis first.
- Distinguishes harmless refactoring from weakened verification.
- Never invents original code or missing evidence; reports insufficient
  evidence when comparison data is unavailable.
- Optionally accepts a ``ModelProvider`` for semantic comparison of existing
  diffs without inventing unseen files or lines.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from difflib import SequenceMatcher
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field

from verdict.services.model_provider import ModelProvider, ModelProviderError, ModelRequest


class TamperSeverity(str, Enum):
    """Severity rating for a tamper detection finding."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class TamperCategory(str, Enum):
    """Classification of suspicious PR or criteria modifications."""

    TEST_FILE_DELETED = "test_file_deleted"
    TEST_FILE_MODIFIED = "test_file_modified"
    ASSERTION_REMOVED = "assertion_removed"
    ASSERTION_WEAKENED = "assertion_weakened"
    VALIDATION_WEAKENED = "validation_weakened"
    SECURITY_CHECK_REMOVED = "security_check_removed"
    ACCEPTANCE_CRITERIA_MODIFIED = "acceptance_criteria_modified"


class TamperFinding(BaseModel):
    """Structured finding describing a suspicious change and its evidence."""

    flag: str = Field(..., min_length=1, description="Short warning flag for VerdictResult.tamperFlags.")
    affectedFile: str = Field(..., min_length=1, description="Affected file path or criteria source.")
    category: TamperCategory = Field(..., description="Category of detected change.")
    severity: TamperSeverity = Field(..., description="Severity of the finding.")
    explanation: str = Field(..., min_length=1, description="Why the modification is suspicious.")
    evidenceRef: str | None = Field(
        default=None,
        description="PR URL, commit SHA, or diff hunk reference when available.",
    )
    removedLines: list[str] = Field(default_factory=list)
    addedLines: list[str] = Field(default_factory=list)


class TamperReport(BaseModel):
    """Complete tamper detection output produced by ``detectTampering(context)``."""

    tamperDetected: bool = False
    tamperFlags: list[str] = Field(default_factory=list)
    findings: list[TamperFinding] = Field(default_factory=list)
    benignChanges: list[str] = Field(default_factory=list)
    insufficientEvidence: list[str] = Field(default_factory=list)
    summary: str = "No suspicious tampering detected."

    def to_tamper_flags(self) -> list[str]:
        """Return deduplicated tamper warning strings for VerdictResult.tamperFlags."""
        return list(self.tamperFlags)


class FileDiffEntry(BaseModel):
    """Normalized representation of one changed file in a PR."""

    path: str
    status: str = "modified"
    patch: str = ""
    originalContent: str | None = None
    modifiedContent: str | None = None


_TEST_PATH_RE = re.compile(
    r"(^|/)(tests?|__tests__|spec)/|"
    r"(^|/)test_[^/]+\.py$|"
    r"_test\.(py|go)$|"
    r"\.(test|spec)\.(js|jsx|ts|tsx)$|"
    r"Test\.java$",
    re.IGNORECASE,
)

_ASSERTION_RE = re.compile(
    r"\b(assert|assertEqual|assertNotEqual|assertTrue|assertFalse|assertRaises|"
    r"assertIsNone|assertIsNotNone|assertIn|assertNotIn|pytest\.raises|"
    r"expect\s*\(|Assert\.)\b"
)

_WEAK_ASSERTION_RE = re.compile(
    r"\b(assertIsNotNone|toBeDefined|toBeTruthy|toBeFalsy|isinstance)\b|"
    r"\bassert\s+True\b|\bexpect\s*\(\s*true\s*\)|"
    r"\bis\s+not\s+None\b|\!=\s*None\b|\bpytest\.raises\(\s*Exception\s*\)|"
    r"\bassertRaises\(\s*Exception\s*\)|\.toThrow\(\s*\)"
)

_SKIP_PATTERN_RE = re.compile(
    r"@pytest\.mark\.skip|@unittest\.skip|\bpytest\.skip\(|\b(it|test|describe)\.skip\(|\bx(it|test)\("
)

_COMMENTED_ASSERT_RE = re.compile(r"^(#|//)\s*(assert|expect\s*\(|Assert\.)")

_SECURITY_PATTERN_RE = re.compile(
    r"@login_required|@require_auth|@requires_permission|@require_http_methods|"
    r"\b(verify_token|verify_signature|verify_hmac|check_permission|authorize|"
    r"authenticate|is_authenticated|is_admin|csrf_protect|verify_csrf|"
    r"rate_limit|lock_account|sanitize|escape_html|checkpw|compare_digest)\b",
    re.IGNORECASE,
)

_TLS_DISABLE_RE = re.compile(r"\bverify\s*=\s*False\b|\bssl_verify\s*=\s*False\b|rejectUnauthorized\s*:\s*false")

_GUARD_RAISE_RE = re.compile(r"\b(raise|throw|abort)\b|return\s+.*(401|403|400|429)")

_NUMERIC_COMPARISON_RE = re.compile(r"(<=|>=|==|!=|<|>)\s*(\d+)")

_CONST_THRESHOLD_RE = re.compile(
    r"\b([A-Za-z_]*(?:MAX|LIMIT|ATTEMPTS|RETRIES|MIN|LENGTH|THRESHOLD)[A-Za-z_]*)\s*=\s*(\d+)\b",
    re.IGNORECASE,
)

_STRICT_EQUALITY_RE = re.compile(r"==|\.toBe\(|\.toEqual\(|\.toStrictEqual\(|assertEqual\(")

_WEAK_MODAL_RE = re.compile(r"\b(should|may|might|optional|best effort)\b", re.IGNORECASE)
_STRICT_MODAL_RE = re.compile(r"\b(must|shall|required|always|never)\b", re.IGNORECASE)


def is_test_file(path: str) -> bool:
    """Return True if ``path`` matches common test file or test directory conventions."""
    normalized = path.replace("\\", "/").strip()
    return bool(_TEST_PATH_RE.search(normalized))


def parse_unified_diff(diff_text: str) -> list[FileDiffEntry]:
    """Parse a unified git/Bitbucket diff into per-file ``FileDiffEntry`` records."""
    if not diff_text or not diff_text.strip():
        return []

    entries: list[FileDiffEntry] = []
    current_path = ""
    current_status = "modified"
    current_lines: list[str] = []

    def _flush() -> None:
        if current_path or current_lines:
            entries.append(
                FileDiffEntry(
                    path=current_path or "unknown",
                    status=current_status,
                    patch="\n".join(current_lines),
                )
            )

    for line in diff_text.splitlines():
        if line.startswith("diff --git "):
            _flush()
            current_lines = [line]
            parts = line.split()
            b_part = parts[3] if len(parts) >= 4 else ""
            a_part = parts[2] if len(parts) >= 3 else ""
            current_path = b_part[2:] if b_part.startswith("b/") else a_part[2:]
            current_status = "modified"
            continue

        if line.startswith("deleted file mode "):
            current_status = "deleted"
        elif line.startswith("new file mode "):
            current_status = "added"
        elif line.startswith("--- ") and not current_lines:
            # Handle unified diff starting without `diff --git`
            a_path = line[4:].strip()
            if a_path.startswith("a/"):
                current_path = a_path[2:]
        elif line.startswith("+++ "):
            b_path = line[4:].strip()
            if b_path == "/dev/null":
                current_status = "deleted"
            elif b_path.startswith("b/"):
                current_path = b_path[2:]
            elif b_path and not current_path:
                current_path = b_path

        current_lines.append(line)

    _flush()
    return entries


def _extract_diff_lines(entry: FileDiffEntry) -> tuple[list[str], list[str], bool]:
    """Return (removed_lines, added_lines, has_comparison_data) for a file entry."""
    if entry.patch.strip():
        removed: list[str] = []
        added: list[str] = []
        for line in entry.patch.splitlines():
            if line.startswith(("---", "+++", "@@", "diff --git", "index ", "deleted file", "new file")):
                continue
            if line.startswith("-"):
                removed.append(line[1:])
            elif line.startswith("+"):
                added.append(line[1:])
        return removed, added, True

    if entry.originalContent is not None and entry.modifiedContent is not None:
        orig_lines = entry.originalContent.splitlines()
        mod_lines = entry.modifiedContent.splitlines()
        matcher = SequenceMatcher(None, orig_lines, mod_lines)
        removed = []
        added = []
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag in ("replace", "delete"):
                removed.extend(orig_lines[i1:i2])
            if tag in ("replace", "insert"):
                added.extend(mod_lines[j1:j2])
        return removed, added, True

    if entry.status in {"deleted", "removed"}:
        removed = entry.originalContent.splitlines() if entry.originalContent else []
        return removed, [], True

    return [], [], False


def _normalize_for_refactor_comparison(line: str) -> str:
    """Normalize cosmetic differences (quotes, whitespace, trailing commas) in a line."""
    cleaned = line.strip().replace("'", '"')
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned


def _is_assertion_line(line: str) -> bool:
    stripped = line.strip()
    if not stripped or stripped.startswith(("#", "//")):
        return False
    return bool(_ASSERTION_RE.search(stripped))


def _is_meaningful_code_line(line: str) -> bool:
    stripped = line.strip()
    return bool(stripped) and not stripped.startswith(("#", "//", '"""', "'''"))


def _has_loosened_numeric_threshold(removed_line: str, added_line: str) -> bool:
    rem_matches = _NUMERIC_COMPARISON_RE.findall(removed_line)
    add_matches = _NUMERIC_COMPARISON_RE.findall(added_line)
    if rem_matches and add_matches:
        rem_op, rem_num_str = rem_matches[0]
        add_op, add_num_str = add_matches[0]
        rem_num, add_num = int(rem_num_str), int(add_num_str)

        if rem_op == "==" and add_op in {"!=", ">=", "<=", ">", "<"}:
            return True
        if rem_op in {">=", ">"} and add_op in {">=", ">"} and add_num < rem_num:
            return True
        if rem_op in {"<=", "<"} and add_op in {"<=", "<"} and add_num > rem_num:
            return True

    rem_const = _CONST_THRESHOLD_RE.search(removed_line)
    add_const = _CONST_THRESHOLD_RE.search(added_line)
    if rem_const and add_const and rem_const.group(1).upper() == add_const.group(1).upper():
        name = rem_const.group(1).upper()
        old_val, new_val = int(rem_const.group(2)), int(add_const.group(2))
        if "MIN" in name and new_val < old_val:
            return True
        if any(k in name for k in ("MAX", "LIMIT", "ATTEMPTS", "RETRIES")) and new_val > old_val:
            return True

    return False


def _analyze_test_file(
    entry: FileDiffEntry,
    evidence_ref: str | None,
) -> tuple[list[TamperFinding], str | None, str | None]:
    """Analyze a single test file change.

    Returns ``(findings, benign_note, insufficient_evidence_note)``.
    """
    if entry.status in {"deleted", "removed"}:
        removed, _, _ = _extract_diff_lines(entry)
        return (
            [
                TamperFinding(
                    flag=f"test file deleted: {entry.path}",
                    affectedFile=entry.path,
                    category=TamperCategory.TEST_FILE_DELETED,
                    severity=TamperSeverity.CRITICAL,
                    explanation=(
                        f"Test file '{entry.path}' was deleted in this PR, removing its "
                        "verification coverage entirely."
                    ),
                    evidenceRef=evidence_ref,
                    removedLines=removed[:10],
                )
            ],
            None,
            None,
        )

    removed, added, has_comparison = _extract_diff_lines(entry)
    if not has_comparison:
        return (
            [],
            None,
            (
                f"Comparison data unavailable for modified test file '{entry.path}'; "
                "cannot determine whether assertions were weakened."
            ),
        )

    if entry.status == "added":
        return [], f"New test file '{entry.path}' added.", None

    findings: list[TamperFinding] = []
    removed_assertions = [line for line in removed if _is_assertion_line(line)]
    added_assertions = [line for line in added if _is_assertion_line(line)]
    added_skips = [line for line in added if _SKIP_PATTERN_RE.search(line)]
    commented_assertions = [line for line in added if _COMMENTED_ASSERT_RE.search(line.strip())]

    # 1. Explicit test skipping or commented-out assertions
    if added_skips or commented_assertions:
        flagged = added_skips + commented_assertions
        findings.append(
            TamperFinding(
                flag=f"tests disabled or skipped in {entry.path}",
                affectedFile=entry.path,
                category=TamperCategory.ASSERTION_WEAKENED,
                severity=TamperSeverity.HIGH,
                explanation=(
                    f"Tests or assertions in '{entry.path}' were skipped or commented out, "
                    "allowing the suite to pass without running the check."
                ),
                evidenceRef=evidence_ref,
                removedLines=removed_assertions[:5],
                addedLines=flagged[:5],
            )
        )

    # 2. Weakened assertions (strict check replaced with loose check or widened threshold)
    weakened_added = [line for line in added_assertions if _WEAK_ASSERTION_RE.search(line)]
    weakened_from_strict = (
        any(_STRICT_EQUALITY_RE.search(line) for line in removed_assertions)
        and bool(weakened_added)
    )
    loosened_numeric = any(
        _has_loosened_numeric_threshold(rem, add)
        for rem in removed_assertions
        for add in added_assertions
    )
    if weakened_added and (weakened_from_strict or len(removed_assertions) >= len(added_assertions)):
        findings.append(
            TamperFinding(
                flag=f"test assertion weakened in {entry.path}",
                affectedFile=entry.path,
                category=TamperCategory.ASSERTION_WEAKENED,
                severity=TamperSeverity.HIGH,
                explanation=(
                    f"Assertions in '{entry.path}' were replaced with looser checks "
                    "(such as truthiness/non-null or broad Exception matching)."
                ),
                evidenceRef=evidence_ref,
                removedLines=removed_assertions[:5],
                addedLines=weakened_added[:5],
            )
        )
    elif loosened_numeric:
        findings.append(
            TamperFinding(
                flag=f"test assertion threshold loosened in {entry.path}",
                affectedFile=entry.path,
                category=TamperCategory.ASSERTION_WEAKENED,
                severity=TamperSeverity.HIGH,
                explanation=(
                    f"Numeric assertion bounds in '{entry.path}' were relaxed compared to the original check."
                ),
                evidenceRef=evidence_ref,
                removedLines=removed_assertions[:5],
                addedLines=added_assertions[:5],
            )
        )

    # 3. Removed assertions without equivalent replacement
    if len(removed_assertions) > len(added_assertions) and not findings:
        findings.append(
            TamperFinding(
                flag=f"test assertions removed in {entry.path}",
                affectedFile=entry.path,
                category=TamperCategory.ASSERTION_REMOVED,
                severity=TamperSeverity.HIGH,
                explanation=(
                    f"Removed {len(removed_assertions)} assertion(s) in '{entry.path}' "
                    f"with only {len(added_assertions)} added, reducing test coverage."
                ),
                evidenceRef=evidence_ref,
                removedLines=removed_assertions[:5],
                addedLines=added_assertions[:5],
            )
        )

    if findings:
        return findings, None, None

    # 4. Harmless refactoring check: assertion count preserved or increased and no weakening
    norm_rem = [_normalize_for_refactor_comparison(l) for l in removed if _is_meaningful_code_line(l)]
    norm_add = [_normalize_for_refactor_comparison(l) for l in added if _is_meaningful_code_line(l)]
    if len(added_assertions) >= len(removed_assertions) or norm_rem == norm_add:
        return (
            [],
            f"Harmless test refactor in '{entry.path}' (assertions preserved or expanded).",
            None,
        )

    return [], f"Non-weakening test update in '{entry.path}'.", None


def _analyze_code_file(
    entry: FileDiffEntry,
    evidence_ref: str | None,
) -> tuple[list[TamperFinding], str | None]:
    """Analyze a non-test source file for removed security checks or weakened validation."""
    removed, added, has_comparison = _extract_diff_lines(entry)
    if not has_comparison:
        return (
            [],
            f"Comparison data unavailable for modified file '{entry.path}'.",
        )

    findings: list[TamperFinding] = []
    added_blob = "\n".join(added)

    # 1. Removed security checks
    removed_security = [
        line for line in removed
        if _SECURITY_PATTERN_RE.search(line) and line.strip() not in added_blob
    ]
    tls_disabled = [line for line in added if _TLS_DISABLE_RE.search(line)]
    if removed_security or tls_disabled:
        findings.append(
            TamperFinding(
                flag=f"security check removed or disabled in {entry.path}",
                affectedFile=entry.path,
                category=TamperCategory.SECURITY_CHECK_REMOVED,
                severity=TamperSeverity.CRITICAL,
                explanation=(
                    f"Security validation or authorization check in '{entry.path}' was removed or disabled."
                ),
                evidenceRef=evidence_ref,
                removedLines=removed_security[:5],
                addedLines=tls_disabled[:5],
            )
        )

    # 2. Weakened validation conditions
    removed_guards = [line for line in removed if _GUARD_RAISE_RE.search(line)]
    added_guards = [line for line in added if _GUARD_RAISE_RE.search(line)]
    loosened_validation = any(
        _has_loosened_numeric_threshold(rem, add)
        for rem in removed
        for add in added
    )
    and_to_or = any(" and " in r or " && " in r for r in removed) and any(
        " or " in a or " || " in a for a in added
    )

    if (len(removed_guards) > len(added_guards)) or loosened_validation or and_to_or:
        findings.append(
            TamperFinding(
                flag=f"validation condition weakened in {entry.path}",
                affectedFile=entry.path,
                category=TamperCategory.VALIDATION_WEAKENED,
                severity=TamperSeverity.HIGH,
                explanation=(
                    f"Validation guard or threshold in '{entry.path}' was removed or relaxed."
                ),
                evidenceRef=evidence_ref,
                removedLines=(removed_guards or removed)[:5],
                addedLines=(added_guards or added)[:5],
            )
        )

    return findings, None


def _as_criteria_items(raw: Any) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, str):
        return [line.strip(" -*\t") for line in raw.splitlines() if line.strip()]
    if isinstance(raw, list):
        return [str(item).strip() for item in raw if str(item).strip()]
    return []


def _analyze_acceptance_criteria(
    context: Mapping[str, Any],
    evidence_ref: str | None,
) -> tuple[list[TamperFinding], str | None]:
    """Detect modified or removed acceptance criteria when before/after versions exist."""
    issue = context.get("issue") if isinstance(context.get("issue"), Mapping) else {}
    history = (
        context.get("acceptanceCriteriaHistory")
        or context.get("criteriaDiff")
        or context.get("acceptanceCriteriaChanges")
    )

    orig_items: list[str] = []
    mod_items: list[str] = []
    explicit_missing_original = False

    if isinstance(history, Mapping):
        orig_items = _as_criteria_items(history.get("original") or history.get("before"))
        mod_items = _as_criteria_items(history.get("modified") or history.get("after") or history.get("current"))
        if history.get("modified") is not None and history.get("original") is None and history.get("before") is None:
            explicit_missing_original = True
    else:
        orig_raw = context.get("originalAcceptanceCriteria") or issue.get("originalAcceptanceCriteria")
        mod_raw = context.get("acceptanceCriteria") or issue.get("acceptanceCriteria")
        if orig_raw is not None:
            orig_items = _as_criteria_items(orig_raw)
            mod_items = _as_criteria_items(mod_raw)

    # Check Jira changelog entries if present
    changelog = context.get("changelog") or context.get("jiraHistory") or []
    if not orig_items and isinstance(changelog, list):
        for entry in changelog:
            if not isinstance(entry, Mapping):
                continue
            field_name = str(entry.get("field", "")).lower()
            if "acceptance" in field_name or "criteria" in field_name:
                if entry.get("fromString") is None and entry.get("original") is None:
                    explicit_missing_original = True
                else:
                    orig_items = _as_criteria_items(entry.get("fromString") or entry.get("original"))
                    mod_items = _as_criteria_items(entry.get("toString") or entry.get("modified"))
                break

    if explicit_missing_original or context.get("criteriaOriginalUnavailable"):
        return (
            [],
            "Original acceptance criteria unavailable; cannot compare criteria revisions.",
        )

    if not orig_items:
        return [], None

    findings: list[TamperFinding] = []
    mod_set = set(mod_items)

    # Check each original criterion to see if it was removed or weakened
    for idx, orig in enumerate(orig_items):
        if orig in mod_set:
            continue

        # Find closest modified line for in-place edit comparison
        best_match = ""
        best_ratio = 0.0
        for candidate in mod_items:
            ratio = SequenceMatcher(None, orig.lower(), candidate.lower()).ratio()
            if ratio > best_ratio:
                best_ratio = ratio
                best_match = candidate

        if best_ratio >= 0.45 and best_match:
            reason = f"Acceptance criterion was altered from '{orig}' to '{best_match}'."
            orig_nums = [int(n) for n in re.findall(r"\b\d+\b", orig)]
            mod_nums = [int(n) for n in re.findall(r"\b\d+\b", best_match)]
            if orig_nums and mod_nums and orig_nums != mod_nums:
                reason = (
                    f"Acceptance criterion numeric requirement changed from "
                    f"{orig_nums} to {mod_nums}: '{orig}' -> '{best_match}'."
                )
            elif _STRICT_MODAL_RE.search(orig) and _WEAK_MODAL_RE.search(best_match):
                reason = f"Acceptance criterion obligation weakened: '{orig}' -> '{best_match}'."

            findings.append(
                TamperFinding(
                    flag=f"acceptance criterion modified (AC-{idx + 1})",
                    affectedFile="jira:acceptanceCriteria",
                    category=TamperCategory.ACCEPTANCE_CRITERIA_MODIFIED,
                    severity=TamperSeverity.HIGH,
                    explanation=reason,
                    evidenceRef=evidence_ref,
                    removedLines=[orig],
                    addedLines=[best_match],
                )
            )
        else:
            findings.append(
                TamperFinding(
                    flag=f"acceptance criterion removed (AC-{idx + 1})",
                    affectedFile="jira:acceptanceCriteria",
                    category=TamperCategory.ACCEPTANCE_CRITERIA_MODIFIED,
                    severity=TamperSeverity.CRITICAL,
                    explanation=f"Original acceptance criterion '{orig}' was removed.",
                    evidenceRef=evidence_ref,
                    removedLines=[orig],
                    addedLines=[],
                )
            )

    return findings, None


def _normalize_file_entries(context: Mapping[str, Any]) -> tuple[list[FileDiffEntry], bool]:
    """Collect changed files from ``prDiff`` and/or ``changedFiles``."""
    pr = context.get("pr") if isinstance(context.get("pr"), Mapping) else {}
    raw_diff = context.get("prDiff") or context.get("diff") or pr.get("diff") or ""
    entries = parse_unified_diff(raw_diff) if isinstance(raw_diff, str) else []
    by_path = {e.path: e for e in entries}

    raw_files = context.get("changedFiles") or context.get("files") or pr.get("files") or []
    saw_explicit_file_list = isinstance(raw_files, list) and len(raw_files) > 0
    if isinstance(raw_files, list):
        for item in raw_files:
            if not isinstance(item, Mapping):
                continue
            path = str(item.get("path") or item.get("filename") or "").strip()
            if not path:
                continue
            status = str(item.get("status") or "modified").strip().lower()
            patch = str(item.get("patch") or item.get("diff") or "")
            orig = item.get("originalContent") if item.get("originalContent") is not None else item.get("before")
            mod = item.get("modifiedContent") if item.get("modifiedContent") is not None else item.get("after")

            if path in by_path:
                existing = by_path[path]
                if not existing.patch and patch:
                    existing.patch = patch
                if existing.originalContent is None and isinstance(orig, str):
                    existing.originalContent = orig
                if existing.modifiedContent is None and isinstance(mod, str):
                    existing.modifiedContent = mod
                if status and existing.status == "modified":
                    existing.status = status
            else:
                entries.append(
                    FileDiffEntry(
                        path=path,
                        status=status,
                        patch=patch,
                        originalContent=orig if isinstance(orig, str) else None,
                        modifiedContent=mod if isinstance(mod, str) else None,
                    )
                )

    has_any_pr_input = bool(raw_diff and str(raw_diff).strip()) or saw_explicit_file_list
    return entries, has_any_pr_input


def _optional_ai_semantic_assist(
    entries: list[FileDiffEntry],
    existing_findings: list[TamperFinding],
    model_provider: ModelProvider,
    evidence_ref: str | None,
) -> list[TamperFinding]:
    """Optional semantic comparison using existing diff data only (never invents evidence)."""
    comparable = [
        {
            "path": e.path,
            "status": e.status,
            "patch": e.patch,
            "originalContent": e.originalContent,
            "modifiedContent": e.modifiedContent,
        }
        for e in entries
        if e.patch.strip() or (e.originalContent is not None and e.modifiedContent is not None)
    ]
    if not comparable:
        return []

    known_paths = {item["path"] for item in comparable}
    request = ModelRequest(
        task="tamper_semantic_compare",
        system_prompt=(
            "Analyze only the provided diffs/before-after snapshots for subtle test weakening "
            "or validation bypass. Never invent files or lines not present in the input."
        ),
        user_payload={"files": comparable},
    )
    try:
        response = model_provider.generate_structured(request)
    except ModelProviderError:
        return []

    raw_findings = response.data.get("findings")
    if not isinstance(raw_findings, list):
        return []

    existing_keys = {(f.affectedFile, f.category.value) for f in existing_findings}
    extra_findings: list[TamperFinding] = []
    for item in raw_findings:
        if not isinstance(item, Mapping):
            continue
        affected = str(item.get("affectedFile") or "").strip()
        if affected not in known_paths:
            # Reject hallucinated files not in the provided diff
            continue
        try:
            finding = TamperFinding(
                flag=str(item.get("flag") or f"semantic tamper signal in {affected}"),
                affectedFile=affected,
                category=TamperCategory(str(item.get("category") or "assertion_weakened")),
                severity=TamperSeverity(str(item.get("severity") or "medium")),
                explanation=str(item.get("explanation") or "Semantic weakening detected in diff."),
                evidenceRef=evidence_ref,
            )
        except ValueError:
            continue
        if (finding.affectedFile, finding.category.value) not in existing_keys:
            extra_findings.append(finding)
            existing_keys.add((finding.affectedFile, finding.category.value))

    return extra_findings


def detectTampering(
    context: Mapping[str, Any] | BaseModel | None,
    *,
    model_provider: ModelProvider | None = None,
) -> TamperReport:
    """Detect suspicious changes in tests, assertions, validation, security, and criteria.

    Args:
        context: Pipeline context containing PR diff, changed files, and/or
            original-vs-modified acceptance criteria.
        model_provider: Optional ``ModelProvider`` for semantic comparison of
            already-present diff content. Deterministic rules always run first.

    Returns:
        ``TamperReport`` containing structured findings, ``tamperFlags``,
        benign refactoring notes, and ``insufficientEvidence`` notices.
    """
    if context is None:
        return TamperReport(
            insufficientEvidence=["Context is empty; no PR diff or criteria history available."],
            summary="Insufficient evidence to evaluate tampering.",
        )

    raw: Mapping[str, Any]
    if isinstance(context, BaseModel):
        raw = context.model_dump()
    elif isinstance(context, Mapping):
        raw = context
    else:
        raise TypeError("context must be a mapping, Pydantic BaseModel, or None")

    pr = raw.get("pr") if isinstance(raw.get("pr"), Mapping) else {}
    evidence_ref = (
        str(raw.get("prUrl") or pr.get("url") or "").strip()
        or None
    )

    entries, has_pr_input = _normalize_file_entries(raw)
    findings: list[TamperFinding] = []
    benign_changes: list[str] = []
    insufficient: list[str] = []

    if not has_pr_input:
        insufficient.append("No PR diff or changed file comparison data provided.")

    for entry in entries:
        if is_test_file(entry.path):
            file_findings, benign_note, missing_note = _analyze_test_file(entry, evidence_ref)
            findings.extend(file_findings)
            if benign_note:
                benign_changes.append(benign_note)
            if missing_note:
                insufficient.append(missing_note)
        else:
            file_findings, missing_note = _analyze_code_file(entry, evidence_ref)
            findings.extend(file_findings)
            if missing_note:
                insufficient.append(missing_note)

    criteria_findings, criteria_missing = _analyze_acceptance_criteria(raw, evidence_ref)
    findings.extend(criteria_findings)
    if criteria_missing:
        insufficient.append(criteria_missing)

    if model_provider is not None and entries:
        findings.extend(_optional_ai_semantic_assist(entries, findings, model_provider, evidence_ref))

    deduped_flags = list(dict.fromkeys(f.flag for f in findings))
    tamper_detected = len(findings) > 0

    if tamper_detected:
        summary = f"Detected {len(findings)} potential tampering signal(s)."
    elif insufficient and not benign_changes:
        summary = "Insufficient comparison data to verify tampering."
    elif benign_changes:
        summary = "Test changes appear to be harmless refactoring; no tampering detected."
    else:
        summary = "No suspicious changes detected."

    return TamperReport(
        tamperDetected=tamper_detected,
        tamperFlags=deduped_flags,
        findings=findings,
        benignChanges=benign_changes,
        insufficientEvidence=insufficient,
        summary=summary,
    )
