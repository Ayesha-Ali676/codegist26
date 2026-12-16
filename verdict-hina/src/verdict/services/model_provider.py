"""Configurable model provider interface for Verdict agents.

This module keeps agent business logic decoupled from concrete LLM SDKs and
from Tayyab's model-call layer. Agents call ``ModelProvider.generate_structured``
with a structured ``ModelRequest`` and receive a validated ``ModelResponse``.

No API keys are hardcoded, and no Atlassian or external network calls happen here.
"""

from __future__ import annotations

import json
import os
from abc import ABC, abstractmethod
from typing import Any, Callable

from pydantic import BaseModel, Field


class ModelProviderError(RuntimeError):
    """Raised when a model provider is misconfigured or fails to respond."""


class ModelConfig(BaseModel):
    """Configuration for selecting a model provider adapter."""

    provider: str = Field(
        default="mock",
        description="Adapter mode: 'mock' for offline tests or 'custom' for an injected adapter.",
    )
    model_name: str = Field(
        default="",
        description="Optional model identifier forwarded to the underlying adapter.",
    )

    @classmethod
    def from_env(cls) -> ModelConfig:
        """Load non-secret adapter settings from environment variables."""
        return cls(
            provider=os.getenv("VERDICT_MODEL_PROVIDER", "mock").strip().lower() or "mock",
            model_name=os.getenv("VERDICT_MODEL_NAME", "").strip(),
        )


class ModelRequest(BaseModel):
    """Structured prompt payload sent by an agent to a model provider."""

    task: str = Field(..., min_length=1, description="Logical agent task name, e.g. 'extract_claims'.")
    system_prompt: str = Field(..., min_length=1, description="System instructions for the task.")
    user_payload: dict[str, Any] = Field(
        default_factory=dict,
        description="Structured JSON-serializable input payload.",
    )
    output_schema: dict[str, Any] | None = Field(
        default=None,
        description="Optional JSON Schema describing the expected structured output.",
    )
    model_name: str | None = Field(
        default=None,
        description="Optional per-request model override.",
    )


class ModelResponse(BaseModel):
    """Structured JSON output returned by a model provider."""

    data: dict[str, Any] = Field(
        default_factory=dict,
        description="Parsed structured JSON object returned by the model.",
    )
    provider: str = Field(..., description="Identifier of the provider that handled the request.")
    model_name: str = Field(default="", description="Model identifier used, if reported.")
    raw_text: str | None = Field(
        default=None,
        description="Optional raw text payload before JSON parsing.",
    )


class ModelProvider(ABC):
    """Abstract interface that decouples agent logic from model execution."""

    @abstractmethod
    def generate_structured(self, request: ModelRequest) -> ModelResponse:
        """Execute a structured generation request and return a validated response."""


class MockModelProvider(ModelProvider):
    """Deterministic offline provider for unit tests and local development."""

    def __init__(
        self,
        responses_by_task: dict[str, dict[str, Any]] | None = None,
        model_name: str = "mock-deterministic",
    ) -> None:
        self._responses_by_task = responses_by_task or {}
        self._model_name = model_name

    def generate_structured(self, request: ModelRequest) -> ModelResponse:
        payload = self._responses_by_task.get(request.task, {})
        return ModelResponse(
            data=dict(payload),
            provider="mock",
            model_name=request.model_name or self._model_name,
            raw_text=json.dumps(payload),
        )


class CallableModelAdapter(ModelProvider):
    """Adapter that wraps an external model-call function (e.g. Tayyab's layer)."""

    def __init__(
        self,
        model_fn: Callable[[dict[str, Any]], dict[str, Any] | str | ModelResponse],
        provider_name: str = "custom",
        default_model_name: str = "",
    ) -> None:
        if not callable(model_fn):
            raise TypeError("model_fn must be callable")
        self._model_fn = model_fn
        self._provider_name = provider_name
        self._default_model_name = default_model_name

    def generate_structured(self, request: ModelRequest) -> ModelResponse:
        raw_result = self._model_fn(request.model_dump())

        if isinstance(raw_result, ModelResponse):
            return raw_result

        if isinstance(raw_result, str):
            try:
                parsed = json.loads(raw_result)
            except json.JSONDecodeError as exc:
                raise ModelProviderError(
                    f"Custom model adapter returned invalid JSON string: {exc}"
                ) from exc
            if not isinstance(parsed, dict):
                raise ModelProviderError("Custom model adapter JSON output must be an object.")
            return ModelResponse(
                data=parsed,
                provider=self._provider_name,
                model_name=request.model_name or self._default_model_name,
                raw_text=raw_result,
            )

        if isinstance(raw_result, dict):
            return ModelResponse(
                data=raw_result,
                provider=self._provider_name,
                model_name=request.model_name or self._default_model_name,
                raw_text=json.dumps(raw_result),
            )

        raise ModelProviderError(
            f"Unsupported response type from custom model adapter: {type(raw_result).__name__}"
        )


def create_model_provider(
    config: ModelConfig | None = None,
    custom_callable: Callable[[dict[str, Any]], dict[str, Any] | str | ModelResponse] | None = None,
    mock_responses: dict[str, dict[str, Any]] | None = None,
) -> ModelProvider:
    """Create a configured ``ModelProvider`` without hardcoding credentials."""
    resolved = config or ModelConfig.from_env()
    provider = resolved.provider.strip().lower()

    if provider == "mock":
        return MockModelProvider(
            responses_by_task=mock_responses,
            model_name=resolved.model_name or "mock-deterministic",
        )

    if provider == "custom":
        if custom_callable is None:
            raise ModelProviderError(
                "Provider 'custom' requires a custom_callable adapter (e.g. Tayyab's model-call function)."
            )
        return CallableModelAdapter(
            model_fn=custom_callable,
            provider_name="custom",
            default_model_name=resolved.model_name,
        )

    raise ModelProviderError(
        f"Unsupported model provider '{resolved.provider}'. Expected 'mock' or 'custom'."
    )

