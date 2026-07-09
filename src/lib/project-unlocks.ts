import "server-only";
import { randomUUID } from "crypto";
import type { ProjectTemplate } from "./projects";
import { getProjectUnlockPricing } from "./admin-config";
import { getSupabaseAdmin } from "./supabase/admin";

export type ProjectUnlockStatus = {
  templateRef: string;
  adminTemplateId: string | null;
  requiresUnlock: boolean;
  unlocked: boolean;
  amount: number;
  currency: string;
};

type DevUnlock = {
  id: string;
  user_id: string;
  template_ref: string;
  admin_template_id: string | null;
  amount: number;
  currency: string;
  source: string;
  created_at: string;
};

const globalForUnlocks = globalThis as typeof globalThis & {
  __talentLaunchProjectUnlocks?: DevUnlock[];
  __talentLaunchProjectUnlockPrice?: { amount: number; currency: string; isActive: boolean };
};

const devUnlocks = globalForUnlocks.__talentLaunchProjectUnlocks ?? [];
globalForUnlocks.__talentLaunchProjectUnlocks = devUnlocks;

function templateRef(template: ProjectTemplate): string {
  return template.templateRef ?? template.id;
}

function adminTemplateId(template: ProjectTemplate): string | null {
  return template.adminTemplateId ?? null;
}

export function setDevProjectUnlockPriceForTests(amount: number, currency = "INR", isActive = true): void {
  globalForUnlocks.__talentLaunchProjectUnlockPrice = { amount, currency, isActive };
  devUnlocks.splice(0, devUnlocks.length);
}

async function projectPrice(template: ProjectTemplate): Promise<{ amount: number; currency: string; isActive: boolean }> {
  const globalPrice = globalForUnlocks.__talentLaunchProjectUnlockPrice ?? (await getProjectUnlockPricing());
  const amount = template.priceAmount ?? globalPrice.amount;
  const currency = template.priceCurrency ?? globalPrice.currency;
  return { amount: Math.max(0, Number(amount) || 0), currency: currency || "INR", isActive: globalPrice.isActive };
}

export async function getProjectUnlockStatus(
  userId: string,
  template: ProjectTemplate,
): Promise<ProjectUnlockStatus> {
  const pricing = await projectPrice(template);
  const requiresUnlock = template.requiresUnlock !== false && pricing.isActive;
  const unlocked = !requiresUnlock || (await hasProjectUnlock(userId, template));
  return {
    templateRef: templateRef(template),
    adminTemplateId: adminTemplateId(template),
    requiresUnlock,
    unlocked,
    amount: requiresUnlock ? pricing.amount : 0,
    currency: pricing.currency,
  };
}

export async function listProjectUnlockStatuses(
  userId: string,
  templates: ProjectTemplate[],
): Promise<Map<string, ProjectUnlockStatus>> {
  const entries = await Promise.all(
    templates.map(async (template) => [template.id, await getProjectUnlockStatus(userId, template)] as const),
  );
  return new Map(entries);
}

async function hasProjectUnlock(userId: string, template: ProjectTemplate): Promise<boolean> {
  const ref = templateRef(template);
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return devUnlocks.some((unlock) => unlock.user_id === userId && unlock.template_ref === ref);
  }
  const { data, error } = await supabase
    .from("project_unlocks")
    .select("id")
    .eq("user_id", userId)
    .eq("template_ref", ref)
    .maybeSingle();
  if (error) {
    console.error("[project-unlocks] lookup failed:", error.message);
    return false;
  }
  return Boolean(data);
}

export async function grantProjectUnlock(input: {
  userId: string;
  template: ProjectTemplate;
  amount: number;
  currency: string;
  source: "free" | "payment" | "admin" | "legacy";
  paymentId?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const ref = templateRef(input.template);
  const adminId = adminTemplateId(input.template);
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const existing = devUnlocks.find((unlock) => unlock.user_id === input.userId && unlock.template_ref === ref);
    if (existing) return { ok: true };
    devUnlocks.push({
      id: randomUUID(),
      user_id: input.userId,
      template_ref: ref,
      admin_template_id: adminId,
      amount: input.amount,
      currency: input.currency,
      source: input.source,
      created_at: new Date().toISOString(),
    });
    return { ok: true };
  }

  const { error } = await supabase.from("project_unlocks").upsert(
    {
      user_id: input.userId,
      template_ref: ref,
      admin_template_id: adminId,
      payment_id: input.paymentId ?? null,
      amount: input.amount,
      currency: input.currency,
      source: input.source,
    },
    { onConflict: "user_id,template_ref" },
  );
  if (error) {
    console.error("[project-unlocks] grant failed:", error.message);
    return { ok: false, error: "Could not unlock this project. Run the latest Supabase schema first." };
  }
  return { ok: true };
}

export async function ensureFreeProjectUnlock(
  userId: string,
  template: ProjectTemplate,
): Promise<{ ok: true; status: ProjectUnlockStatus } | { ok: false; status: ProjectUnlockStatus; error: string }> {
  const status = await getProjectUnlockStatus(userId, template);
  if (status.unlocked) return { ok: true, status };
  if (status.amount > 0) {
    return { ok: false, status, error: "Payment required to unlock this project." };
  }
  const granted = await grantProjectUnlock({
    userId,
    template,
    amount: 0,
    currency: status.currency,
    source: "free",
  });
  if (!granted.ok) return { ok: false, status, error: granted.error };
  return { ok: true, status: { ...status, unlocked: true } };
}
