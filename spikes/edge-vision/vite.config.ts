import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig, type Plugin } from "vite";

// Cross-origin isolation lets WebAssembly use threads (SharedArrayBuffer).
// Everything the page loads is same-origin, so the strict headers cost nothing.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

// HTTPS=1 serves a self-signed certificate: phones grant camera access only
// to secure origins, and a LAN address is not one over plain HTTP.
const https = process.env.HTTPS === "1";

// onnxruntime-web imports its .mjs glue at runtime. Vite's dev server tags that
// request `?import` and then refuses it, because files under public/ are not
// modules to it. Serve those files raw, ahead of Vite's own handling.
const rawOrtRuntime: Plugin = {
  name: "raw-ort-runtime",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const path = (request.url ?? "").split("?")[0] ?? "";
      if (!path.startsWith("/vendor/ort/") || !path.endsWith(".mjs")) return next();
      readFile(join(import.meta.dirname, "public/vendor/ort", basename(path))).then(
        (body) => {
          response.setHeader("Content-Type", "text/javascript");
          for (const [name, value] of Object.entries(isolation)) response.setHeader(name, value);
          response.end(body);
        },
        () => next(),
      );
    });
  },
};

// CAMDASH_SERVER names the stack the under-load page streams to, for example
// https://example.com. The dev server forwards /api there, so the page asks its
// own origin for a join token and the stack needs no CORS change.
const stack = process.env.CAMDASH_SERVER;
const proxy = stack ? { "/api": { target: stack, changeOrigin: true } } : undefined;

export default defineConfig({
  // Two dev servers sharing one dependency cache corrupt it for each other
  // (the browser then gets "504 Outdated Optimize Dep" and the page goes dead).
  // A second server sets VITE_CACHE_DIR to keep its own.
  cacheDir: process.env.VITE_CACHE_DIR ?? "node_modules/.vite",
  plugins: [rawOrtRuntime, ...(https ? [basicSsl()] : [])],
  server: { host: https, port: 5199, headers: isolation, proxy },
  preview: { host: https, port: 5199, headers: isolation, proxy },
  build: {
    rollupOptions: {
      input: {
        benchmark: join(import.meta.dirname, "index.html"),
        stream: join(import.meta.dirname, "stream.html"),
      },
    },
  },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
});
