import "server-only";
import { cookies, headers } from "next/headers";
import { auth as clerkAuth, currentUser as clerkCurrentUser } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { hasAccountDeletionTombstone } from "./account-deletion";

type ServerUser = Awaited<ReturnType<typeof clerkCurrentUser>>;
type ServerContactUser = {
  primaryEmailAddressId?: string | null;
  emailAddresses?: ReadonlyArray<{
    id?: string | null;
    emailAddress?: string | null;
    verification?: { status?: string | null } | null;
  }> | null;
  firstName?: string | null;
  lastName?: string | null;
};

export type VerifiedServerContact = {
  email: string;
  name: string | null;
};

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

export async function getIdentityUserId(): Promise<string | null> {
  const testUserId = await mockUserId();
  if (testUserId) return testUserId;
  const { userId } = await clerkAuth();
  return userId;
}

export async function getAuthUserId(): Promise<string | null> {
  const userId = await getIdentityUserId();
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
  if (data?.account_status === "active") return userId;
  if (data?.account_status) return null;
  try {
    if (await hasAccountDeletionTombstone(userId)) return null;
  } catch (error) {
    console.error("[server-auth] account deletion state lookup failed:", error);
    if (process.env.NODE_ENV === "production") return null;
  }
  return userId;
}

export async function getCurrentServerUser(): Promise<ServerUser> {
  const testUserId = await mockUserId();
  if (testUserId) {
    const primaryEmailAddress = {
      id: "mock_primary_email",
      emailAddress: "test-playwright@example.com",
      verification: { status: "verified" },
    };
    return {
      id: testUserId,
      firstName: "Playwright",
      lastName: "Tester",
      primaryEmailAddressId: primaryEmailAddress.id,
      primaryEmailAddress,
      emailAddresses: [primaryEmailAddress],
    } as ServerUser;
  }
  return clerkCurrentUser();
}

export function verifiedPrimaryContactFromUser(
  user: ServerContactUser | null | undefined,
): VerifiedServerContact | null {
  if (!user) return null;
  const primaryEmailAddressId = user.primaryEmailAddressId?.trim();
  if (!primaryEmailAddressId) return null;
  const primaryEmail = user.emailAddresses?.find((entry) => entry.id === primaryEmailAddressId) ?? null;
  const email = primaryEmail?.emailAddress?.trim().toLowerCase() ?? "";
  if (!email || primaryEmail?.verification?.status !== "verified") return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || null;
  return { email, name };
}

export async function getVerifiedServerContact(): Promise<VerifiedServerContact | null> {
  const user = await getCurrentServerUser();
  return verifiedPrimaryContactFromUser(user);
}
