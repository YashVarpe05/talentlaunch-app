import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

import {
  checkResumeCheckerDbReadiness,
  formatResumeCheckerReadiness,
  RESUME_CHECKER_MIGRATION_PATH,
  type ReadinessClient,
} from "../src/lib/checker-db-readiness";

function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const values: Record<string, string> = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 0) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, "");
    values[key] = value;
  }
  return values;
}

function loadLocalEnv(): Record<string, string> {
  return {
    ...readEnvFile(path.resolve(".env")),
    ...readEnvFile(path.resolve(".env.local")),
  };
}

function projectRef(url: string): string {
  return url.match(/^https:\/\/([^.]+)\.supabase\.co/)?.[1] ?? "unknown";
}

async function main(): Promise<void> {
  const localEnv = loadLocalEnv();
  const url = process.env.SUPABASE_URL ?? localEnv.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? localEnv.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Add them to .env.local or the shell environment.");
    process.exitCode = 1;
    return;
  }

  const supabase = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const readiness = await checkResumeCheckerDbReadiness(supabase as unknown as ReadinessClient);

  console.log(`Supabase project ref: ${projectRef(url)}`);
  console.log(
    formatResumeCheckerReadiness(readiness, {
      migrationPath: RESUME_CHECKER_MIGRATION_PATH,
      command: "npm run qa:checker-db",
    }),
  );

  process.exitCode = readiness.ok ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
