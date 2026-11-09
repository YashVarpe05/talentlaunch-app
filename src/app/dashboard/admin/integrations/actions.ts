"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import {
  INTEGRATION_DEFINITIONS,
  clearIntegrationConfigField,
  getIntegrationRuntimeConfig,
  saveIntegrationConfig,
  updateIntegrationTestResult,
  type IntegrationService,
} from "@/lib/admin-config";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { allowPrivateAiEndpoints, assertSafeOutboundUrl } from "@/lib/network-security";
import { clearAiRoutingCache } from "@/lib/ai-orchestrator";

const INTEGRATIONS_PATH = "/dashboard/admin/integrations";

function parseService(value: FormDataEntryValue | null): IntegrationService | null {
  const service = String(value ?? "");
  return INTEGRATION_DEFINITIONS.some((definition) => definition.id === service)
    ? (service as IntegrationService)
    : null;
}

export async function saveIntegrationAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${INTEGRATIONS_PATH}?error=Admin+access+required`);
  const service = parseService(formData.get("service"));
  if (!service) redirect(`${INTEGRATIONS_PATH}?error=Unknown+integration`);
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key !== "service") values[key] = String(value);
  }
  const result = await saveIntegrationConfig(admin.id, service, values);
  clearAiRoutingCache();
  revalidatePath(INTEGRATIONS_PATH);
  redirect(`${INTEGRATIONS_PATH}?${result.ok ? "updated=Integration+saved" : `error=${encodeURIComponent(result.error)}`}`);
}

export async function clearIntegrationFieldAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${INTEGRATIONS_PATH}?error=Admin+access+required`);
  const service = parseService(formData.get("service"));
  if (!service) redirect(`${INTEGRATIONS_PATH}?error=Unknown+integration`);
  const field = String(formData.get("field") ?? "");
  const result = await clearIntegrationConfigField(admin.id, service, field);
  clearAiRoutingCache();
  revalidatePath(INTEGRATIONS_PATH);
  redirect(`${INTEGRATIONS_PATH}?${result.ok ? "updated=Integration+override+cleared" : `error=${encodeURIComponent(result.error)}`}`);
}

export async function testIntegrationAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${INTEGRATIONS_PATH}?error=Admin+access+required`);
  const service = parseService(formData.get("service"));
  if (!service) redirect(`${INTEGRATIONS_PATH}?error=Unknown+integration`);

  const result = await testIntegration(service);
  await updateIntegrationTestResult(admin.id, service, result.status, result.message);
  revalidatePath(INTEGRATIONS_PATH);
  redirect(`${INTEGRATIONS_PATH}?tested=${encodeURIComponent(result.message)}`);
}

async function testIntegration(service: IntegrationService): Promise<{ status: "ok" | "warning" | "error"; message: string }> {
  if (service === "supabase") {
    const supabase = getSupabaseAdmin();
    if (!supabase) return { status: "error", message: "Supabase bootstrap env is missing." };
    const { error } = await supabase.from("app_users").select("id").limit(1);
    return error
      ? { status: "error", message: `Supabase query failed: ${error.message}` }
      : { status: "ok", message: "Supabase service-role query succeeded." };
  }

  const config = await getIntegrationRuntimeConfig(service);
  if (service === "razorpay") {
    return config.key_id && config.key_secret
      ? { status: config.webhook_secret ? "ok" : "warning", message: config.webhook_secret ? "Razorpay keys and webhook secret are set." : "Razorpay keys are set; webhook secret is missing." }
      : { status: "error", message: "Razorpay key id/key secret are missing." };
  }
  if (service === "calcom") {
    if (!config.booking_url) return { status: "warning", message: "Booking URL is missing; paid users cannot select a time yet." };
    return config.webhook_secret
      ? { status: "ok", message: "Booking URL and signed webhook secret are configured." }
      : { status: "warning", message: "Booking URL is set, but webhook status synchronization is not secured yet." };
  }
  if (service === "linkedin") {
    return config.client_id && config.client_secret && process.env.TOKEN_ENCRYPTION_KEY
      ? { status: "ok", message: "LinkedIn OAuth publishing and token encryption are configured." }
      : { status: "error", message: "LinkedIn client id/secret or TOKEN_ENCRYPTION_KEY is missing." };
  }
  if (service === "github") {
    return config.client_id && config.client_secret && process.env.TOKEN_ENCRYPTION_KEY
      ? { status: "ok", message: "GitHub OAuth config and token encryption key are set." }
      : { status: "error", message: "GitHub client id/secret or TOKEN_ENCRYPTION_KEY is missing." };
  }
  if (service === "llm") {
    return config.anthropic_api_key || config.gemini_api_key
      ? { status: "ok", message: "At least one LLM provider key is set." }
      : { status: "warning", message: "No LLM provider key set; deterministic mocks will run." };
  }
  if (service === "ai_service") {
    if (!config.url) return { status: "warning", message: "External AI service URL is not set." };
    try {
      const allowPrivateNetwork = allowPrivateAiEndpoints();
      const url = await assertSafeOutboundUrl(`${config.url.replace(/\/$/, "")}/health`, {
        allowHttp: allowPrivateNetwork,
        allowPrivateNetwork,
      });
      const res = await fetch(url, {
        headers: config.token ? { "X-Internal-Token": config.token } : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok
        ? { status: "ok", message: "AI service health check succeeded." }
        : { status: "error", message: `AI service health check returned ${res.status}.` };
    } catch {
      return { status: "error", message: "AI service health check failed." };
    }
  }
  if (service === "browserless") {
    if (!config.url || !config.token) return { status: "warning", message: "Browser rendering URL or token is missing; JavaScript-heavy portfolios will use static HTML only." };
    try {
      const origin = await assertSafeOutboundUrl(config.url);
      const url = new URL("/content", origin);
      url.searchParams.set("token", config.token);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://example.com" }),
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
      return res.ok ? { status: "ok", message: "Browser rendering request succeeded." } : { status: "error", message: `Browser rendering returned ${res.status}.` };
    } catch {
      return { status: "error", message: "Browser rendering test request failed." };
    }
  }
  if (service === "pagespeed") {
    if (!config.api_key) return { status: "warning", message: "PageSpeed API key is missing; portfolio analysis will use deterministic fallback checks." };
    try {
      const url = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
      url.searchParams.set("url", "https://example.com");
      url.searchParams.set("strategy", "MOBILE");
      url.searchParams.set("category", "PERFORMANCE");
      url.searchParams.set("key", config.api_key);
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
      return res.ok ? { status: "ok", message: "PageSpeed Insights API request succeeded." } : { status: "error", message: `PageSpeed Insights returned ${res.status}.` };
    } catch {
      return { status: "error", message: "PageSpeed Insights test request failed." };
    }
  }
  if (service === "interview_voice") {
    if (process.env.INTERVIEW_LIVE_ENABLED !== "true") return { status: "warning", message: "Live calls are off: set INTERVIEW_LIVE_ENABLED=true in the deployment." };
    if (config.live_enabled === "false") return { status: "warning", message: "Live calls are switched off in this configuration." };
    if ((config.live_provider || "openai") !== "openai") return { status: "error", message: "Only the openai live provider is implemented." };
    return { status: "ok", message: "Live calls are enabled. Check that Admin > AI has an enabled OpenAI key." };
  }
  return config.api_key || config.provider
    ? { status: "ok", message: "Email provider config is present." }
    : { status: "warning", message: "Email provider is not configured yet." };
}
