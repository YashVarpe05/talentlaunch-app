import "server-only";

import { getSupabaseAdmin } from "./supabase/admin";

export type UserSettings = {
  timezone: string;
  emailNotifications: boolean;
  weeklyDigest: boolean;
  productUpdates: boolean;
};

const DEFAULT_SETTINGS: UserSettings = {
  timezone: "Asia/Kolkata",
  emailNotifications: true,
  weeklyDigest: true,
  productUpdates: false,
};

export async function getUserSettings(userId: string): Promise<UserSettings> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return DEFAULT_SETTINGS;
  const { data } = await supabase.from("app_users").select("timezone, preferences").eq("id", userId).maybeSingle();
  const preferences = record(data?.preferences);
  return {
    timezone: validTimezone(data?.timezone) ?? DEFAULT_SETTINGS.timezone,
    emailNotifications: boolean(preferences.emailNotifications, DEFAULT_SETTINGS.emailNotifications),
    weeklyDigest: boolean(preferences.weeklyDigest, DEFAULT_SETTINGS.weeklyDigest),
    productUpdates: boolean(preferences.productUpdates, DEFAULT_SETTINGS.productUpdates),
  };
}

export async function saveUserSettings(userId: string, input: Record<string, unknown>): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Settings storage is unavailable.");
  const settings = parseUserSettings(input);
  const { data, error: readError } = await supabase.from("app_users").select("preferences").eq("id", userId).maybeSingle();
  if (readError || !data) throw new Error("User settings could not be loaded.");
  const preferences = {
    ...record(data.preferences),
    emailNotifications: settings.emailNotifications,
    weeklyDigest: settings.weeklyDigest,
    productUpdates: settings.productUpdates,
  };
  const { error } = await supabase.from("app_users").update({ timezone: settings.timezone, preferences, updated_at: new Date().toISOString() }).eq("id", userId);
  if (error) throw new Error("User settings could not be saved.");
}

export function parseUserSettings(input: Record<string, unknown>): UserSettings {
  const timezone = validTimezone(input.timezone);
  if (!timezone) throw new Error("Choose a valid IANA time zone, such as Asia/Kolkata.");
  return {
    timezone,
    emailNotifications: input.emailNotifications === true,
    weeklyDigest: input.weeklyDigest === true,
    productUpdates: input.productUpdates === true,
  };
}

function validTimezone(value: unknown): string | null {
  const timezone = String(value ?? "").trim().slice(0, 100);
  if (!timezone) return null;
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }).format(); return timezone; }
  catch { return null; }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function boolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
