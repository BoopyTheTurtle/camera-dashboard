import { BaseKeyProvider, createKeyMaterialFromBuffer } from "livekit-client";

/**
 * Holds one media key per participant, so a camera's key decrypts only that camera's
 * stream (ADR 0002). LiveKit's stock provider shares a single key across the room.
 *
 * A camera sets its own key and nothing else. A viewer sets a key for every camera it
 * wants to watch.
 */
export class ParticipantKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ sharedKey: false });
  }

  /** `keyBytes` must be 32 bytes of key material; LiveKit derives the frame key from it. */
  async setParticipantKey(identity: string, keyBytes: ArrayBuffer, keyIndex = 0): Promise<void> {
    const material = await createKeyMaterialFromBuffer(keyBytes);
    this.onSetEncryptionKey(material, identity, keyIndex);
  }
}
