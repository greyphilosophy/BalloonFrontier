import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8129";
export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 45000,
  expect: { timeout: 12000 },
  use: {
    baseURL,
    reducedMotion: "reduce",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: "npm run build && python -m balloon_frontier.web",
    url: baseURL + "/api/config",
    env: {
      HOST: "127.0.0.1",
      PORT: "8129",
      DISCORD_CLIENT_ID: "123456789123456789",
    },
  },
});
