import { useEffect, useRef, useState } from "react";

import { JoinForm } from "../components/JoinForm";
import { createE2EEWorker } from "../media/e2eeWorker";
import { describeOutbound, describePath, summarizeOutbound, summarizePath } from "../media/stats";
import { useStats } from "../media/useStats";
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
  // Held in state, not a ref: rendering reads the preview track from the session.
  // Creating a session has no side effects; it opens nothing until start().
  const [session] = useState(() => new CameraSession(createE2EEWorker, setState));
  const [showStats, setShowStats] = useState(false);

  const busy = state.phase === "starting" || state.phase === "live" || state.phase === "reconnecting";
  useWakeLock(busy);

  useEffect(() => {
    return () => {
      void session.stop();
    };
  }, [session]);

  const previewTrack = state.phase === "live" ? session.previewTrack : undefined;

  // Show the local camera while live.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !previewTrack) return;
    previewTrack.attach(video);
    return () => {
      previewTrack.detach(video);
    };
  }, [previewTrack]);

  const samples = useStats(previewTrack, showStats);
  const statsLines = samples.current
    ? [...describeOutbound(summarizeOutbound(samples.current, samples.previous)), describePath(summarizePath(samples.current))]
    : ["measuring…"];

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
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" onClick={() => void session.stop()} style={{ font: "inherit", padding: 12 }}>
            Stop
          </button>
          <button type="button" aria-pressed={showStats} onClick={() => setShowStats(!showStats)} style={{ font: "inherit", padding: 12 }}>
            {showStats ? "Hide stats" : "Show stats"}
          </button>
        </div>
      )}
      {showStats && state.phase === "live" && (
        <pre data-testid="camera-stats" style={{ font: "12px ui-monospace, Consolas, monospace", whiteSpace: "pre-wrap" }}>
          {statsLines.join("\n")}
        </pre>
      )}
      {/* Hidden, not unmounted, while live: the form keeps its values for the next start. */}
      <div hidden={busy}>
        <JoinForm
          identityLabel="Camera name"
          submitLabel="Go live"
          onJoin={(settings) => void session.start(settings)}
        />
      </div>
    </main>
  );
}
