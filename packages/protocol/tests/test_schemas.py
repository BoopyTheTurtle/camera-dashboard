"""Contract tests: the generated Pydantic models must agree with the shared fixtures.

The TypeScript side runs the same fixtures through ajv (src/schemas.test.ts), so both
languages accept and reject exactly the same messages.
"""

import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import BaseModel, ValidationError

from camdash_protocol import PROTOCOL_VERSION, SCHEMA_DIR, ControlEnvelope, SignedMessage

MODELS: dict[str, type[BaseModel]] = {
    "control-envelope": ControlEnvelope,
    "signed-message": SignedMessage,
}


def _fixtures(kind: str) -> list[Any]:
    cases = []
    for path in sorted((SCHEMA_DIR / "examples" / kind).glob("*.json")):
        schema = next((name for name in MODELS if path.name.startswith(name)), None)
        assert schema, f"Fixture {kind}/{path.name} matches no schema"
        cases.append(pytest.param(MODELS[schema], path, id=path.name))
    return cases


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize(("model", "path"), _fixtures("valid"))
def test_accepts_valid_fixture(model: type[BaseModel], path: Path) -> None:
    model.model_validate(_load(path))


@pytest.mark.parametrize(("model", "path"), _fixtures("invalid"))
def test_rejects_invalid_fixture(model: type[BaseModel], path: Path) -> None:
    with pytest.raises(ValidationError):
        model.model_validate(_load(path))


def test_round_trip_keeps_wire_field_names() -> None:
    path = SCHEMA_DIR / "examples" / "valid" / "control-envelope.command.json"
    original = _load(path)

    envelope = ControlEnvelope.model_validate(original)

    assert envelope.v == PROTOCOL_VERSION
    assert envelope.model_dump(mode="json", exclude_none=True) == original
