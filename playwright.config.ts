import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const windows = process.platform === "win32";
const venv = windows ? ".venv/Scripts/python.exe" : ".venv/bin/python";
const python = existsSync(venv) ? venv : windows ? "py -3" : "python3";
const firefox = process.env.PLAYWRIGHT_BROWSER === "firefox";
// Keep browser runs independent, including their disposable databases.
const port = firefox ? 18767 : 18765;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL,
    colorScheme: "light",
    reducedMotion: "reduce",
    browserName: firefox ? "firefox" : "chromium",
    launchOptions: firefox
      ? {}
      : {
          executablePath:
            process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
            (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
        },
  },
  webServer: {
    command: `${python} tests/serve.py ${port}`,
    url: baseURL,
    gracefulShutdown: { signal: "SIGINT", timeout: 5000 },
  },
});
