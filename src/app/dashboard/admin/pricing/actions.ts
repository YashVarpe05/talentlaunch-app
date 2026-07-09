"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { updateProjectUnlockPricing } from "@/lib/admin-config";

const PRICING_PATH = "/dashboard/admin/pricing";

export async function updateProjectUnlockPricingAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PRICING_PATH}?error=Admin+access+required`);
  const amount = Number(String(formData.get("amount") ?? "0"));
  const currency = String(formData.get("currency") ?? "INR");
  const isActive = formData.getAll("isActive").map(String).includes("on");
  const result = await updateProjectUnlockPricing(admin.id, { amount, currency, isActive });
  revalidatePath(PRICING_PATH);
  redirect(`${PRICING_PATH}?${result.ok ? "updated=Pricing+updated" : `error=${encodeURIComponent(result.error)}`}`);
}
