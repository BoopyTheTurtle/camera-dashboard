// Publishes this phone's camera as an end-to-end encrypted LiveKit stream, the
// way the product's browser camera page does.
//
// COPIED, not imported, from apps/dashboard (the spike may not import an app):
//   camera/CameraSession.ts, api/devTokens.ts, media/devKeys.ts, media/keyProvider.ts
// Keep the publish settings identical to CameraSession, or the load measured
// here stops matching the product. Uses the same DEV-ONLY token endpoint and
// passphrase-derived key, which the product removes in Phases 2 and 3.

import {
  BaseKeyProvider,
  type LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  createKeyMaterialFromBuffer,
  isE2EESupported,
} from "livekit-client";
import E2EEWorker from "livekit-client/e2ee-worker?worker";

export interface JoinSettings {
  room: string;
  identity: string;
  accessToken: string;
  passphrase: string;
}

class ParticipantKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ sharedKey: false });
  }

  async setParticipantKey(identity: string, keyBytes: ArrayBuffer): Promise<void> {
    this.onSetEncryptionKey(await createKeyMaterialFromBuffer(keyBytes), identity, 0);
  }
}

const encoder = new TextEncoder();

async function deriveDevMediaKey(passphrase: string, identity: string): Promise<ArrayBuffer> {
  if (passphrase.length < 16) throw new Error("The passphrase needs at least 16 characters.");
  const material = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "HKDF", false, [
    "deriveBits",
  ]);
  return crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("camdash-dev-media-key-v1"),
      info: encoder.encode(identity),
    },
    material,
    256,
  );
}

async function requestJoinToken(settings: JoinSettings): Promise<{ token: string; url: string }> {
  // Same-origin on purpose: the dev server proxies /api to the real stack
  // (see vite.config.ts), so the stack needs no CORS change for the spike.
  const response = await fetch("/api/dev/tokens", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.accessToken}`,
    },
    body: JSON.stringify({ room: settings.room, identity: settings.identity, role: "camera" }),
  });
  if (response.status === 401) throw new Error("The access token is wrong.");
  if (response.status === 404) {
    throw new Error("No token endpoint. Start the dev server with CAMDASH_SERVER set; see the README.");
  }
  if (!response.ok) throw new Error(`The server refused to issue a token (HTTP ${response.status}).`);
  return (await response.json()) as { token: string; url: string };
}

export interface Publisher {
  /** The published camera track; the models read frames from it. */
  track: LocalVideoTrack;
  stop(): Promise<void>;
}

/** Fails a step that hangs, naming it, instead of leaving the page silent. */
function within<T>(seconds: number, step: string, work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out after ${seconds} s: ${step}.`)), seconds * 1000),
    ),
  ]);
}

export async function startPublisher(
  settings: JoinSettings,
  onLost: (reason: string) => void,
  onStep: (step: string) => void = () => {},
): Promise<Publisher> {
  if (!isE2EESupported()) throw new Error("This browser cannot encrypt video.");
  onStep("Asking the server for a join token…");
  const join = await within(15, "asking the server for a join token", requestJoinToken(settings));

  const keyProvider = new ParticipantKeyProvider();
  const room = new Room({
    encryption: { keyProvider, worker: new E2EEWorker() },
    dynacast: true,
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, facingMode: "environment" },
    publishDefaults: {
      simulcast: true,
      videoEncoding: VideoPresets.h720.encoding,
      videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
    },
  });

  try {
    // Key and encryption go on before the connection, so no frame leaves in clear.
    await keyProvider.setParticipantKey(
      settings.identity,
      await deriveDevMediaKey(settings.passphrase, settings.identity),
    );
    await room.setE2EEEnabled(true);
    onStep(`Connecting to ${join.url}…`);
    await within(30, `connecting to ${join.url}`, room.connect(join.url, join.token));
    onStep("Starting the camera. Allow it if the browser asks…");
    await within(60, "starting the camera", room.localParticipant.setCameraEnabled(true));
    onStep("Starting the microphone. Allow it if the browser asks…");
    await within(60, "starting the microphone", room.localParticipant.setMicrophoneEnabled(true));

    const publications = [...room.localParticipant.trackPublications.values()];
    if (!room.localParticipant.isE2EEEnabled || !publications.every((p) => p.isEncrypted)) {
      throw new Error("Encryption did not switch on, so the camera stopped.");
    }
    const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
    if (!track) throw new Error("The camera track was not published.");

    room.on(RoomEvent.Disconnected, () => onLost("The stream disconnected."));
    room.on(RoomEvent.EncryptionError, (error) => onLost(`Encryption failed: ${error.message}`));

    return {
      track,
      async stop() {
        room.removeAllListeners();
        await room.disconnect(true);
      },
    };
  } catch (error) {
    await room.disconnect(true);
    throw error;
  }
}
