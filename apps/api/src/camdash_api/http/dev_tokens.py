"""DEV-ONLY (remove in Phase 2): issue LiveKit join tokens behind one shared bearer token.

Phase 1 has no accounts, so a static access token from the environment stands in for
login. Whoever holds it can join any room in any role. Phase 2 replaces it with passkey
sessions, and Phase 3 ties tokens to sessions and paired cameras.
"""

import hmac
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from camdash_api.domain.join_tokens import IssueJoinToken
from camdash_api.domain.media_access import Role

NAME_PATTERN = r"^[A-Za-z0-9_-]{1,64}$"

_bearer = HTTPBearer(auto_error=False)


class JoinTokenRequest(BaseModel):
    room: str = Field(pattern=NAME_PATTERN)
    identity: str = Field(pattern=NAME_PATTERN)
    role: Role


class JoinTokenResponse(BaseModel):
    token: str
    url: str = Field(description="LiveKit WebSocket URL the client connects to.")
    expires_in: int = Field(description="Seconds until the token expires.")


def build_router(
    *, issue_join_token: IssueJoinToken, access_token: str, livekit_url: str
) -> APIRouter:
    router = APIRouter(prefix="/dev", tags=["dev-only"])
    expected = access_token.encode()

    def require_access_token(
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    ) -> None:
        supplied = credentials.credentials.encode() if credentials else b""
        if not hmac.compare_digest(supplied, expected):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing or wrong access token.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    @router.post("/tokens", dependencies=[Depends(require_access_token)])
    def create_join_token(request: JoinTokenRequest) -> JoinTokenResponse:
        issued = issue_join_token(room=request.room, identity=request.identity, role=request.role)
        return JoinTokenResponse(
            token=issued.token,
            url=livekit_url,
            expires_in=int(issued.expires_in.total_seconds()),
        )

    return router
