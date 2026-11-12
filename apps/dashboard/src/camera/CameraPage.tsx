import { useEffect, useRef, useState } from "react";

import { JoinForm } from "../components/JoinForm";
import { createE2EEWorker } from "../media/e2eeWorker";
import { CameraSession, type CameraState, INITIAL_CAMERA_STATE } from "./CameraSession";
import { useWakeLock } from "./useWakeLock";

const STATUS_TEXT: Record<CameraState["phase"], string> = {
  idle: "Not streaming",
  starting: "Starting…",
  live: "Live",
  reconnecting: "Reconnecting…",
  stopped: "Stopped",
  failed: "Stopped after an error",
};

export function CameraPage() {
  const [state, setState] = useState<CameraState>(INITIAL_CAMERA_STATE);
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

      {busy && (
        <button
          type="button"
          onClick={() => void sessionRef.current?.stop()}
          style={{ font: "inherit", padding: 12, marginTop: 12 }}
        >
          Stop
        </button>
      )}
      {/* Hidden, not unmounted, while live: the form keeps its values for the next start. */}
      <div hidden={busy}>
        <JoinForm
          identityLabel="Camera name"
          submitLabel="Go live"
          onJoin={(settings) => void sessionRef.current?.start(settings)}
        />
      </div>
    </main>
  );
}
