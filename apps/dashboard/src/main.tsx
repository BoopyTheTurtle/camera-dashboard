import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { CameraPage } from "./camera/CameraPage";

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing from index.html");

// Two pages, chosen by path. A router arrives with login in Phase 2.
const isCameraPage = window.location.pathname.replace(/\/+$/, "") === "/camera";

createRoot(root).render(<StrictMode>{isCameraPage ? <CameraPage /> : <App />}</StrictMode>);
