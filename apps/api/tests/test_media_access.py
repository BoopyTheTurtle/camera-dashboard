from datetime import timedelta

from camdash_api.domain.join_tokens import DEFAULT_TTL, IssueJoinToken
from camdash_api.domain.media_access import MediaGrants, MediaSource, Role, grants_for


def test_camera_publishes_but_never_subscribes() -> None:
    grants = grants_for(Role.CAMERA)

    assert grants.can_publish
    assert not grants.can_subscribe
    assert grants.can_publish_data
    assert grants.publish_sources == (MediaSource.CAMERA, MediaSource.MICROPHONE)


def test_viewer_subscribes_but_never_publishes_media() -> None:
    grants = grants_for(Role.VIEWER)

    assert not grants.can_publish
    assert grants.can_subscribe
    assert grants.can_publish_data
    assert grants.publish_sources == ()


def test_grants_default_to_nothing() -> None:
    assert MediaGrants() == MediaGrants(
        can_publish=False, can_subscribe=False, can_publish_data=False, publish_sources=()
    )


class RecordingIssuer:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, MediaGrants, timedelta]] = []

    def issue(self, *, room: str, identity: str, grants: MediaGrants, ttl: timedelta) -> str:
        self.calls.append((room, identity, grants, ttl))
        return "signed-token"


def test_issue_join_token_passes_role_grants_to_the_issuer() -> None:
    issuer = RecordingIssuer()

    issued = IssueJoinToken(issuer)(room="field-1", identity="cam-07", role=Role.CAMERA)

    assert issued.token == "signed-token"
    assert issued.expires_in == DEFAULT_TTL
    assert issuer.calls == [("field-1", "cam-07", grants_for(Role.CAMERA), DEFAULT_TTL)]
