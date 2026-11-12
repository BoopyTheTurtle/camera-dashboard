/* Generated from schemas/v1/control-envelope.json by scripts/generate.mjs. Do not edit. */

/**
 * One control-plane message between a viewer and a camera, protocol version 1. Travels serialized inside a SignedMessage body, over an E2EE LiveKit data channel.
 */
export interface ControlEnvelope {
  /**
   * Protocol version. A receiver rejects versions it does not support.
   */
  v: 1;
  /**
   * Unique message ID; replies reference it in replyTo.
   */
  id: string;
  /**
   * ID of the session this message belongs to. Receivers reject a message whose session differs from the one they are in, so a command signed in one session fails in another.
   */
  session: string;
  /**
   * Per-sender sequence number within the session, strictly increasing. Receivers reject any value at or below the last one seen from that sender in this session (replay protection).
   */
  seq: number;
  /**
   * Sender's clock at send time, in milliseconds since the Unix epoch.
   */
  sentAt: number;
  /**
   * Device ID of the sender; must match the SignedMessage signer.
   */
  sender: string;
  /**
   * Device ID of the intended receiver. Absent means every participant in the room.
   */
  recipient?: string;
  /**
   * ID of the message this one answers (acks and errors).
   */
  replyTo?: string;
  /**
   * Dotted message type, such as camera.zoom or ack. Selects the payload schema; per-type payload schemas arrive in Phase 4.
   */
  type: string;
  /**
   * Type-specific body.
   */
  payload: {
    [k: string]: unknown | undefined;
  };
}
