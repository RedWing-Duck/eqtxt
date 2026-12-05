import { defineConfig } from "@playwright/test";
import { mkdirSync } from "node:fs";
const run = `${process.pid}-${Date.now()}`;
const configHome = `${process.cwd()}/.browser-config/${run}`;
const cacheHome = `${process.cwd()}/.browser-cache/${run}`;
mkdirSync(configHome, { recursive: true });
mkdirSync(cacheHome, { recursive: true });
export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 90000,
  use: {
    baseURL: "http://127.0.0.1:5173",
    browserName: "chromium",
    headless: true,
    launchOptions: {
      timeout: 20000,
      executablePath: process.env.MATHBRIDGE_CHROMIUM,
      env: {
        ...process.env,
        XDG_CONFIG_HOME: configHome,
        XDG_CACHE_HOME: cacheHome,
      },
    },
  },
  reporter: "list",
  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",
    url: "http://127.0.0.1:5173/versions/3-chat/",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
