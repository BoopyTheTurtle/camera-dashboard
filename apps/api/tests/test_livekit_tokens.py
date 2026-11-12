from datetime import timedelta
from typing import Any

import jwt
import pytest

from camdash_api.adapters.livekit_tokens import LiveKitTokenIssuer
from camdash_api.domain.media_access import Role, grants_for

API_KEY = "test-key"
# Fixed fake values, built by repetition so secret scanners ignore them.
API_SECRET = "s" * 40
OTHER_SECRET = "o" * 40


def _claims(role: Role, ttl: timedelta = timedelta(minutes=10)) -> dict[str, Any]:
    token = LiveKitTokenIssuer(API_KEY, API_SECRET).issue(
        room="field-1", identity="device-1", grants=grants_for(role), ttl=ttl
    )
    claims: dict[str, Any] = jwt.decode(token, API_SECRET, algorithms=["HS256"])
    return claims


def test_token_names_the_key_identity_and_room() -> None:
    claims = _claims(Role.CAMERA)

    assert claims["iss"] == API_KEY
    assert claims["sub"] == "device-1"
    assert claims["video"]["room"] == "field-1"
    assert claims["video"]["roomJoin"] is True


def test_token_expires_after_the_ttl() -> None:
    claims = _claims(Role.CAMERA, ttl=timedelta(minutes=10))

    assert 590 <= claims["exp"] - claims["nbf"] <= 610


def test_camera_token_can_publish_only() -> None:
    video = _claims(Role.CAMERA)["video"]

    assert video["canPublish"] is True
    assert video["canSubscribe"] is False
    assert video["canPublishData"] is True
    assert video["canPublishSources"] == ["camera", "microphone"]


def test_viewer_token_can_subscribe_only() -> None:
    video = _claims(Role.VIEWER)["video"]

    assert video["canPublish"] is False
    assert video["canSubscribe"] is True
    assert video["canPublishData"] is True


@pytest.mark.parametrize("role", list(Role))
def test_no_role_gets_admin_grants(role: Role) -> None:
    video = _claims(role)["video"]

    for grant in ("roomCreate", "roomList", "roomAdmin", "roomRecord", "canUpdateOwnMetadata"):
        assert not video.get(grant, False), grant


def test_token_signed_with_another_secret_fails_verification() -> None:
    token = LiveKitTokenIssuer(API_KEY, OTHER_SECRET).issue(
        room="field-1",
        identity="device-1",
        grants=grants_for(Role.VIEWER),
        ttl=timedelta(minutes=1),
    )

    with pytest.raises(jwt.InvalidSignatureError):
        jwt.decode(token, API_SECRET, algorithms=["HS256"])
