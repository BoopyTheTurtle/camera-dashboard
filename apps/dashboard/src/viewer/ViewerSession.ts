import {
  ConnectionState,
  CryptorError,
  DisconnectReason,
  type Participant,
  RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrackPublication,
  RemoteVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoQuality,
  isE2EESupported,
} from "livekit-client";

import { requestJoinToken } from "../api/devTokens";
import type { JoinSettings } from "../lib/joinSettings";
import { deriveDevMediaKey } from "../media/devKeys";
import { ParticipantKeyProvider } from "../media/keyProvider";

export type ViewerPhase = "idle" | "connecting" | "connected" | "reconnecting" | "stopped" | "failed";

/**
 * - `waiting`: the camera is in the room, but no video has arrived yet.
 * - `live`: video is subscribed and decrypting.
 * - `undecryptable`: frames arrive, but this viewer's key does not open them.
 * - `unencrypted`: the camera publishes in clear. The viewer refuses to show it, so an
 *   unprotected feed can never pass for a protected one.
 */
export type FeedStatus = "waiting" | "live" | "undecryptable" | "unencrypted";

export interface Feed {
  identity: string;
  status: FeedStatus;
  /** The simulcast layer requested: low in the grid, high for the focused feed. */
  quality: "low" | "high";
}

export interface ViewerState {
  phase: ViewerPhase;
  feeds: Feed[];
  /** Identity of the feed shown large, if any. */
  focused?: string;
  error?: string;
}

export const INITIAL_VIEWER_STATE: ViewerState = { phase: "idle", feeds: [] };

/**
 * One viewer's connection to a room: join, hold a key per camera, subscribe, decrypt.
 *
 * It subscribes by hand to keep mobile data down: every camera's video at the low
 * simulcast layer, the focused camera's video at the high layer, and audio for the focused
 * camera only. With dynacast on the cameras, layers nobody asks for are not even sent.
 *
 * Framework-free, like CameraSession.
 */
export class ViewerSession {
  private room: Room | undefined;
  private keyProvider: ParticipantKeyProvider | undefined;
  private passphrase = "";
  private phase: ViewerPhase = "idle";
  private focused: string | undefined;
  private error: string | undefined;
  private readonly undecryptable = new Set<string>();

  constructor(
    private readonly createWorker: () => Worker,
    private readonly onState: (state: ViewerState) => void,
  ) {}

  videoTrack(identity: string): RemoteVideoTrack | undefined {
    const track = this.cameraPublication(identity)?.videoTrack;
    return track instanceof RemoteVideoTrack ? track : undefined;
  }

  audioTrack(identity: string): RemoteAudioTrack | undefined {
    const participant = this.room?.remoteParticipants.get(identity);
    const track = participant?.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    return track instanceof RemoteAudioTrack ? track : undefined;
  }

  async start(settings: JoinSettings): Promise<void> {
    if (this.room) return;
    this.focused = undefined;
    this.error = undefined;
    this.undecryptable.clear();
    this.setPhase("connecting");

    try {
      if (!isE2EESupported()) {
        throw new Error("This browser cannot decrypt video, so the dashboard will not connect.");
      }

      const join = await requestJoinToken({
        room: settings.room,
        identity: settings.identity,
        role: "viewer",
        accessToken: settings.accessToken,
      });

      const keyProvider = new ParticipantKeyProvider();
      const room = new Room({ encryption: { keyProvider, worker: this.createWorker() } });
      this.room = room;
      this.keyProvider = keyProvider;
      this.passphrase = settings.passphrase;
      this.listen(room);

      await keyProvider.setParticipantKey(
        settings.identity,
        await deriveDevMediaKey(settings.passphrase, settings.identity),
      );
      await room.setE2EEEnabled(true);

      // Nothing is subscribed automatically; applySubscriptions decides per track.
      await room.connect(join.url, join.token, { autoSubscribe: false });
      this.setPhase("connected");
      for (const participant of room.remoteParticipants.values()) {
        await this.admit(room, participant);
      }
    } catch (error) {
      await this.teardown();
      this.error = error instanceof Error ? error.message : String(error);
      this.setPhase("failed");
    }
  }

  async stop(): Promise<void> {
    if (!this.room && this.phase === "idle") return; // never started: nothing to stop
    await this.teardown();
    this.focused = undefined;
    this.setPhase("stopped");
  }

  /** Shows one feed large, or returns to the plain grid when called with nothing. */
  focus(identity: string | undefined): void {
    const room = this.room;
    if (!room) return;
    this.focused = identity && room.remoteParticipants.has(identity) ? identity : undefined;
    for (const participant of room.remoteParticipants.values()) {
      this.applySubscriptions(participant);
    }
    this.emit();
  }

  /** Sets the newcomer's key before subscribing, so its first frame already decrypts. */
  private async admit(room: Room, participant: RemoteParticipant): Promise<void> {
    const key = await deriveDevMediaKey(this.passphrase, participant.identity);
    if (this.room !== room || !this.keyProvider) return;
    await this.keyProvider.setParticipantKey(participant.identity, key);
    this.applySubscriptions(participant);
    this.emit();
  }

  private applySubscriptions(participant: RemoteParticipant): void {
    const isFocused = participant.identity === this.focused;
    for (const publication of participant.trackPublications.values()) {
      if (!publication.isEncrypted) {
        publication.setSubscribed(false);
      } else if (publication.source === Track.Source.Camera) {
        publication.setSubscribed(true);
        publication.setVideoQuality(isFocused ? VideoQuality.HIGH : VideoQuality.LOW);
      } else if (publication.source === Track.Source.Microphone) {
        publication.setSubscribed(isFocused);
      } else {
        publication.setSubscribed(false);
      }
    }
  }

  private listen(room: Room): void {
    const mine = () => this.room === room;

    room.on(RoomEvent.ParticipantConnected, (participant) => {
      if (mine()) void this.admit(room, participant);
    });
    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      if (!mine()) return;
      this.undecryptable.delete(participant.identity);
      if (this.focused === participant.identity) this.focus(undefined);
      this.emit();
    });
    room.on(RoomEvent.TrackPublished, (_publication, participant) => {
      if (!mine()) return;
      this.applySubscriptions(participant);
      this.emit();
    });
    for (const event of [RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackUnpublished] as const) {
      room.on(event, () => {
        if (mine()) this.emit();
      });
    }
    room.on(RoomEvent.EncryptionError, (error: Error, participant?: Participant) => {
      if (!mine()) return;
      const identity = participant?.identity ?? (error instanceof CryptorError ? error.participantIdentity : undefined);
      if (identity && identity !== room.localParticipant.identity) {
        this.undecryptable.add(identity);
        this.emit();
      }
    });
    room.on(RoomEvent.ConnectionStateChanged, (connection) => {
      if (!mine()) return;
      if (connection === ConnectionState.Reconnecting || connection === ConnectionState.SignalReconnecting) {
        this.setPhase("reconnecting");
      } else if (connection === ConnectionState.Connected && this.phase === "reconnecting") {
        this.setPhase("connected");
      }
    });
    room.on(RoomEvent.Disconnected, (reason) => {
      if (!mine()) return;
      void this.teardown();
      this.error = `Disconnected (${reason === undefined ? "unknown reason" : DisconnectReason[reason]}).`;
      this.setPhase("failed");
    });
  }

  private cameraPublication(identity: string): RemoteTrackPublication | undefined {
    return this.room?.remoteParticipants.get(identity)?.getTrackPublication(Track.Source.Camera);
  }

  private feeds(): Feed[] {
    const room = this.room;
    if (!room) return [];
    const feeds: Feed[] = [];
    for (const participant of room.remoteParticipants.values()) {
      const camera = participant.getTrackPublication(Track.Source.Camera);
      if (!camera) continue; // other viewers publish no camera and get no tile
      let status: FeedStatus = "waiting";
      if (!camera.isEncrypted) status = "unencrypted";
      else if (this.undecryptable.has(participant.identity)) status = "undecryptable";
      else if (camera.videoTrack) status = "live";
      feeds.push({
        identity: participant.identity,
        status,
        quality: participant.identity === this.focused ? "high" : "low",
      });
    }
    return feeds.sort((a, b) => a.identity.localeCompare(b.identity));
  }

  private async teardown(): Promise<void> {
    const room = this.room;
    this.room = undefined;
    this.keyProvider = undefined;
    this.passphrase = "";
    if (room) {
      room.removeAllListeners();
      await room.disconnect(true);
    }
  }

  private setPhase(phase: ViewerPhase): void {
    this.phase = phase;
    this.emit();
  }

  private emit(): void {
    this.onState({ phase: this.phase, feeds: this.feeds(), focused: this.focused, error: this.error });
  }
}
