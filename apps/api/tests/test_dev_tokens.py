from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from camdash_api.config import Settings
from camdash_api.main import create_app

# Fixed fake values, built by repetition so secret scanners ignore them.
ACCESS_TOKEN = "a" * 40
API_SECRET = "s" * 40
LIVEKIT_URL = "wss://livekit.example.test"


def _settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "livekit_url": LIVEKIT_URL,
        "livekit_api_key": "test-key",
        "livekit_api_secret": SecretStr(API_SECRET),
        "dev_access_token": SecretStr(ACCESS_TOKEN),
    }
    values.update(overrides)
    # _env_file=None keeps a developer's local .env out of the tests.
    return Settings(_env_file=None, **values)


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(_settings()))


def _post(client: TestClient, body: dict[str, str], token: str | None = ACCESS_TOKEN) -> Any:
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return client.post("/dev/tokens", json=body, headers=headers)


CAMERA = {"room": "field-1", "identity": "cam-07", "role": "camera"}


def test_issues_a_token_livekit_would_accept(client: TestClient) -> None:
    response = _post(client, CAMERA)

    assert response.status_code == 200
    body = response.json()
    assert body["url"] == LIVEKIT_URL
    assert body["expires_in"] == 600
    claims = jwt.decode(body["token"], API_SECRET, algorithms=["HS256"])
    assert claims["sub"] == "cam-07"
    assert claims["video"]["room"] == "field-1"
    assert claims["video"]["canPublish"] is True
    assert claims["video"]["canSubscribe"] is False


def test_viewer_token_cannot_publish(client: TestClient) -> None:
    response = _post(client, {"room": "field-1", "identity": "viewer-pc", "role": "viewer"})

    claims = jwt.decode(response.json()["token"], API_SECRET, algorithms=["HS256"])
    assert claims["video"]["canPublish"] is False
    assert claims["video"]["canSubscribe"] is True


@pytest.mark.parametrize("token", [None, "", "wrong-token", ACCESS_TOKEN + "x", ACCESS_TOKEN[:-1]])
def test_rejects_a_missing_or_wrong_access_token(client: TestClient, token: str | None) -> None:
    response = _post(client, CAMERA, token=token)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert "token" not in response.json()


@pytest.mark.parametrize(
    "body",
    [
        {**CAMERA, "room": "has space"},
        {**CAMERA, "room": ""},
        {**CAMERA, "identity": "x" * 65},
        {**CAMERA, "identity": "../admin"},
        {**CAMERA, "role": "admin"},
        {"room": "field-1", "identity": "cam-07"},
    ],
)
def test_rejects_malformed_requests(client: TestClient, body: dict[str, str]) -> None:
    assert _post(client, body).status_code == 422


def test_endpoint_does_not_exist_without_a_dev_access_token() -> None:
    client = TestClient(create_app(_settings(dev_access_token=None)))

    assert _post(client, CAMERA).status_code == 404
    assert client.get("/healthz").status_code == 200


def test_empty_environment_values_count_as_unset() -> None:
    settings = _settings(dev_access_token="", livekit_api_secret="")

    assert settings.dev_access_token is None
    assert settings.livekit_api_secret is None


def test_a_short_dev_access_token_is_refused() -> None:
    with pytest.raises(ValidationError):
        _settings(dev_access_token="too-short")


def test_dev_token_without_livekit_settings_fails_at_startup() -> None:
    with pytest.raises(RuntimeError, match="CAMDASH_LIVEKIT"):
        create_app(_settings(livekit_api_secret=None))


def test_secrets_stay_out_of_settings_repr() -> None:
    text = repr(_settings())

    assert ACCESS_TOKEN not in text
    assert API_SECRET not in text
