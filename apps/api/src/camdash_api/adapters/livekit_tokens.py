from datetime import timedelta

from livekit import api

from camdash_api.domain.media_access import MediaGrants


class LiveKitTokenIssuer:
    """Implements MediaTokenIssuer with LiveKit access tokens (signed JWTs)."""

    def __init__(self, api_key: str, api_secret: str) -> None:
        self._api_key = api_key
        self._api_secret = api_secret

    def issue(self, *, room: str, identity: str, grants: MediaGrants, ttl: timedelta) -> str:
        video_grants = api.VideoGrants(
            room_join=True,
            room=room,
            can_publish=grants.can_publish,
            can_subscribe=grants.can_subscribe,
            can_publish_data=grants.can_publish_data,
            can_publish_sources=[source.value for source in grants.publish_sources],
            # Explicitly off: these default to "allowed" or matter if a default changes.
            can_update_own_metadata=False,
            room_create=False,
            room_list=False,
            room_admin=False,
            room_record=False,
        )
        return (
            api.AccessToken(self._api_key, self._api_secret)
            .with_identity(identity)
            .with_grants(video_grants)
            .with_ttl(ttl)
            .to_jwt()
        )
