import { useEffect, useRef } from "react";

const pad = (value: number, length: number) => String(value).padStart(length, "0");

export function formatClock(date: Date): string {
  return `${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}:${pad(date.getSeconds(), 2)}.${pad(date.getMilliseconds(), 3)}`;
}

/**
 * A clock that shows milliseconds, for measuring glass-to-glass delay.
 *
 * Point a camera at this clock so it appears inside that camera's own tile, then take a
 * screenshot. The clock reads the present; the tile shows the clock as it was when the
 * frame was captured. The difference between the two readings is the delay.
 */
export function LatencyClock() {
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      // Written straight to the element: sixty state updates a second would re-render the page.
      if (textRef.current) textRef.current.textContent = formatClock(new Date());
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div data-testid="latency-clock" style={{ margin: "12px 0", padding: 12, background: "#fff", color: "#000", textAlign: "center" }}>
      <span ref={textRef} style={{ font: "700 clamp(32px, 8vw, 96px) ui-monospace, Consolas, monospace" }}>
        {formatClock(new Date())}
      </span>
      <p style={{ margin: "8px 0 0" }}>
        Point a camera at this clock, then take a screenshot. The clock here minus the clock inside the tile is the delay.
      </p>
    </div>
  );
}
