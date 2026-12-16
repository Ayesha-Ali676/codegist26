"""Deterministic tamper detection rules for Verdict."""

from verdict.detection.tamper_detector import (
    FileDiffEntry,
    TamperCategory,
    TamperFinding,
    TamperReport,
    TamperSeverity,
    detectTampering,
    is_test_file,
    parse_unified_diff,
)

__all__ = [
    "FileDiffEntry",
    "TamperCategory",
    "TamperFinding",
    "TamperReport",
    "TamperSeverity",
    "detectTampering",
    "is_test_file",
    "parse_unified_diff",
]
