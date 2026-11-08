import { gridColumns } from "./lib/grid";

const PLACEHOLDER_FEEDS = 4;

export function App() {
  const columns = gridColumns(PLACEHOLDER_FEEDS);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 16 }}>
      <h1>Camera Dashboard</h1>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gap: 8,
        }}
      >
        {Array.from({ length: PLACEHOLDER_FEEDS }, (_, i) => (
          <div
            key={i}
            style={{ aspectRatio: "16 / 9", background: "#222", color: "#aaa", padding: 8 }}
          >
            Camera {i + 1}
          </div>
        ))}
      </div>
    </main>
  );
}
