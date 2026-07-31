import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { assertSupabaseQaTarget } from "./supabase-qa-target";

type Status = "ok" | "warn" | "fail";

type Check = {
  status: Status;
  label: string;
  detail: string;
};

type ConfigRow = {
  service: string;
  public_values: Record<string, unknown> | null;
  secret_values: Record<string, unknown> | null;
};

type PricingRow = {
  key: string;
  amount: number | null;
  currency: string | null;
  is_active: boolean | null;
};

const REQUIRED_TABLES = [
  "admin_integration_configs",
  "admin_pricing_configs",
  "admin_project_templates",
  "project_unlocks",
  "payments",
  "admin_audit_logs",
  "resume_checker_reports",
] as const;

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

function loadEnv(): Record<string, string> {
  return {
    ...readEnvFile(path.resolve(".env")),
    ...readEnvFile(path.resolve(".env.local")),
    ...Object.fromEntries(Object.entries(process.env).filter(([, value]) => typeof value === "string")),
  } as Record<string, string>;
}

function has(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function fieldNames(value: Record<string, unknown> | null | undefined): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.keys(value).filter((key) => has(value[key]));
}

function serviceRow(rows: ConfigRow[], service: string): ConfigRow | null {
  return rows.find((row) => row.service === service) ?? null;
}

function configuredField(
  rows: ConfigRow[],
  env: Record<string, string>,
  service: string,
  field: string,
  envName: string,
  secret: boolean,
): boolean {
  const row = serviceRow(rows, service);
  const values = secret ? row?.secret_values : row?.public_values;
  return has(values?.[field]) || has(env[envName]);
}

function add(checks: Check[], status: Status, label: string, detail: string): void {
  checks.push({ status, label, detail });
}

async function tableCount(supabase: SupabaseClient, table: string): Promise<Check> {
  const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (error) {
    return {
      status: "fail",
      label: `table ${table}`,
      detail: `${error.code ?? "ERROR"} ${error.message}`,
    };
  }
  return {
    status: "ok",
    label: `table ${table}`,
    detail: `${count ?? 0} rows`,
  };
}

async function main(): Promise<void> {
  const env = loadEnv();
  const checks: Check[] = [];

  if (!has(env.SUPABASE_URL) || !has(env.SUPABASE_SERVICE_ROLE_KEY)) {
    add(checks, "fail", "supabase bootstrap", "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
    printChecks(checks);
    process.exitCode = 1;
    return;
  }

  const projectRef = assertSupabaseQaTarget(env.SUPABASE_URL, env.SUPABASE_QA_PROJECT_REF);
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  add(checks, "ok", "supabase qa target", `${projectRef} (explicit non-production target)`);

  for (const table of REQUIRED_TABLES) {
    checks.push(await tableCount(supabase, table));
  }

  const { data: integrationRows, error: integrationError } = await supabase
    .from("admin_integration_configs")
    .select("service, public_values, secret_values")
    .returns<ConfigRow[]>();
  if (integrationError) {
    add(checks, "fail", "integration config rows", integrationError.message);
  }
  const integrations = integrationRows ?? [];

  const dbSecretFields = integrations.flatMap((row) =>
    fieldNames(row.secret_values).map((field) => `${row.service}.${field}`),
  );
  if (has(env.CONFIG_ENCRYPTION_KEY)) {
    add(checks, "ok", "config encryption", "CONFIG_ENCRYPTION_KEY is set.");
  } else {
    add(
      checks,
      "fail",
      "config encryption",
      dbSecretFields.length
        ? `Missing CONFIG_ENCRYPTION_KEY; cannot decrypt DB secrets: ${dbSecretFields.join(", ")}.`
        : "Missing CONFIG_ENCRYPTION_KEY; admin secret save/replace controls cannot work.",
    );
  }

  const githubReady =
    configuredField(integrations, env, "github", "client_id", "GITHUB_CLIENT_ID", false) &&
    configuredField(integrations, env, "github", "client_secret", "GITHUB_CLIENT_SECRET", true) &&
    has(env.TOKEN_ENCRYPTION_KEY);
  add(
    checks,
    githubReady ? "ok" : "fail",
    "github oauth",
    githubReady
      ? "Client ID, client secret, and token encryption key are available."
      : "Needs GitHub client ID, client secret, and TOKEN_ENCRYPTION_KEY.",
  );
  if (!configuredField(integrations, env, "github", "app_url", "APP_URL", false) && !has(env.VERCEL_PROJECT_PRODUCTION_URL)) {
    add(
      checks,
      "warn",
      "github callback base",
      "APP_URL/VERCEL_PROJECT_PRODUCTION_URL is missing; local dev uses request origin, production should set a stable callback base.",
    );
  }

  const llmReady =
    configuredField(integrations, env, "llm", "anthropic_api_key", "ANTHROPIC_API_KEY", true) ||
    configuredField(integrations, env, "llm", "gemini_api_key", "GEMINI_API_KEY", true);
  add(
    checks,
    llmReady ? "ok" : "warn",
    "llm provider",
    llmReady ? "At least one LLM provider key is available." : "No Anthropic/Gemini key found; deterministic fallback paths remain.",
  );

  const { data: pricingRows, error: pricingError } = await supabase
    .from("admin_pricing_configs")
    .select("key, amount, currency, is_active")
    .eq("key", "project_unlock")
    .returns<PricingRow[]>();
  if (pricingError) {
    add(checks, "fail", "project unlock pricing", pricingError.message);
  }
  const pricing = pricingRows?.[0];
  const amount = Number(pricing?.amount ?? 0);
  const currency = String(pricing?.currency ?? "INR");
  add(checks, "ok", "project unlock pricing", `${amount} ${currency}, active=${pricing?.is_active !== false}`);

  const razorpayKeyId = configuredField(integrations, env, "razorpay", "key_id", "NEXT_PUBLIC_RAZORPAY_KEY_ID", false);
  const razorpayKeySecret = configuredField(integrations, env, "razorpay", "key_secret", "RAZORPAY_KEY_SECRET", true);
  const razorpayWebhookSecret = configuredField(integrations, env, "razorpay", "webhook_secret", "RAZORPAY_WEBHOOK_SECRET", true);
  const razorpayReady = razorpayKeyId && razorpayKeySecret && razorpayWebhookSecret;
  if (amount > 0) {
    add(
      checks,
      razorpayReady ? "ok" : "fail",
      "razorpay paid checkout",
      razorpayReady
        ? "Razorpay key ID, key secret, and webhook secret are available."
        : "Paid unlocks require Razorpay key ID, key secret, and webhook secret.",
    );
  } else {
    add(
      checks,
      razorpayReady ? "ok" : "warn",
      "razorpay paid checkout",
      razorpayReady
        ? "Razorpay is configured, but current project unlock price is free."
        : "Razorpay is not configured; current zero-price unlocks still work, paid checkout will not.",
    );
  }

  const { count: adminCount, error: adminError } = await supabase
    .from("app_users")
    .select("*", { count: "exact", head: true })
    .eq("is_admin", true);
  if (adminError) add(checks, "fail", "admin users", adminError.message);
  else add(checks, adminCount ? "ok" : "warn", "admin users", `${adminCount ?? 0} users have DB admin access.`);

  printChecks(checks);
  process.exitCode = checks.some((check) => check.status === "fail") ? 1 : 0;
}

function printChecks(checks: Check[]): void {
  console.log("Provider readiness");
  for (const check of checks) {
    const prefix = check.status === "ok" ? "[ok]" : check.status === "warn" ? "[warn]" : "[fail]";
    console.log(`${prefix} ${check.label} - ${check.detail}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
