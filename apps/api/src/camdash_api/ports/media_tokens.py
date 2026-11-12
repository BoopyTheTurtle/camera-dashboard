from datetime import timedelta
from typing import Protocol

from camdash_api.domain.media_access import MediaGrants


class MediaTokenIssuer(Protocol):
    """Signs a token that lets one participant join one media room."""

    def issue(self, *, room: str, identity: str, grants: MediaGrants, ttl: timedelta) -> str: ...
