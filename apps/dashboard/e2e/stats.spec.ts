import { randomUUID } from "node:crypto";

import { type BrowserContext, type Page, expect, test } from "@playwright/test";

import { buildJoinFragment } from "../src/lib/joinSettings";
import { stack } from "./livekitAdmin";

const PASSPHRASE = "e2e-" + "p".repeat(20);
const newRoom = () => `e2e-${randomUUID().slice(0, 8)}`;

const fragment = (room: string, identity: string) =>
  buildJoinFragment({ room, identity, accessToken: stack.accessToken(), passphrase: PASSPHRASE });

async function startCamera(context: BrowserContext, room: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/camera" + fragment(room, "cam-a"));
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-phase", "live");
  return page;
}

async function joinAsViewer(context: BrowserContext, room: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/" + fragment(room, "viewer-e2e"));
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByTestId("feed-tile")).toHaveAttribute("data-status", "live");
  return page;
}

test("the tile's stats readout shows size, rates, and the network path", async ({ context }) => {
  const room = newRoom();
  await startCamera(context, room);
  const viewer = await joinAsViewer(context, room);

  await expect(viewer.getByTestId("feed-stats")).toHaveCount(0); // off until asked for
  await viewer.getByRole("button", { name: "Show stats" }).click();

  const stats = viewer.getByTestId("feed-stats");
  await expect(stats).toContainText("320×180", { timeout: 30_000 });
  await expect(stats).toContainText(/\d+ fps · \d+ kbit\/s · VP8/); // rates need two samples
  await expect(stats).toContainText(/buffer \d+ ms/);
  await expect(stats).toContainText(/path direct, UDP · round trip \d+ ms/);
  console.log("viewer stats:\n" + (await stats.innerText()));

  await viewer.getByRole("button", { name: "Hide stats" }).click();
  await expect(stats).toHaveCount(0);
});

test("the camera's stats readout shows the layers it sends and what limits quality", async ({ context }) => {
  const room = newRoom();
  const camera = await startCamera(context, room);
  const viewer = await joinAsViewer(context, room);

  await camera.getByRole("button", { name: "Show stats" }).click();
  const stats = camera.getByTestId("camera-stats");

  await expect(stats).toContainText(/sending \d+ kbit\/s · VP8/, { timeout: 30_000 });
  await expect(stats).toContainText(/quality limited by: \w+/);
  await expect(stats).toContainText(/layer q: 320×180/);
  await expect(stats).toContainText(/path direct, UDP/);

  // Focusing the feed asks for the high layer, so the camera starts sending it.
  await viewer.getByRole("button", { name: "Focus" }).click();
  await expect(stats).toContainText(/layer f: 1280×720/, { timeout: 30_000 });
  console.log("camera stats:\n" + (await stats.innerText()));
});

test("the latency clock shows running milliseconds", async ({ context }) => {
  const room = newRoom();
  await startCamera(context, room);
  const viewer = await joinAsViewer(context, room);

  await viewer.getByRole("button", { name: "Show clock" }).click();

  const reading = viewer.getByTestId("latency-clock").locator("span");
  await expect(reading).toHaveText(/^\d\d:\d\d:\d\d\.\d{3}$/);
  const first = await reading.innerText();
  await expect.poll(() => reading.innerText()).not.toBe(first);

  await viewer.getByRole("button", { name: "Hide clock" }).click();
  await expect(viewer.getByTestId("latency-clock")).toHaveCount(0);
});
