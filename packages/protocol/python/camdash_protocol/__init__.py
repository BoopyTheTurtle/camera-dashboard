"""Control-protocol models shared by the API and the recorder bot.

The models are generated from ``packages/protocol/schemas``; never edit them by hand.
"""

from pathlib import Path

from camdash_protocol.generated.v1.control_envelope import ControlEnvelope
from camdash_protocol.generated.v1.signed_message import SignedMessage

PROTOCOL_VERSION = 1

# Schemas ship in the repository next to this package; tests and tooling read them here.
SCHEMA_DIR = Path(__file__).resolve().parents[2] / "schemas" / "v1"

__all__ = ["PROTOCOL_VERSION", "SCHEMA_DIR", "ControlEnvelope", "SignedMessage"]
