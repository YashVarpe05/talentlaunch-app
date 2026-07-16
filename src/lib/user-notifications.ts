import "server-only";

import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export type UserNotification = {
  id: string;
  title: string;
  body: string;
  type: string;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  type: string;
  metadata: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
};

function normalizeNotification(row: NotificationRow): UserNotification {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    type: row.type,
    metadata: row.metadata ?? {},
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export async function listUserNotifications(userId: string): Promise<UserNotification[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("user_notifications")
    .select("id, title, body, type, metadata, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[notifications] list failed:", error.message);
    return [];
  }
  return (data as NotificationRow[]).map(normalizeNotification);
}

export async function markUserNotificationsRead(userId: string, id?: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  let query = supabase
    .from("user_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (id) query = query.eq("id", id);
  const { error } = await query;
  if (error) throw new Error(`Unable to update notifications: ${error.message}`);
}
