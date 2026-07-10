import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";

type MockRequest = {
  headers: { get(name: string): string | null };
  nextUrl: { pathname: string; clone(): URL };
};

type MockAuth = {
  userId: string | null;
  protect: () => void;
};

function hostName(host: string | null): string {
  const value = (host ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (value.startsWith("[")) return value.slice(1, value.indexOf("]"));
  return value.split(":")[0] ?? "";
}

function isLocalHost(host: string | null): boolean {
  return ["localhost", "127.0.0.1", "::1"].includes(hostName(host));
}

async function allowMockAuth(): Promise<boolean> {
  const headerStore = await headers();
  return isLocalHost(headerStore.get("host"));
}

export function createRouteMatcher(patterns: string[]) {
  return (req: MockRequest) => {
    const pathname = req?.nextUrl?.pathname || "";
    return patterns.some((p) => {
      const cleanPattern = p.replace(/\(\.\*\)/g, "");
      return pathname.startsWith(cleanPattern);
    });
  };
}

export function clerkMiddleware(
  handler?: (auth: MockAuth, req: MockRequest) => Promise<Response | void> | Response | void,
) {
  return async (req: MockRequest) => {
    if (handler) {
      const cookieHeader = req.headers.get("cookie") || "";
      const hasCookie = isLocalHost(req.headers.get("host")) && cookieHeader.includes("mock_user=");
      const mockAuth = {
        userId: hasCookie ? "test_playwright_user" : null,
        protect: () => {
          if (!hasCookie) {
            throw new Error("Clerk Mock: Redirect to sign-in");
          }
        },
      };
      try {
        const res = await handler(mockAuth, req);
        if (res) return res;
      } catch (err: unknown) {
        if (err instanceof Error && err.message === "Clerk Mock: Redirect to sign-in") {
          const url = req.nextUrl.clone();
          url.pathname = "/";
          return NextResponse.redirect(url);
        }
        throw err;
      }
    }
    return NextResponse.next();
  };
}

export async function auth() {
  if (!(await allowMockAuth())) return { userId: null };
  const cookieStore = await cookies();
  const userId = cookieStore.get("mock_user")?.value;
  return {
    userId: userId || null,
  };
}

export async function currentUser() {
  if (!(await allowMockAuth())) return null;
  const cookieStore = await cookies();
  const userId = cookieStore.get("mock_user")?.value;
  if (!userId) return null;

  return {
    id: userId,
    firstName: "Playwright",
    lastName: "Tester",
    primaryEmailAddress: {
      emailAddress: "test-playwright@example.com",
    },
  };
}

export async function clerkClient() {
  return {
    users: {
      deleteUser: async () => ({ deleted: true }),
    },
  };
}
