// DEV-ONLY (remove in Phase 3): every participant derives its media key from one shared
// development passphrase and its own identity. Anyone who knows the passphrase can derive
// every key, so this gives per-participant keys in shape only. Phase 3 replaces it with
// random per-camera keys sealed to the verified roster (ADR 0002).
//
// This file uses WebCrypto's HKDF directly, an exception to the rule that crypto goes
// through libsodium in packages/crypto-ts: that package arrives in Phase 2, and this
// derivation is thrown away before it would matter.

const encoder = new TextEncoder();

// Fixed, public label. It separates these keys from any other use of the passphrase.
const SALT = encoder.encode("camdash-dev-media-key-v1");

export const MIN_PASSPHRASE_LENGTH = 16;

/** Derives 32 bytes of key material for one participant. Deterministic by design. */
export async function deriveDevMediaKey(passphrase: string, identity: string): Promise<ArrayBuffer> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`The passphrase needs at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  if (identity.length === 0) {
    throw new Error("The identity is empty.");
  }
  const material = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "HKDF", false, [
    "deriveBits",
  ]);
  return crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: SALT, info: encoder.encode(identity) },
    material,
    256,
  );
}
