import { useEffect, useState } from "react";

import { JoinForm } from "./components/JoinForm";
import { LatencyClock } from "./components/LatencyClock";
import { gridColumns } from "./lib/grid";
import { createE2EEWorker } from "./media/e2eeWorker";
import { FeedTile } from "./viewer/FeedTile";
import { INITIAL_VIEWER_STATE, ViewerSession, type ViewerState } from "./viewer/ViewerSession";

const STATUS_TEXT: Record<ViewerState["phase"], string> = {
  idle: "Not connected",
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Reconnecting…",
  stopped: "Left the room",
  failed: "Disconnected after an error",
};

/** The dashboard: every camera in the room in a grid, one of them optionally shown large. */
export function App() {
  const [state, setState] = useState<ViewerState>(INITIAL_VIEWER_STATE);
  // Held in state, not a ref: rendering reads each feed's tracks from the session.
  // Creating a session has no side effects; it opens nothing until start().
  const [session] = useState(() => new ViewerSession(createE2EEWorker, setState));
  const [showStats, setShowStats] = useState(false);
  const [showClock, setShowClock] = useState(false);

  useEffect(() => {
    return () => {
      void session.stop();
    };
  }, [session]);

  const inRoom = state.phase === "connecting" || state.phase === "connected" || state.phase === "reconnecting";
  const focusedFeed = state.feeds.find((feed) => feed.identity === state.focused);
  const gridFeeds = state.feeds.filter((feed) => feed.identity !== state.focused);

  const tile = (feed: ViewerState["feeds"][number], focused: boolean) => (
    <FeedTile
      key={feed.identity}
      feed={feed}
      focused={focused}
      showStats={showStats}
      videoTrack={session.videoTrack(feed.identity)}
      audioTrack={focused ? session.audioTrack(feed.identity) : undefined}
      onToggleFocus={() => session.focus(focused ? undefined : feed.identity)}
    />
  );

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 16 }}>
      <h1>Camera Dashboard</h1>

      <p
        role="status"
        data-testid="viewer-status"
        data-phase={state.phase}
        data-feeds={state.feeds.length}
        style={{ fontWeight: 600 }}
      >
        {STATUS_TEXT[state.phase]}
        {inRoom ? ` · ${state.feeds.length} ${state.feeds.length === 1 ? "camera" : "cameras"}` : ""}
      </p>
      {state.error && (
        <p role="alert" data-testid="viewer-error" style={{ color: "#b00020" }}>
          {state.error}
        </p>
      )}

      {inRoom && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <button type="button" onClick={() => void session.stop()} style={{ font: "inherit", padding: 8 }}>
              Leave
            </button>
            <button type="button" aria-pressed={showStats} onClick={() => setShowStats(!showStats)} style={{ font: "inherit", padding: 8 }}>
              {showStats ? "Hide stats" : "Show stats"}
            </button>
            <button type="button" aria-pressed={showClock} onClick={() => setShowClock(!showClock)} style={{ font: "inherit", padding: 8 }}>
              {showClock ? "Hide clock" : "Show clock"}
            </button>
          </div>
          {showClock && <LatencyClock />}
          {state.phase === "connected" && state.feeds.length === 0 && <p>No cameras are live in this room yet.</p>}
          {focusedFeed && <div style={{ marginBottom: 8 }}>{tile(focusedFeed, true)}</div>}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${gridColumns(gridFeeds.length)}, 1fr)`,
              gap: 8,
            }}
          >
            {gridFeeds.map((feed) => tile(feed, false))}
          </div>
        </>
      )}

      {/* Hidden, not unmounted, while in a room: the form keeps its values for a rejoin. */}
      <div hidden={inRoom}>
        <JoinForm identityLabel="Your name" submitLabel="Join" onJoin={(settings) => void session.start(settings)} />
      </div>
    </main>
  );
}
