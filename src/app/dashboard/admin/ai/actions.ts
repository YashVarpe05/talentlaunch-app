"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import {
  addAiProviderKey,
  deleteAiModel,
  deleteAiProviderKey,
  parseDecimalField,
  parseIntegerField,
  runAiProviderTest,
  saveAiFeatureRoute,
  saveAiModel,
  saveAiProvider,
  updateAiProviderKey,
} from "@/lib/admin-ai";
import { clearAiRoutingCache } from "@/lib/ai-orchestrator";
import { clearAiPromptRegistryCache } from "@/lib/ai-prompt-registry";
import {
  activatePromptVersion,
  finishPromptExperiment,
  savePromptExperiment,
  savePromptVersion,
  updateAiIntelligenceStatus,
} from "@/lib/ai-intelligence";

const AI_PATH = "/dashboard/admin/ai";

function checked(formData: FormData, field: string): boolean {
  return formData.get(field) === "on";
}

function required(formData: FormData, field: string): string {
  return String(formData.get(field) ?? "").trim();
}

function finish(result: { ok: true } | { ok: false; error: string }, success: string): never {
  clearAiRoutingCache();
  clearAiPromptRegistryCache();
  revalidatePath(AI_PATH);
  redirect(`${AI_PATH}?${result.ok ? `updated=${encodeURIComponent(success)}` : `error=${encodeURIComponent(result.error)}`}`);
}

export async function savePromptVersionAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await savePromptVersion(admin.id, {
    promptId: required(formData, "promptId"),
    systemTask: required(formData, "systemTask"),
    changeNote: required(formData, "changeNote"),
  }), "Prompt version saved");
}

export async function activatePromptVersionAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await activatePromptVersion(admin.id, {
    promptId: required(formData, "promptId"),
    version: required(formData, "version"),
  }), "Prompt version activated");
}

export async function savePromptExperimentAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await savePromptExperiment(admin.id, {
    promptId: required(formData, "promptId"),
    name: required(formData, "name"),
    controlVersion: required(formData, "controlVersion"),
    challengerVersion: required(formData, "challengerVersion"),
    challengerAllocation: required(formData, "challengerAllocation"),
  }), "Prompt experiment started");
}

export async function finishPromptExperimentAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await finishPromptExperiment(admin.id, {
    experimentId: required(formData, "experimentId"),
    decision: required(formData, "decision"),
  }), "Prompt experiment closed");
}

export async function updateIntelligenceStatusAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  const kind = required(formData, "kind") === "alert" ? "alert" : "recommendation";
  finish(await updateAiIntelligenceStatus(admin.id, {
    kind,
    id: required(formData, "id"),
    status: required(formData, "status"),
  }), `${kind === "alert" ? "Alert" : "Recommendation"} updated`);
}

export async function saveProviderAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  const rateLimit = required(formData, "rateLimitRpm");
  const result = await saveAiProvider(admin.id, {
    id: required(formData, "id") || undefined,
    slug: required(formData, "slug").toLowerCase(),
    name: required(formData, "name"),
    adapter: required(formData, "adapter"),
    baseUrl: required(formData, "baseUrl") || undefined,
    enabled: checked(formData, "enabled"),
    priority: parseIntegerField(formData.get("priority"), -1, 0, 10_000),
    region: required(formData, "region") || undefined,
    timeoutMs: parseIntegerField(formData.get("timeoutMs"), -1, 1_000, 300_000),
    maxRetries: parseIntegerField(formData.get("maxRetries"), -1, 0, 5),
    rateLimitRpm: rateLimit ? parseIntegerField(formData.get("rateLimitRpm"), -1, 1, 1_000_000) : null,
    circuitFailureThreshold: parseIntegerField(formData.get("circuitFailureThreshold"), -1, 1, 20),
    circuitCooldownSeconds: parseIntegerField(formData.get("circuitCooldownSeconds"), -1, 5, 3_600),
  });
  finish(result, "Provider saved");
}

export async function addProviderKeyAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  const result = await addAiProviderKey(admin.id, {
    providerId: required(formData, "providerId"),
    label: required(formData, "label"),
    secret: required(formData, "secret"),
    priority: parseIntegerField(formData.get("priority"), -1, 0, 10_000),
  });
  finish(result, "Encrypted API key added");
}

export async function updateProviderKeyAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  const result = await updateAiProviderKey(admin.id, {
    keyId: required(formData, "keyId"),
    enabled: checked(formData, "enabled"),
    priority: parseIntegerField(formData.get("priority"), -1, 0, 10_000),
  });
  finish(result, "API key settings updated");
}

export async function deleteProviderKeyAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await deleteAiProviderKey(admin.id, required(formData, "keyId")), "API key removed");
}

export async function saveModelAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  const contextWindow = required(formData, "contextWindow");
  const result = await saveAiModel(admin.id, {
    id: required(formData, "id") || undefined,
    providerId: required(formData, "providerId"),
    modelId: required(formData, "modelId"),
    name: required(formData, "name"),
    enabled: checked(formData, "enabled"),
    isDefault: checked(formData, "isDefault"),
    priority: parseIntegerField(formData.get("priority"), -1, 0, 10_000),
    inputCostPerMillion: parseDecimalField(formData.get("inputCostPerMillion"), -1),
    outputCostPerMillion: parseDecimalField(formData.get("outputCostPerMillion"), -1),
    qualityScore: parseIntegerField(formData.get("qualityScore"), -1, 0, 100),
    latencyScore: parseIntegerField(formData.get("latencyScore"), -1, 0, 100),
    contextWindow: contextWindow ? parseIntegerField(formData.get("contextWindow"), -1, 1, 100_000_000) : null,
    supportsJson: checked(formData, "supportsJson"),
    supportsStreaming: checked(formData, "supportsStreaming"),
    supportsVision: checked(formData, "supportsVision"),
  });
  finish(result, "Model saved");
}

export async function deleteModelAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await deleteAiModel(admin.id, required(formData, "id")), "Model removed");
}

export async function saveRouteAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  const rawChain = required(formData, "modelChain");
  const timeout = required(formData, "timeoutMs");
  const result = await saveAiFeatureRoute(admin.id, {
    feature: required(formData, "feature").toLowerCase(),
    agent: required(formData, "agent"),
    mode: required(formData, "mode"),
    modelChain: rawChain.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean),
    enabled: checked(formData, "enabled"),
    maxAttempts: parseIntegerField(formData.get("maxAttempts"), -1, 1, 20),
    timeoutMs: timeout ? parseIntegerField(formData.get("timeoutMs"), -1, 1_000, 300_000) : null,
  });
  finish(result, "Feature route saved");
}

export async function testProviderAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AI_PATH}?error=Admin+access+required`);
  finish(await runAiProviderTest(admin.id, required(formData, "id")), "Provider health check succeeded");
}
