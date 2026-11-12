import { describe, expect, it } from "vitest";

import { MIN_PASSPHRASE_LENGTH, deriveDevMediaKey } from "./devKeys";

const PASSPHRASE = "p".repeat(MIN_PASSPHRASE_LENGTH);
const hex = (buffer: ArrayBuffer) => Buffer.from(buffer).toString("hex");

describe("deriveDevMediaKey", () => {
  it("returns 32 bytes", async () => {
    expect((await deriveDevMediaKey(PASSPHRASE, "cam-01")).byteLength).toBe(32);
  });

  it("gives the same key for the same passphrase and identity", async () => {
    // A viewer must arrive at exactly the key the camera used.
    const camera = await deriveDevMediaKey(PASSPHRASE, "cam-01");
    const viewer = await deriveDevMediaKey(PASSPHRASE, "cam-01");
    expect(hex(viewer)).toBe(hex(camera));
  });

  it("gives each identity its own key", async () => {
    const first = await deriveDevMediaKey(PASSPHRASE, "cam-01");
    const second = await deriveDevMediaKey(PASSPHRASE, "cam-02");
    expect(hex(first)).not.toBe(hex(second));
  });

  it("gives a different key for a different passphrase", async () => {
    const first = await deriveDevMediaKey(PASSPHRASE, "cam-01");
    const second = await deriveDevMediaKey("q".repeat(MIN_PASSPHRASE_LENGTH), "cam-01");
    expect(hex(first)).not.toBe(hex(second));
  });

  it("matches a fixed vector, so the derivation cannot drift unnoticed", async () => {
    const key = await deriveDevMediaKey("correct horse battery staple", "cam-07");
    expect(hex(key)).toBe(EXPECTED_VECTOR);
  });

  it("refuses a short passphrase and an empty identity", async () => {
    await expect(deriveDevMediaKey("short", "cam-01")).rejects.toThrow(/at least/);
    await expect(deriveDevMediaKey(PASSPHRASE, "")).rejects.toThrow(/identity/);
  });
});

// HKDF-SHA256(ikm = "correct horse battery staple", salt = "camdash-dev-media-key-v1",
// info = "cam-07", 32 bytes), computed independently with Python's cryptography package.
const EXPECTED_VECTOR = "de4b467d17ebcfb4ec8a400a2ed24bf9940444efd9d71976b885a7ac0bef0e9c";
