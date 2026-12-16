"""Integration smoke test for injecting a custom model-call adapter."""

from __future__ import annotations

from verdict.services import ModelConfig, ModelRequest, create_model_provider


def test_custom_callable_adapter_integration_boundary() -> None:
    captured_requests: list[dict] = []

    def fake_tayyab_model_call(request_payload: dict) -> dict:
        captured_requests.append(request_payload)
        return {
            "status": "ok",
            "task": request_payload["task"],
        }

    provider = create_model_provider(
        config=ModelConfig(provider="custom", model_name="external-router"),
        custom_callable=fake_tayyab_model_call,
    )
    response = provider.generate_structured(
        ModelRequest(
            task="smoke_check",
            system_prompt="Return status ok.",
            user_payload={"issueKey": "PROJ-12"},
        )
    )

    assert len(captured_requests) == 1
    assert captured_requests[0]["user_payload"] == {"issueKey": "PROJ-12"}
    assert response.provider == "custom"
    assert response.model_name == "external-router"
    assert response.data == {"status": "ok", "task": "smoke_check"}

