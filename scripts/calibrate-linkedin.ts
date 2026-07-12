import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

type JsonRecord = Record<string, unknown>;

function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  return Object.fromEntries(fs.readFileSync(filePath, "utf8").split(/\r?\n/).flatMap((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return [];
    const index = trimmed.indexOf("=");
    if (index < 1) return [];
    return [[trimmed.slice(0, index).trim(), trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, "")]];
  }));
}

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function main() {
  const args = process.argv.slice(2);
  const activatePrompt = args.includes("--activate-prompt");
  const email = (args.find((value) => !value.startsWith("--")) ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Usage: npm run qa:linkedin-calibration -- user@example.com [--activate-prompt]");
  }
  const env = { ...readEnvFile(path.resolve(".env")), ...readEnvFile(path.resolve(".env.local")), ...process.env };
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const userResult = await supabase
    .from("app_users")
    .select("id, email, name, linkedin_url, linkedin_scan, linkedin_scanned_at, current_plan, is_admin")
    .ilike("email", email)
    .limit(1)
    .maybeSingle();
  if (userResult.error) throw userResult.error;
  if (!userResult.data) throw new Error(`No TalentLaunch user found for ${email}.`);
  const user = userResult.data;

  if (activatePrompt) {
    const bootstrapEmails = (env.TALENTLAUNCH_ADMIN_EMAILS ?? "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    const bootstrapIds = (env.TALENTLAUNCH_ADMIN_USER_IDS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (user.is_admin !== true && !bootstrapEmails.includes(email) && !bootstrapIds.includes(user.id)) {
      throw new Error("Prompt activation requires database or bootstrap admin access.");
    }

    process.env.SUPABASE_URL ||= url;
    process.env.SUPABASE_SERVICE_ROLE_KEY ||= key;
    const current = await supabase.from("ai_prompts").select("active_version").eq("prompt_id", "linkedin.analyze").maybeSingle();
    if (current.error) throw new Error("AI prompt registry is unavailable. Apply the AI Intelligence migration before activation.");
    if (number(current.data?.active_version) !== 3) {
      const { activatePromptVersion } = await import("../src/lib/ai-intelligence");
      const result = await activatePromptVersion(user.id, { promptId: "linkedin.analyze", version: 3 });
      if (!result.ok) throw new Error(result.error);
    }
  }

  const [audits, prompt, usage] = await Promise.all([
    supabase
      .from("linkedin_audits")
      .select("id, score, checklist, profile_source, profile_snapshot, intelligence, storage_path, created_at", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase.from("ai_prompts").select("active_version").eq("prompt_id", "linkedin.analyze").maybeSingle(),
    supabase
      .from("ai_request_logs")
      .select("status, tokens_in, tokens_out, latency_ms, estimated_cost, prompt_version, created_at")
      .eq("user_id", user.id)
      .eq("feature", "linkedin_analyze")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (audits.error) throw audits.error;

  const latestRow = audits.data?.[0] ?? null;
  const latest = record(latestRow?.checklist);
  const intelligence = record(latest.intelligence);
  const reportSummary = record(intelligence.reportSummary);
  const sectionScores = Array.isArray(intelligence.sectionScores) ? intelligence.sectionScores : [];
  const generation = record(latest.generation);
  const progress = Object.values(record(latest.recommendationProgress));
  const usageRows = usage.error ? [] : usage.data ?? [];
  const successful = usageRows.filter((row) => row.status === "success");
  const activePromptVersion = prompt.error ? null : number(prompt.data?.active_version) || null;
  const promptRegistryReady = !prompt.error;
  const latestPromptVersion = usageRows.length ? number(usageRows[0]?.prompt_version) || null : null;
  const latestUsesCurrentScoring = sectionScores.length === 6 && Boolean(reportSummary.label);

  console.log(JSON.stringify({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.current_plan,
      admin: user.is_admin === true,
    },
    linkedin: {
      profileUrl: user.linkedin_url ?? null,
      lastScannedAt: user.linkedin_scanned_at ?? null,
      analysesStored: audits.count ?? audits.data?.length ?? 0,
      latest: latestRow ? {
        id: latestRow.id,
        createdAt: latestRow.created_at,
        source: latestRow.profile_source,
        score: number(latestRow.score),
        label: reportSummary.label ?? latest.verdict ?? null,
        generationMode: generation.mode ?? null,
        storedSourceFile: Boolean(latestRow.storage_path),
        structuredProfileSnapshot: Object.keys(record(latestRow.profile_snapshot)).length > 0,
        structuredIntelligence: Object.keys(record(latestRow.intelligence)).length > 0,
        sectionScores,
        appliedRecommendations: progress.filter((entry) => record(entry).status === "applied").length,
        currentScoringContract: latestUsesCurrentScoring,
      } : null,
    },
    ai: {
      promptRegistryReady,
      activePromptVersion,
      latestRequestPromptVersion: latestPromptVersion,
      requestsInspected: usageRows.length,
      successfulRequests: successful.length,
      tokens: usageRows.reduce((sum, row) => sum + number(row.tokens_in) + number(row.tokens_out), 0),
      averageLatencyMs: successful.length ? Math.round(successful.reduce((sum, row) => sum + number(row.latency_ms), 0) / successful.length) : null,
      estimatedCost: Number(usageRows.reduce((sum, row) => sum + number(row.estimated_cost), 0).toFixed(6)),
    },
    nextAction: !promptRegistryReady
      ? "Apply the AI Intelligence migration before activating the current LinkedIn prompt."
      : !user.linkedin_url
      ? "Add the user's LinkedIn profile URL."
      : !latestRow
        ? "Upload the user's LinkedIn data export ZIP or profile PDF to create the first analysis."
        : !latestUsesCurrentScoring
          ? "Re-run the profile through LinkedIn Optimization to generate the current six-section report."
          : activePromptVersion !== 3
            ? "Activate linkedin.analyze prompt version 3 in Admin > AI, then re-run the analysis."
            : "Run a fresh analysis after applying the top recommendations to measure score movement.",
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
