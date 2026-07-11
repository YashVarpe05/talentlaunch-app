import "server-only";
import { cookies, headers } from "next/headers";
import { auth as clerkAuth, currentUser as clerkCurrentUser } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

type ServerUser = Awaited<ReturnType<typeof clerkCurrentUser>>;

function hostName(host: string | null): string {
  const value = (host ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (value.startsWith("[")) return value.slice(1, value.indexOf("]"));
  return value.split(":")[0] ?? "";
}

function isLocalHost(host: string | null): boolean {
  return ["localhost", "127.0.0.1", "::1"].includes(hostName(host));
}

async function allowPlaywrightAuthBypass(): Promise<boolean> {
  if (!isLocalPlaywrightRuntime()) return false;
  const headerStore = await headers();
  return isLocalHost(headerStore.get("host"));
}

async function mockUserId(): Promise<string | null> {
  if (!(await allowPlaywrightAuthBypass())) return null;
  const cookieStore = await cookies();
  return cookieStore.get("mock_user")?.value || null;
}

export async function getAuthUserId(): Promise<string | null> {
  const testUserId = await mockUserId();
  if (testUserId) return testUserId;
  const { userId } = await clerkAuth();
  if (!userId) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return userId;
  const { data, error } = await supabase
    .from("app_users")
    .select("account_status")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    // Legacy databases do not have account_status yet. Clerk authentication
    // remains authoritative until the account-management migration is applied.
    if (isMissingSchemaError(error)) return userId;
    console.error("[server-auth] account status lookup failed:", error.message);
    return process.env.NODE_ENV === "production" ? null : userId;
  }
  return data?.account_status && data.account_status !== "active" ? null : userId;
}

export async function getCurrentServerUser(): Promise<ServerUser> {
  const testUserId = await mockUserId();
  if (testUserId) {
    return {
      id: testUserId,
      firstName: "Playwright",
      lastName: "Tester",
      primaryEmailAddress: {
        emailAddress: "test-playwright@example.com",
      },
    } as ServerUser;
  }
  return clerkCurrentUser();
}
