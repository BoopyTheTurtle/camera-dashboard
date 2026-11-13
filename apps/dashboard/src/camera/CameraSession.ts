import {
  ConnectionState,
  DisconnectReason,
  type LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  isE2EESupported,
} from "livekit-client";

import { requestJoinToken } from "../api/devTokens";
import type { JoinSettings } from "../lib/joinSettings";
import { deriveDevMediaKey } from "../media/devKeys";
import { ParticipantKeyProvider } from "../media/keyProvider";

export type CameraPhase = "idle" | "starting" | "live" | "reconnecting" | "stopped" | "failed";

export interface CameraState {
  phase: CameraPhase;
  /** True only once LiveKit confirms the published tracks are end-to-end encrypted. */
  encrypted: boolean;
  /** Capture size of the published video, once known. */
  video?: { width: number; height: number; simulcast: boolean };
  error?: string;
}

export const INITIAL_CAMERA_STATE: CameraState = { phase: "idle", encrypted: false };

/**
 * One camera's connection to a room: join, encrypt, publish, stop.
 *
 * Framework-free on purpose (ADR 0006): the page renders its state, and the native app can
 * reuse the same sequence later.
 */
export class CameraSession {
  private room: Room | undefined;
  private state: CameraState = INITIAL_CAMERA_STATE;

  constructor(
    private readonly createWorker: () => Worker,
    private readonly onState: (state: CameraState) => void,
  ) {}

  /** The local camera track, for a preview. Present only while live. */
  get previewTrack(): LocalVideoTrack | undefined {
    const publication = this.room?.localParticipant.getTrackPublication(Track.Source.Camera);
    return publication?.videoTrack;
  }

  async start(settings: JoinSettings): Promise<void> {
    if (this.room) return;
    this.update({ phase: "starting", encrypted: false, error: undefined, video: undefined });

    try {
      if (!isE2EESupported()) {
        throw new Error("This browser cannot encrypt video, so the camera will not start.");
      }

      const join = await requestJoinToken({
        room: settings.room,
        identity: settings.identity,
        role: "camera",
        accessToken: settings.accessToken,
      });

      const keyProvider = new ParticipantKeyProvider();
      const room = new Room({
        encryption: { keyProvider, worker: this.createWorker() },
        // Dynacast pauses simulcast layers nobody watches, which saves mobile data.
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
          facingMode: "environment",
        },
        publishDefaults: {
          simulcast: true,
          videoEncoding: VideoPresets.h720.encoding,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        },
      });
      this.room = room;
      this.listen(room);

      // Key and encryption go on before the connection, so no frame ever leaves in clear.
      const key = await deriveDevMediaKey(settings.passphrase, settings.identity);
      await keyProvider.setParticipantKey(settings.identity, key);
      await room.setE2EEEnabled(true);

      await room.connect(join.url, join.token);
      await room.localParticipant.setCameraEnabled(true);
      await room.localParticipant.setMicrophoneEnabled(true);

      this.confirmEncrypted(room);
    } catch (error) {
      await this.teardown();
      this.update({ phase: "failed", encrypted: false, error: describe(error) });
    }
  }

  async stop(): Promise<void> {
    if (!this.room && this.state.phase === "idle") return; // never started: nothing to stop
    await this.teardown();
    this.update({ phase: "stopped", encrypted: false, video: undefined });
  }

  /** Refuses to stay live unless every published track reports encryption. */
  private confirmEncrypted(room: Room): void {
    const publications = [...room.localParticipant.trackPublications.values()];
    const allEncrypted = publications.length > 0 && publications.every((p) => p.isEncrypted);
    if (!room.localParticipant.isE2EEEnabled || !allEncrypted) {
      throw new Error("Encryption did not switch on, so the camera stopped.");
    }
    const camera = room.localParticipant.getTrackPublication(Track.Source.Camera);
    const dimensions = camera?.dimensions;
    this.update({
      phase: "live",
      encrypted: true,
      video: dimensions
        ? { width: dimensions.width, height: dimensions.height, simulcast: camera.simulcasted ?? false }
        : undefined,
    });
  }

  private listen(room: Room): void {
    room.on(RoomEvent.ConnectionStateChanged, (connection) => {
      if (this.room !== room) return;
      if (connection === ConnectionState.Reconnecting || connection === ConnectionState.SignalReconnecting) {
        this.update({ phase: "reconnecting" });
      } else if (connection === ConnectionState.Connected && this.state.phase === "reconnecting") {
        this.update({ phase: "live" });
      }
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (this.room !== room) return;
      void this.teardown();
      this.update({
        phase: "failed",
        encrypted: false,
        video: undefined,
        error: `Disconnected (${reason === undefined ? "unknown reason" : DisconnectReason[reason]}).`,
      });
    });
    room.on(RoomEvent.EncryptionError, (error) => {
      if (this.room !== room) return;
      void this.teardown();
      this.update({
        phase: "failed",
        encrypted: false,
        video: undefined,
        error: `Encryption failed: ${error.message}`,
      });
    });
  }

  private async teardown(): Promise<void> {
    const room = this.room;
    this.room = undefined;
    if (room) {
      room.removeAllListeners();
      await room.disconnect(true);
    }
  }

  private update(patch: Partial<CameraState>): void {
    this.state = { ...this.state, ...patch };
    this.onState(this.state);
  }
}

function describe(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "The browser refused access to the camera or microphone.";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "No camera or microphone was found on this device.";
  }
  return error instanceof Error ? error.message : String(error);
}
