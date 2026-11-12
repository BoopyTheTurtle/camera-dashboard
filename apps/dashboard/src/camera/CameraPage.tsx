import { type FormEvent, useEffect, useRef, useState } from "react";

import { type JoinSettings, parseJoinFragment, validateJoinSettings } from "../lib/joinSettings";
import { MIN_PASSPHRASE_LENGTH } from "../media/devKeys";
import { createE2EEWorker } from "../media/e2eeWorker";
import { CameraSession, type CameraState, INITIAL_CAMERA_STATE } from "./CameraSession";
import { useWakeLock } from "./useWakeLock";

const EMPTY_SETTINGS: JoinSettings = { room: "", identity: "", accessToken: "", passphrase: "" };

const STATUS_TEXT: Record<CameraState["phase"], string> = {
  idle: "Not streaming",
  starting: "Starting…",
  live: "Live",
  reconnecting: "Reconnecting…",
  stopped: "Stopped",
  failed: "Stopped after an error",
};

/** Reads settings from the URL fragment once, then removes them from the address bar. */
function takeSettingsFromUrl(): JoinSettings {
  const fromUrl = parseJoinFragment(window.location.hash);
  if (window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  return { ...EMPTY_SETTINGS, ...fromUrl };
}

export function CameraPage() {
  const [settings, setSettings] = useState<JoinSettings>(takeSettingsFromUrl);
  const [state, setState] = useState<CameraState>(INITIAL_CAMERA_STATE);
  const [problems, setProblems] = useState<string[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const sessionRef = useRef<CameraSession | null>(null);

  const busy = state.phase === "starting" || state.phase === "live" || state.phase === "reconnecting";
  useWakeLock(busy);

  useEffect(() => {
    const session = new CameraSession(createE2EEWorker, setState);
    sessionRef.current = session;
    return () => {
      sessionRef.current = null;
      void session.stop();
    };
  }, []);

  // Show the local camera while live.
  useEffect(() => {
    const video = videoRef.current;
    const track = state.phase === "live" ? sessionRef.current?.previewTrack : undefined;
    if (!video || !track) return;
    track.attach(video);
    return () => {
      track.detach(video);
    };
  }, [state.phase]);

  const goLive = (event: FormEvent) => {
    event.preventDefault();
    const found = validateJoinSettings(settings, MIN_PASSPHRASE_LENGTH);
    setProblems(found);
    if (found.length === 0) void sessionRef.current?.start(settings);
  };

  const field = (name: keyof JoinSettings, label: string, type: "text" | "password") => (
    <label style={{ display: "grid", gap: 4 }}>
      <span>{label}</span>
      <input
        name={name}
        type={type}
        value={settings[name]}
        disabled={busy}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setSettings({ ...settings, [name]: event.target.value })}
        style={{ font: "inherit", padding: 8 }}
      />
    </label>
  );

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 16, maxWidth: 480, margin: "0 auto" }}>
      <h1>Camera</h1>

      <p
        role="status"
        data-testid="camera-status"
        data-phase={state.phase}
        data-encrypted={state.encrypted}
        data-video={state.video ? `${state.video.width}x${state.video.height}` : ""}
        data-simulcast={state.video?.simulcast ?? false}
        style={{ fontWeight: 600 }}
      >
        {STATUS_TEXT[state.phase]}
        {state.encrypted ? " · encrypted" : ""}
        {state.video ? ` · ${state.video.width}×${state.video.height}` : ""}
      </p>
      {state.error && (
        <p role="alert" data-testid="camera-error" style={{ color: "#b00020" }}>
          {state.error}
        </p>
      )}

      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        style={{
          width: "100%",
          aspectRatio: "16 / 9",
          background: "#111",
          display: state.phase === "live" ? "block" : "none",
        }}
      />

      {busy ? (
        <button type="button" onClick={() => void sessionRef.current?.stop()} style={{ font: "inherit", padding: 12, marginTop: 12 }}>
          Stop
        </button>
      ) : (
        <form onSubmit={goLive} style={{ display: "grid", gap: 12 }}>
          {field("room", "Room", "text")}
          {field("identity", "Camera name", "text")}
          {field("accessToken", "Access token", "password")}
          {field("passphrase", "Encryption passphrase", "password")}
          {problems.length > 0 && (
            <ul role="alert" style={{ color: "#b00020", margin: 0, paddingLeft: 20 }}>
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <button type="submit" style={{ font: "inherit", padding: 12 }}>
            Go live
          </button>
        </form>
      )}
    </main>
  );
}
