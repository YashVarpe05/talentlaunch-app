import { withApiContract } from "@/lib/api-contract";
import { NextRequest, NextResponse } from "next/server";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";

const MOCK_USER_ID = "test_playwright_user";

function hostName(host: string | null): string {
  const value = (host ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (value.startsWith("[")) return value.slice(1, value.indexOf("]"));
  return value.split(":")[0] ?? "";
}

function isLocalPlaywrightRequest(req: NextRequest): boolean {
  return (
    isLocalPlaywrightRuntime() &&
    ["localhost", "127.0.0.1", "::1"].includes(hostName(req.headers.get("host")))
  );
}

async function POSTHandler(req: NextRequest) {
  if (!isLocalPlaywrightRequest(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const response = NextResponse.redirect(new URL("/dashboard", req.url), { status: 303 });
  response.cookies.set("mock_user", MOCK_USER_ID, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60,
  });
  return response;
}

export const POST = withApiContract(POSTHandler);
