"""Who may do what in a media room. Pure domain: no LiveKit, no FastAPI."""

from dataclasses import dataclass
from enum import StrEnum


class Role(StrEnum):
    CAMERA = "camera"
    VIEWER = "viewer"


class MediaSource(StrEnum):
    CAMERA = "camera"
    MICROPHONE = "microphone"


@dataclass(frozen=True)
class MediaGrants:
    """The least a participant needs. Every permission defaults to off."""

    can_publish: bool = False
    can_subscribe: bool = False
    can_publish_data: bool = False
    publish_sources: tuple[MediaSource, ...] = ()


def grants_for(role: Role) -> MediaGrants:
    """Minimal grants per role (spec, Security model: Access).

    Cameras publish video and audio and never subscribe to other feeds. Viewers subscribe
    and publish nothing. Both send data: viewers send control commands, cameras send
    acknowledgements and telemetry.
    """
    match role:
        case Role.CAMERA:
            return MediaGrants(
                can_publish=True,
                can_publish_data=True,
                publish_sources=(MediaSource.CAMERA, MediaSource.MICROPHONE),
            )
        case Role.VIEWER:
            return MediaGrants(can_subscribe=True, can_publish_data=True)
