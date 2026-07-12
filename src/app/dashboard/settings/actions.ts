"use server";

import { redirect } from "next/navigation";
import { getAuthUserId } from "@/lib/server-auth";
import { saveUserSettings } from "@/lib/user-settings";

export async function updateUserSettingsAction(formData: FormData): Promise<void> {
  const userId = await getAuthUserId();
  if (!userId) redirect("/sign-in");
  try {
    await saveUserSettings(userId, {
      timezone: formData.get("timezone"),
      emailNotifications: formData.get("emailNotifications") === "on",
      weeklyDigest: formData.get("weeklyDigest") === "on",
      productUpdates: formData.get("productUpdates") === "on",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Settings could not be saved.";
    redirect(`/dashboard/settings?error=${encodeURIComponent(message)}`);
  }
  redirect("/dashboard/settings?saved=1");
}
