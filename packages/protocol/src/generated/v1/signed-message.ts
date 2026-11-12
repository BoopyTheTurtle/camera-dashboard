/* Generated from schemas/v1/signed-message.json by scripts/generate.mjs. Do not edit. */

/**
 * Wire wrapper for every control message, protocol version 1. The signature covers the exact body bytes, so no JSON canonicalization is needed: verify sig over base64url-decoded body, then parse the body as a ControlEnvelope.
 */
export interface SignedMessage {
  /**
   * Protocol version. A receiver rejects versions it does not support.
   */
  v: 1;
  /**
   * Device ID whose Ed25519 public key verifies sig.
   */
  signer: string;
  /**
   * UTF-8 JSON of a ControlEnvelope, base64url-encoded without padding.
   */
  body: string;
  /**
   * Ed25519 signature (64 bytes) over the decoded body bytes, base64url-encoded without padding.
   */
  sig: string;
}
