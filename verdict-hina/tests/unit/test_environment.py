"""Unit tests verifying project setup and model provider adapter behavior."""

from __future__ import annotations

import json
import pytest

import verdict
from verdict.services import (
    CallableModelAdapter,
    MockModelProvider,
    ModelConfig,
    ModelProviderError,
    ModelRequest,
    ModelResponse,
    create_model_provider,
)


def test_package_imports_and_version() -> None:
    assert verdict.__version__ == "0.1.0"
    assert callable(verdict.runContractAgent)
    assert callable(verdict.runSkepticAgent)
    assert callable(verdict.detectTampering)
    assert callable(verdict.calculateConfidence)


def test_model_config_defaults_to_mock_without_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VERDICT_MODEL_PROVIDER", raising=False)
    monkeypatch.delenv("VERDICT_MODEL_NAME", raising=False)

    config = ModelConfig.from_env()
    assert config.provider == "mock"
    assert config.model_name == ""


def test_mock_model_provider_returns_structured_response() -> None:
    provider = create_model_provider(
        config=ModelConfig(provider="mock"),
        mock_responses={"extract_claims": {"claims": [{"id": "c1"}]}},
    )
    assert isinstance(provider, MockModelProvider)

    response = provider.generate_structured(
        ModelRequest(
            task="extract_claims",
            system_prompt="Extract claims.",
            user_payload={"issueKey": "PROJ-12"},
        )
    )
    assert isinstance(response, ModelResponse)
    assert response.provider == "mock"
    assert response.data == {"claims": [{"id": "c1"}]}


def test_callable_model_adapter_accepts_dict_and_json_string() -> None:
    dict_adapter = CallableModelAdapter(
        model_fn=lambda req: {"echo_task": req["task"], "ok": True},
        default_model_name="tayyab-layer-v1",
    )
    res_dict = dict_adapter.generate_structured(
        ModelRequest(task="challenge", system_prompt="Challenge verdict.")
    )
    assert res_dict.data == {"echo_task": "challenge", "ok": True}
    assert res_dict.model_name == "tayyab-layer-v1"

    str_adapter = CallableModelAdapter(
        model_fn=lambda req: json.dumps({"echo_task": req["task"], "ok": False})
    )
    res_str = str_adapter.generate_structured(
        ModelRequest(task="challenge", system_prompt="Challenge verdict.")
    )
    assert res_str.data == {"echo_task": "challenge", "ok": False}


def test_callable_model_adapter_rejects_invalid_json_string() -> None:
    bad_adapter = CallableModelAdapter(model_fn=lambda _req: "not-json")
    with pytest.raises(ModelProviderError):
        bad_adapter.generate_structured(
            ModelRequest(task="challenge", system_prompt="Challenge verdict.")
        )


def test_custom_provider_requires_callable() -> None:
    with pytest.raises(ModelProviderError):
        create_model_provider(config=ModelConfig(provider="custom"))


def test_unsupported_provider_raises_error() -> None:
    with pytest.raises(ModelProviderError):
        create_model_provider(config=ModelConfig(provider="unknown"))

