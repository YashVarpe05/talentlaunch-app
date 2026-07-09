import "server-only";
import { cookies, headers } from "next/headers";
import { auth as clerkAuth, currentUser as clerkCurrentUser } from "@clerk/nextjs/server";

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
  if (process.env.PLAYWRIGHT_TEST !== "true") return false;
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
  return userId;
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
