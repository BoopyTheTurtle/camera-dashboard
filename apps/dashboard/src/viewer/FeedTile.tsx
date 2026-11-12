import type { RemoteAudioTrack, RemoteVideoTrack } from "livekit-client";
import { useEffect, useRef } from "react";

import type { Feed, FeedStatus } from "./ViewerSession";

const STATUS_TEXT: Record<FeedStatus, string> = {
  waiting: "Waiting for video…",
  live: "",
  undecryptable: "Cannot decrypt this camera. Check the passphrase.",
  unencrypted: "This camera is not encrypted, so it is not shown.",
};

interface FeedTileProps {
  feed: Feed;
  focused: boolean;
  videoTrack: RemoteVideoTrack | undefined;
  /** Present only for the focused feed; grid tiles are silent. */
  audioTrack: RemoteAudioTrack | undefined;
  onToggleFocus: () => void;
}

export function FeedTile({ feed, focused, videoTrack, audioTrack, onToggleFocus }: FeedTileProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoTrack) return;
    videoTrack.attach(video);
    return () => {
      videoTrack.detach(video);
    };
  }, [videoTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioTrack) return;
    audioTrack.attach(audio);
    return () => {
      audioTrack.detach(audio);
    };
  }, [audioTrack]);

  const message = STATUS_TEXT[feed.status];

  return (
    <div
      ref={containerRef}
      data-testid="feed-tile"
      data-identity={feed.identity}
      data-status={feed.status}
      data-quality={feed.quality}
      data-focused={focused}
      style={{ position: "relative", aspectRatio: "16 / 9", background: "#111", color: "#eee", overflow: "hidden" }}
    >
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        style={{ width: "100%", height: "100%", objectFit: "contain", display: feed.status === "live" ? "block" : "none" }}
      />
      <audio ref={audioRef} autoPlay />

      {message && (
        <p role="status" style={{ position: "absolute", inset: 0, margin: 0, display: "grid", placeItems: "center", padding: 12, textAlign: "center" }}>
          {message}
        </p>
      )}

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          display: "flex",
          gap: 8,
          alignItems: "center",
          padding: "4px 8px",
          background: "rgba(0, 0, 0, 0.55)",
        }}
      >
        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {feed.identity}
          {feed.status === "live" ? " · encrypted" : ""}
        </span>
        {focused && (
          <button type="button" onClick={() => void containerRef.current?.requestFullscreen()} style={{ font: "inherit" }}>
            Full screen
          </button>
        )}
        <button type="button" onClick={onToggleFocus} style={{ font: "inherit" }}>
          {focused ? "Back to grid" : "Focus"}
        </button>
      </div>
    </div>
  );
}
