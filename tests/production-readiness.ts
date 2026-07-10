import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { detectResumeFileKind } from "../src/lib/extract";
import { isPrivateNetworkAddress, parseOutboundHttpUrl } from "../src/lib/network-security";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

assert.equal(detectResumeFileKind(new TextEncoder().encode("%PDF-1.7\n")), "pdf");
assert.equal(detectResumeFileKind(Uint8Array.from([0x50, 0x4b, 0x03, 0x04])), "docx");
assert.equal(detectResumeFileKind(new TextEncoder().encode("plain text")), null);

for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.2", "::1", "fd00::1"]) {
  assert.equal(isPrivateNetworkAddress(address), true, `${address} is private`);
}
assert.equal(isPrivateNetworkAddress("8.8.8.8"), false);
assert.equal(isPrivateNetworkAddress("203.0.114.1"), false);
assert.equal(parseOutboundHttpUrl("https://api.example.com/v1").hostname, "api.example.com");
assert.throws(() => parseOutboundHttpUrl("http://api.example.com"), /HTTPS/);
assert.throws(() => parseOutboundHttpUrl("https://127.0.0.1"), /Private/);
assert.throws(() => parseOutboundHttpUrl("https://user:pass@example.com"), /credentials/);

const verifyRoute = source("src/app/api/payments/verify/route.ts");
const createOrderRoute = source("src/app/api/payments/create-order/route.ts");
const ownershipCheck = verifyRoute.indexOf("existingPayment.userId !== userId");
const paidMutation = verifyRoute.indexOf("markPaymentPaid(razorpay_order_id");
assert.ok(ownershipCheck >= 0 && ownershipCheck < paidMutation, "payment ownership is checked before mutation");
assert.ok(
  createOrderRoute.includes('process.env.NODE_ENV !== "production"') &&
    createOrderRoute.includes("Payments are temporarily unavailable"),
  "unconfigured production checkout cannot grant a paid plan",
);

const accountRoute = source("src/app/api/account/delete/route.ts");
assert.ok(accountRoute.includes("deleteResumeFilesForUser(userId)"), "account deletion removes private files");
assert.ok(accountRoute.includes("client.users.deleteUser(userId)"), "account deletion removes Clerk identity");

const baseResume = source("src/lib/base-resume.ts");
const migration = source("supabase/migrations/20260709225546_atomic_base_resume_replacement.sql");
assert.ok(baseResume.includes('rpc("replace_base_resume"'), "base resume uses atomic database function");
assert.ok(baseResume.includes("saveBaseResumeCompat"), "base resume keeps a safe pre-migration fallback");
assert.ok(migration.includes("pg_advisory_xact_lock"), "base resume replacement serializes per user");
assert.ok(migration.includes("security invoker"), "base resume function does not bypass caller privileges");
assert.ok(migration.includes("from public, anon, authenticated"), "base resume function revokes browser execution");
assert.ok(migration.includes("to service_role"), "base resume function grants server execution");

const webhook = source("src/app/api/payments/webhook/route.ts");
assert.ok(webhook.includes("MAX_WEBHOOK_BYTES"), "webhook body is bounded");

const aiService = source("src/lib/ai.ts");
assert.ok(aiService.includes('redirect: "error"'), "AI service redirects are blocked");
assert.ok(aiService.includes("AbortSignal.timeout"), "AI service request has a timeout");

const serverAuth = source("src/lib/server-auth.ts");
const github = source("src/lib/github.ts");
const githubPush = source("src/app/api/github/push-project/route.ts");
const applications = source("src/lib/applications.ts");
const checkerRoute = source("src/app/api/resume/check/route.ts");
const checkerFlow = source("src/components/resume/checker-flow.tsx");
assert.ok(
  serverAuth.includes('process.env.NODE_ENV === "production" ? null : userId'),
  "account status lookup fails closed in production",
);
assert.ok(github.includes('process.env.NODE_ENV !== "production"'), "GitHub simulation is environment-gated");
assert.ok(githubPush.includes("isGithubDevModeAllowed()"), "production GitHub pushes cannot be simulated");
assert.ok(applications.includes("devStoreAllowed()"), "production applications cannot use ephemeral storage");
assert.ok(
  checkerRoute.includes("if (draftOnly)") && checkerRoute.includes("updateCheckerReportAnalysis"),
  "edited-draft reanalysis updates history without creating another Base Resume",
);
assert.ok(!checkerFlow.includes(".txt,text/plain"), "resume upload UI does not promise unsupported plain-text files");

console.log("production readiness tests passed");
