"""Use case: issue a short-lived token for joining a media room."""

from dataclasses import dataclass
from datetime import timedelta

from camdash_api.domain.media_access import Role, grants_for
from camdash_api.ports.media_tokens import MediaTokenIssuer

# A token only has to survive the join; LiveKit refreshes it for connected clients.
DEFAULT_TTL = timedelta(minutes=10)


@dataclass(frozen=True)
class JoinToken:
    token: str
    expires_in: timedelta


class IssueJoinToken:
    def __init__(self, issuer: MediaTokenIssuer, ttl: timedelta = DEFAULT_TTL) -> None:
        self._issuer = issuer
        self._ttl = ttl

    def __call__(self, *, room: str, identity: str, role: Role) -> JoinToken:
        token = self._issuer.issue(
            room=room, identity=identity, grants=grants_for(role), ttl=self._ttl
        )
        return JoinToken(token=token, expires_in=self._ttl)
