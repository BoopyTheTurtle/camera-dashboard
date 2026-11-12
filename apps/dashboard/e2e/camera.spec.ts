import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { buildJoinFragment } from "../src/lib/joinSettings";
import { listParticipants, stack } from "./livekitAdmin";

const PASSPHRASE = "e2e-" + "p".repeat(20);
const newRoom = () => `e2e-${randomUUID().slice(0, 8)}`;

function cameraUrl(room: string, overrides: { accessToken?: string } = {}): string {
  return (
    "/camera" +
    buildJoinFragment({
      room,
      identity: "cam-e2e",
      accessToken: overrides.accessToken ?? stack.accessToken(),
      passphrase: PASSPHRASE,
    })
  );
}

test("camera goes live with encrypted, simulcast video and audio", async ({ page }) => {
  const room = newRoom();
  await page.goto(cameraUrl(room));

  // The settings arrive in the URL fragment and leave the address bar at once.
  await expect(page).toHaveURL(/\/camera$/);
  await expect(page.getByLabel("Room")).toHaveValue(room);

  await page.getByRole("button", { name: "Go live" }).click();

  const status = page.getByTestId("camera-status");
  await expect(status).toHaveAttribute("data-phase", "live");
  await expect(status).toHaveAttribute("data-encrypted", "true");
  await expect(status).toHaveAttribute("data-video", "1280x720");
  await expect(status).toHaveAttribute("data-simulcast", "true");
  await expect(page.locator("video")).toBeVisible();

  // Ask the server what it sees, independently of the page.
  await expect.poll(async () => (await listParticipants(room))[0]?.tracks?.length ?? 0).toBe(2);
  const [camera] = await listParticipants(room);
  expect(camera?.identity).toBe("cam-e2e");

  const video = camera?.tracks?.find((track) => track.type === "VIDEO");
  const audio = camera?.tracks?.find((track) => track.type === "AUDIO");
  expect(video).toMatchObject({ source: "CAMERA", encryption: "GCM", simulcast: true, width: 1280, height: 720 });
  expect(video?.layers?.map((layer) => layer.height)).toEqual([180, 360, 720]);
  expect(audio).toMatchObject({ source: "MICROPHONE", encryption: "GCM" });

  // The camera's token lets it publish its camera and microphone, and nothing more.
  expect(camera?.permission).toMatchObject({
    can_publish: true,
    can_subscribe: false,
    can_publish_sources: ["CAMERA", "MICROPHONE"],
    can_update_metadata: false,
  });
});

test("stopping removes the camera from the room", async ({ page }) => {
  const room = newRoom();
  await page.goto(cameraUrl(room));
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-phase", "live");

  await page.getByRole("button", { name: "Stop" }).click();

  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-phase", "stopped");
  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-encrypted", "false");
  await expect.poll(async () => (await listParticipants(room)).length).toBe(0);
  await expect(page.getByRole("button", { name: "Go live" })).toBeVisible();
});

test("a wrong access token stops the camera before it joins", async ({ page }) => {
  const room = newRoom();
  await page.goto(cameraUrl(room, { accessToken: "wrong-access-token" }));
  await page.getByRole("button", { name: "Go live" }).click();

  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-phase", "failed");
  await expect(page.getByTestId("camera-error")).toContainText("access token is wrong");
  expect(await listParticipants(room)).toHaveLength(0);
});

test("the form refuses a short passphrase without contacting the server", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (sent) => {
    if (sent.url().includes("/api/")) requests.push(sent.url());
  });
  await page.goto("/camera");

  await page.getByLabel("Room").fill("field-1");
  await page.getByLabel("Camera name").fill("cam-07");
  await page.getByLabel("Access token").fill("anything");
  await page.getByLabel("Encryption passphrase").fill("short");
  await page.getByRole("button", { name: "Go live" }).click();

  await expect(page.getByText("Passphrase: at least 16 characters.")).toBeVisible();
  await expect(page.getByTestId("camera-status")).toHaveAttribute("data-phase", "idle");
  expect(requests).toEqual([]);
});
