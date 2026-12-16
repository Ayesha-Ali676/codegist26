"""Verdict Product & Agent Quality package (owned by Hina).

Public integration entrypoints:
- runContractAgent(context)
- runSkepticAgent(context, verdicts)
- detectTampering(context)
- calculateConfidence(...)
"""

from verdict.agents import (
    ContractAgentError,
    SkepticAgentError,
    runContractAgent,
    runSkepticAgent,
)
from verdict.detection import TamperReport, detectTampering
from verdict.models import (
    ClaimVerdict,
    ContractAgentOutput,
    ContractClaim,
    EvidenceItem,
    GateDecision,
    VerdictClaim,
    VerdictResult,
    VerdictStatus,
)
from verdict.scoring import ConfidenceBreakdown, calculateConfidence
from verdict.services import (
    CallableModelAdapter,
    MockModelProvider,
    ModelConfig,
    ModelProvider,
    ModelRequest,
    ModelResponse,
    create_model_provider,
)

__version__ = "0.1.0"

__all__ = [
    "__version__",
    "CallableModelAdapter",
    "ClaimVerdict",
    "ConfidenceBreakdown",
    "ContractAgentError",
    "ContractAgentOutput",
    "ContractClaim",
    "EvidenceItem",
    "GateDecision",
    "MockModelProvider",
    "ModelConfig",
    "ModelProvider",
    "ModelRequest",
    "ModelResponse",
    "SkepticAgentError",
    "TamperReport",
    "VerdictClaim",
    "VerdictResult",
    "VerdictStatus",
    "calculateConfidence",
    "create_model_provider",
    "detectTampering",
    "runContractAgent",
    "runSkepticAgent",
]
