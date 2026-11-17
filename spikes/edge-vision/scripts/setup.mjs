// Copies runtime binaries out of node_modules and downloads model weights,
// so the page loads everything from its own origin (spec requirement E2).
//
//   node scripts/setup.mjs                copy runtimes, download and verify models
//   node scripts/setup.mjs --vendor-only  copy runtimes only
//
// The first download of a model records its SHA-256 in models.lock.json.
// Commit that file: every later run refuses a model whose hash differs.

import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vendorOnly = process.argv.includes("--vendor-only");

async function copyVendor() {
  const mediapipe = join(root, "public/vendor/mediapipe");
  await mkdir(mediapipe, { recursive: true });
  await cp(join(root, "node_modules/@mediapipe/tasks-vision/wasm"), mediapipe, {
    recursive: true,
  });

  const ort = join(root, "public/vendor/ort");
  await mkdir(ort, { recursive: true });
  const dist = join(root, "node_modules/onnxruntime-web/dist");
  for (const name of await readdir(dist)) {
    if (/^ort-wasm.*\.(wasm|mjs)$/.test(name)) {
      await cp(join(dist, name), join(ort, name));
    }
  }
  console.log("runtimes copied to public/vendor");
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function fetchModels() {
  const models = JSON.parse(await readFile(join(root, "models.json"), "utf8"));
  const lockPath = join(root, "models.lock.json");
  const lock = existsSync(lockPath) ? JSON.parse(await readFile(lockPath, "utf8")) : {};
  const dir = join(root, "public/models");
  await mkdir(dir, { recursive: true });

  let failed = false;
  for (const { file, url } of models) {
    const path = join(dir, file);
    let bytes;
    if (existsSync(path)) {
      bytes = await readFile(path);
    } else {
      console.log(`downloading ${file}`);
      const response = await fetch(url);
      if (!response.ok) {
        console.error(`  FAILED: HTTP ${response.status} from ${url}`);
        failed = true;
        continue;
      }
      bytes = Buffer.from(await response.arrayBuffer());
    }
    const hash = sha256(bytes);
    if (lock[file] && lock[file] !== hash) {
      console.error(`  FAILED: ${file} hash ${hash} differs from the locked ${lock[file]}`);
      failed = true;
      continue;
    }
    lock[file] = hash;
    if (!existsSync(path)) await writeFile(path, bytes);
    console.log(`  ok ${file} (${(bytes.length / 1e6).toFixed(1)} MB) ${hash.slice(0, 12)}`);
  }
  await writeFile(lockPath, JSON.stringify(lock, null, 2) + "\n");
  if (failed) process.exit(1);
}

await copyVendor();
if (!vendorOnly) await fetchModels();
