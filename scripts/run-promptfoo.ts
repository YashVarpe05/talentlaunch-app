import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
mkdirSync("test-results", { recursive: true });

const preload = path.resolve("tests/_stub-server-only.cjs");
const promptfoo = path.resolve("evals/node_modules/promptfoo/dist/src/entrypoint.js");
const result = spawnSync(
  process.execPath,
  [
    promptfoo,
    "eval",
    "--config",
    "evals/promptfooconfig.yaml",
    "--output",
    "test-results/promptfoo.junit.xml",
    "--no-cache",
  ],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${preload}`.trim(),
      PROMPTFOO_DISABLE_TELEMETRY: "1",
      PROMPTFOO_DISABLE_UPDATE: "1",
    },
    stdio: "inherit",
  },
);

if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
