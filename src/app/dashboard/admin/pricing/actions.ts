"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { updateCareerGuidancePricing, updateProjectUnlockPricing } from "@/lib/admin-config";
import {
  PRICING_FEATURES,
  USAGE_LIMIT_FEATURES,
  deleteSubscriptionPlan,
  duplicateSubscriptionPlan,
  savePricingCoupon,
  saveSubscriptionPlan,
  setPricingCouponActive,
  type BillingPeriod,
  type PlanFeature,
  type PlanStatus,
} from "@/lib/pricing";

const PRICING_PATH = "/dashboard/admin/pricing";

export async function saveSubscriptionPlanAction(formData: FormData) {
  const admin = await requireAdmin();
  const features: Record<string, PlanFeature> = {};
  for (const feature of PRICING_FEATURES) {
    features[feature.id] = {
      included: checked(formData, `feature_${feature.id}`),
      limit: optionalInteger(formData, `feature_limit_${feature.id}`),
      period: text(formData, `feature_period_${feature.id}`, 30) || null,
    };
  }
  const usageLimits: Record<string, number> = {};
  for (const feature of USAGE_LIMIT_FEATURES) {
    const limit = optionalInteger(formData, `usage_${feature}`);
    if (limit !== null) usageLimits[feature] = limit;
  }
  const result = await saveSubscriptionPlan(admin.id, {
    id: text(formData, "planId", 50).toLowerCase(),
    name: text(formData, "name", 80),
    description: text(formData, "description", 500),
    badge: text(formData, "badge", 40) || null,
    status: text(formData, "status", 20) as PlanStatus,
    displayOrder: integer(formData, "displayOrder"),
    currency: text(formData, "currency", 3).toUpperCase(),
    prices: Object.fromEntries(
      (["monthly", "quarterly", "yearly", "lifetime", "trial"] as BillingPeriod[])
        .map((period) => [period, optionalInteger(formData, `${period}Price`)]),
    ) as Record<BillingPeriod, number | null>,
    trialDays: integer(formData, "trialDays"),
    taxPercent: decimal(formData, "taxPercent"),
    benefits: lines(formData, "benefits", 20, 160),
    features,
    usageLimits,
    aiLimits: numberFields(formData, ["daily_requests", "monthly_requests", "max_output_tokens", "concurrent_requests"], "ai_"),
    storageLimits: numberFields(formData, ["resume_upload_mb", "storage_mb", "project_upload_mb"], "storage_"),
    supportLevel: text(formData, "supportLevel", 40) || "standard",
    metadata: {},
    reason: text(formData, "reason", 300),
  });
  finish(result);
}

export async function duplicateSubscriptionPlanAction(formData: FormData) {
  const admin = await requireAdmin();
  const result = await duplicateSubscriptionPlan(
    admin.id,
    text(formData, "sourceId", 50),
    text(formData, "newId", 50),
    text(formData, "name", 80),
    text(formData, "reason", 300),
  );
  finish(result);
}

export async function deleteSubscriptionPlanAction(formData: FormData) {
  const admin = await requireAdmin();
  const result = await deleteSubscriptionPlan(
    admin.id,
    text(formData, "planId", 50),
    text(formData, "reason", 300),
  );
  finish(result);
}

export async function savePricingCouponAction(formData: FormData) {
  const admin = await requireAdmin();
  const result = await savePricingCoupon(admin.id, {
    id: text(formData, "couponId", 80),
    code: text(formData, "code", 40).toUpperCase(),
    description: text(formData, "description", 300),
    discountType: text(formData, "discountType", 20) === "fixed" ? "fixed" : "percent",
    discountValue: integer(formData, "discountValue"),
    currency: text(formData, "currency", 3).toUpperCase(),
    eligiblePlanIds: commaList(formData, "eligiblePlanIds", 50),
    eligibleUserIds: commaList(formData, "eligibleUserIds", 200),
    maxRedemptions: optionalInteger(formData, "maxRedemptions"),
    maxPerUser: integer(formData, "maxPerUser") || 1,
    startsAt: optionalDate(formData, "startsAt"),
    expiresAt: optionalDate(formData, "expiresAt"),
    isActive: checked(formData, "isActive"),
    reason: text(formData, "reason", 300),
  });
  finish(result);
}

export async function setPricingCouponActiveAction(formData: FormData) {
  const admin = await requireAdmin();
  const result = await setPricingCouponActive(
    admin.id,
    text(formData, "couponId", 80),
    text(formData, "isActive", 5) === "true",
    text(formData, "reason", 300),
  );
  finish(result);
}

export async function updateProjectUnlockPricingAction(formData: FormData) {
  const admin = await requireAdmin();
  const result = await updateProjectUnlockPricing(admin.id, {
    amount: integer(formData, "amount"),
    currency: text(formData, "currency", 3).toUpperCase(),
    isActive: checked(formData, "isActive"),
  });
  finish(result.ok ? { ok: true, message: "Project unlock pricing updated." } : result);
}

export async function updateCareerGuidancePricingAction(formData: FormData) {
  const admin = await requireAdmin();
  const result = await updateCareerGuidancePricing(admin.id, {
    amount: integer(formData, "amount"),
    currency: text(formData, "currency", 3).toUpperCase(),
    isActive: checked(formData, "isActive"),
  });
  finish(result.ok ? { ok: true, message: "Career guidance pricing updated." } : result);
}

async function requireAdmin() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PRICING_PATH}?error=Admin+access+required`);
  return admin;
}

function finish(result: { ok: boolean; message?: string; error?: string }): never {
  revalidatePath(PRICING_PATH);
  revalidatePath("/dashboard/billing");
  revalidatePath("/");
  const key = result.ok ? "updated" : "error";
  const message = result.ok ? result.message ?? "Pricing updated." : result.error ?? "Pricing update failed.";
  redirect(`${PRICING_PATH}?${key}=${encodeURIComponent(message)}`);
}

function text(formData: FormData, key: string, max: number): string {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function integer(formData: FormData, key: string): number {
  const value = Number(String(formData.get(key) ?? "0"));
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

function optionalInteger(formData: FormData, key: string): number | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.trunc(value) : -1;
}

function decimal(formData: FormData, key: string): number {
  const value = Number(String(formData.get(key) ?? "0"));
  return Number.isFinite(value) ? value : -1;
}

function checked(formData: FormData, key: string): boolean {
  return formData.getAll(key).map(String).includes("on");
}

function lines(formData: FormData, key: string, maxItems: number, maxLength: number): string[] {
  return String(formData.get(key) ?? "").split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean).slice(0, maxItems).map((entry) => entry.slice(0, maxLength));
}

function commaList(formData: FormData, key: string, maxItems: number): string[] {
  return String(formData.get(key) ?? "").split(/[\r\n,]/).map((entry) => entry.trim()).filter(Boolean).slice(0, maxItems);
}

function optionalDate(formData: FormData, key: string): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? "invalid" : date.toISOString();
}

function numberFields(formData: FormData, keys: string[], prefix: string): Record<string, number> {
  const result: Record<string, number> = {};
  for (const key of keys) {
    const value = optionalInteger(formData, `${prefix}${key}`);
    if (value !== null) result[key] = value;
  }
  return result;
}
