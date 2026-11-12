# Generated from schemas/v1/control-envelope.json by scripts/generate.mjs. Do not edit.

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ControlEnvelope(BaseModel):
    """
    One control-plane message between a viewer and a camera, protocol version 1. Travels serialized inside a SignedMessage body, over an E2EE LiveKit data channel.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    v: Literal[1]
    """
    Protocol version. A receiver rejects versions it does not support.
    """
    id: UUID
    """
    Unique message ID; replies reference it in replyTo.
    """
    session: UUID
    """
    ID of the session this message belongs to. Receivers reject a message whose session differs from the one they are in, so a command signed in one session fails in another.
    """
    seq: int = Field(..., ge=0, le=9007199254740991)
    """
    Per-sender sequence number within the session, strictly increasing. Receivers reject any value at or below the last one seen from that sender in this session (replay protection).
    """
    sentAt: int = Field(..., ge=0, le=9007199254740991)
    """
    Sender's clock at send time, in milliseconds since the Unix epoch.
    """
    sender: str = Field(..., pattern="^[A-Za-z0-9_-]{1,64}$")
    """
    Device ID of the sender; must match the SignedMessage signer.
    """
    recipient: str | None = Field(None, pattern="^[A-Za-z0-9_-]{1,64}$")
    """
    Device ID of the intended receiver. Absent means every participant in the room.
    """
    replyTo: UUID | None = None
    """
    ID of the message this one answers (acks and errors).
    """
    type: str = Field(..., max_length=64, pattern="^[a-z][a-zA-Z0-9]*(\\.[a-z][a-zA-Z0-9]*)*$")
    """
    Dotted message type, such as camera.zoom or ack. Selects the payload schema; per-type payload schemas arrive in Phase 4.
    """
    payload: dict[str, Any]
    """
    Type-specific body.
    """
