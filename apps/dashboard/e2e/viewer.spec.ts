import { randomUUID } from "node:crypto";

import { type BrowserContext, type Locator, type Page, expect, test } from "@playwright/test";

import { buildJoinFragment } from "../src/lib/joinSettings";
import { listParticipants, stack } from "./livekitAdmin";

const PASSPHRASE = "e2e-" + "p".repeat(20);
const WRONG_PASSPHRASE = "e2e-" + "w".repeat(20);
const newRoom = () => `e2e-${randomUUID().slice(0, 8)}`;

function joinFragment(room: string, identity: string, passphrase = PASSPHRASE): string {
  return buildJoinFragment({ room, identity, accessToken: stack.accessToken(), passphrase });
}

async function startCamera(context: BrowserContext, room: string, identity: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/camera" + joinFragment(room, identity));
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-phase", "live");
  return page;
}

async function joinAsViewer(context: BrowserContext, room: string, passphrase = PASSPHRASE): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/" + joinFragment(room, "viewer-e2e", passphrase));
  await expect(page).toHaveURL(/\/$/); // the fragment with the secrets is gone
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByTestId("viewer-status")).toHaveAttribute("data-phase", "connected");
  return page;
}

const tileFor = (page: Page, identity: string) =>
  page.locator(`[data-testid="feed-tile"][data-identity="${identity}"]`);

/** What the tile's <video> has actually decoded: frame size and frame count. */
const decoded = (tile: Locator) =>
  tile.locator("video").evaluate((video: HTMLVideoElement) => ({
    width: video.videoWidth,
    frames: video.getVideoPlaybackQuality().totalVideoFrames,
  }));

const hasAudio = (tile: Locator) =>
  tile.locator("audio").evaluate((audio: HTMLAudioElement) => audio.srcObject !== null);

test("a viewer with the right passphrase decrypts the camera", async ({ context }) => {
  const room = newRoom();
  await startCamera(context, room, "cam-a");
  const viewer = await joinAsViewer(context, room);
  const tile = tileFor(viewer, "cam-a");

  await expect(viewer.getByTestId("viewer-status")).toHaveAttribute("data-feeds", "1");
  await expect(tile).toHaveAttribute("data-status", "live");

  // Decoded frames keep arriving: the video is really playing, not just subscribed.
  await expect.poll(async () => (await decoded(tile)).frames).toBeGreaterThan(5);
  const before = (await decoded(tile)).frames;
  await expect.poll(async () => (await decoded(tile)).frames).toBeGreaterThan(before + 5);

  // The server agrees the viewer only watches.
  const participants = await listParticipants(room);
  const viewerInfo = participants.find((participant) => participant.identity === "viewer-e2e");
  expect(viewerInfo?.tracks ?? []).toHaveLength(0);
  expect(viewerInfo?.permission).toMatchObject({ can_publish: false, can_subscribe: true });
});

test("a viewer with the wrong passphrase sees nothing", async ({ context }) => {
  const room = newRoom();
  await startCamera(context, room, "cam-a");
  const viewer = await joinAsViewer(context, room, WRONG_PASSPHRASE);
  const tile = tileFor(viewer, "cam-a");

  // The camera is there and the viewer subscribes, but no frame ever decodes.
  await expect(tile).toHaveAttribute("data-status", "undecryptable");
  await expect(tile).toContainText("Cannot decrypt this camera");
  await viewer.waitForTimeout(5_000);
  expect(await decoded(tile)).toEqual({ width: 0, frames: 0 });
  await expect(tile.locator("video")).toBeHidden();

  // The same camera, at the same moment, decrypts for a viewer with the right passphrase,
  // so the blank tile above comes from the key and from nothing else.
  const rightViewer = await context.newPage();
  await rightViewer.goto("/" + buildJoinFragment({ room, identity: "viewer-right", accessToken: stack.accessToken(), passphrase: PASSPHRASE }));
  await rightViewer.getByRole("button", { name: "Join" }).click();
  const rightTile = tileFor(rightViewer, "cam-a");
  await expect(rightTile).toHaveAttribute("data-status", "live");
  await expect.poll(async () => (await decoded(rightTile)).frames).toBeGreaterThan(5);
});

test("the grid shows the low layer, and focus switches to a higher one with audio", async ({ context }) => {
  const room = newRoom();
  await startCamera(context, room, "cam-a");
  const viewer = await joinAsViewer(context, room);
  const tile = tileFor(viewer, "cam-a");

  await expect(tile).toHaveAttribute("data-quality", "low");
  await expect.poll(async () => (await decoded(tile)).width, { timeout: 30_000 }).toBe(320);
  expect(await hasAudio(tile)).toBe(false);

  await tile.getByRole("button", { name: "Focus" }).click();

  await expect(tile).toHaveAttribute("data-focused", "true");
  await expect(tile).toHaveAttribute("data-quality", "high");
  // "Greater than 320", not "exactly 1280": a slow machine may cap the top simulcast layer.
  await expect.poll(async () => (await decoded(tile)).width, { timeout: 30_000 }).toBeGreaterThan(320);
  await viewer.waitForTimeout(3_000); // let the layer switch settle before reporting it
  console.log(`focused feed decoded at width ${(await decoded(tile)).width}`);
  await expect.poll(() => hasAudio(tile)).toBe(true);

  await tile.getByRole("button", { name: "Back to grid" }).click();

  await expect(tile).toHaveAttribute("data-quality", "low");
  await expect.poll(async () => (await decoded(tile)).width, { timeout: 30_000 }).toBe(320);
  await expect.poll(() => hasAudio(tile)).toBe(false);
});

test("each camera gets a tile, and a camera that stops loses its tile", async ({ context }) => {
  const room = newRoom();
  const cameraA = await startCamera(context, room, "cam-a");
  await startCamera(context, room, "cam-b");
  const viewer = await joinAsViewer(context, room);

  await expect(viewer.getByTestId("feed-tile")).toHaveCount(2);
  await expect(tileFor(viewer, "cam-a")).toHaveAttribute("data-status", "live");
  await expect(tileFor(viewer, "cam-b")).toHaveAttribute("data-status", "live");
  // Each camera has its own key; both decrypt.
  await expect.poll(async () => (await decoded(tileFor(viewer, "cam-a"))).frames).toBeGreaterThan(5);
  await expect.poll(async () => (await decoded(tileFor(viewer, "cam-b"))).frames).toBeGreaterThan(5);

  await cameraA.getByRole("button", { name: "Stop" }).click();

  await expect(viewer.getByTestId("feed-tile")).toHaveCount(1);
  await expect(tileFor(viewer, "cam-b")).toHaveAttribute("data-status", "live");
});

test("a camera that joins later appears without a reload", async ({ context }) => {
  const room = newRoom();
  const viewer = await joinAsViewer(context, room);
  await expect(viewer.getByText("No cameras are live in this room yet.")).toBeVisible();

  await startCamera(context, room, "cam-late");

  const tile = tileFor(viewer, "cam-late");
  await expect(tile).toHaveAttribute("data-status", "live");
  await expect.poll(async () => (await decoded(tile)).frames).toBeGreaterThan(5);
});

test("leaving returns to the join form with its values kept", async ({ context }) => {
  const room = newRoom();
  const viewer = await joinAsViewer(context, room);

  await viewer.getByRole("button", { name: "Leave" }).click();

  await expect(viewer.getByTestId("viewer-status")).toHaveAttribute("data-phase", "stopped");
  await expect(viewer.getByLabel("Room")).toHaveValue(room);
  await expect(viewer.getByRole("button", { name: "Join" })).toBeVisible();
  await expect.poll(async () => (await listParticipants(room)).length).toBe(0);
});
