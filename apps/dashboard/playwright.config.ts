import { defineConfig } from "@playwright/test";

// End-to-end tests run against the compose stack started with CAMDASH_DOMAIN=localhost
// and CAMDASH_TLS=internal (see infra/compose/README.md). They drive an installed browser
// with a fake camera and microphone, so no hardware and no browser download is needed.
const domain = process.env.CAMDASH_DOMAIN ?? "localhost";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `https://app.${domain}`,
    // "chrome" or "msedge": the browser already installed on the machine.
    channel: process.env.E2E_BROWSER_CHANNEL ?? "chrome",
    // The local stack uses Caddy's test CA.
    ignoreHTTPSErrors: true,
    permissions: ["camera", "microphone"],
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--ignore-certificate-errors",
      ],
    },
    trace: "retain-on-failure",
  },
});
