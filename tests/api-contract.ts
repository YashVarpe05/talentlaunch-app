import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  apiData,
  ApiError,
  decodeApiOffsetCursor,
  encodeApiOffsetCursor,
  parseApiPagination,
  readApiJson,
  withApiContract,
} from "../src/lib/api-contract";

(process.env as Record<string, string | undefined>).NODE_ENV = "test";

const jsonHeaders = { "Content-Type": "application/json" };

async function verifyResponses(): Promise<void> {
  const success = withApiContract(async () => Response.json({ ok: true, count: 2 }));
  const successResponse = await success(new Request("https://talentlaunch.test/api/example", {
    headers: { "x-request-id": "test-request-1234" },
  }));
  const successBody = await successResponse.json();
  assert.equal(successBody.ok, true, "legacy success fields remain available during migration");
  assert.deepEqual(successBody.data, { ok: true, count: 2 });
  assert.equal(successBody.meta.requestId, "test-request-1234");
  assert.equal(successBody.meta.schemaVersion, "1.0");
  assert.ok(!Number.isNaN(Date.parse(successBody.meta.timestamp)));
  assert.equal(successResponse.headers.get("x-request-id"), "test-request-1234");
  assert.ok(successResponse.headers.has("server-timing"));

  const canonical = withApiContract(async (request) => apiData(request, {
    uploadTargets: [{ kind: "profile", objectPath: "private/profile.pdf" }],
  }, 201));
  const canonicalResponse = await canonical(new Request("https://talentlaunch.test/api/linkedin/uploads", {
    headers: { "x-request-id": "test-request-5678" },
  }));
  const canonicalBody = await canonicalResponse.json();
  assert.equal(canonicalResponse.status, 201);
  assert.deepEqual(
    canonicalBody.uploadTargets,
    [{ kind: "profile", objectPath: "private/profile.pdf" }],
    "apiData compatibility fields survive contract normalization",
  );
  assert.deepEqual(canonicalBody.data, {
    uploadTargets: [{ kind: "profile", objectPath: "private/profile.pdf" }],
  });
  assert.equal(canonicalBody.meta.requestId, "test-request-5678");

  const failure = withApiContract(async () => Response.json(
    { error: "Invalid value." },
    { status: 400, headers: { "Retry-After": "30" } },
  ));
  const failureResponse = await failure(new Request("https://talentlaunch.test/api/example"));
  const failureBody = await failureResponse.json();
  assert.equal(failureResponse.status, 400);
  assert.equal(failureResponse.headers.get("content-type")?.includes("application/problem+json"), true);
  assert.equal(failureBody.code, "VALIDATION_FAILED");
  assert.equal(failureBody.detail, "Invalid value.");
  assert.equal(failureBody.error, failureBody.detail, "legacy error readers remain compatible");
  assert.equal(failureBody.status, 400);
  assert.equal(failureResponse.headers.get("retry-after"), "30", "error response headers are preserved");
  assert.ok(failureBody.requestId);
  assert.ok(!Number.isNaN(Date.parse(failureBody.timestamp)));

  const unexpected = withApiContract(async () => { throw new Error("secret detail"); });
  const unexpectedResponse = await unexpected(new Request("https://talentlaunch.test/api/example"));
  const unexpectedBody = await unexpectedResponse.json();
  assert.equal(unexpectedResponse.status, 500);
  assert.equal(unexpectedBody.code, "INTERNAL_ERROR");
  assert.equal(unexpectedBody.detail.includes("secret detail"), false, "unexpected errors do not leak internals");

  const download = withApiContract(async () => new Response("a,b\n1,2", {
    headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=test.csv" },
  }));
  const downloadResponse = await download(new Request("https://talentlaunch.test/api/export"));
  assert.equal(await downloadResponse.text(), "a,b\n1,2");
  assert.ok(downloadResponse.headers.get("x-request-id"));

  const redirect = withApiContract(async () => Response.redirect("https://talentlaunch.test/sign-in", 302));
  const redirectResponse = await redirect(new Request("https://talentlaunch.test/api/connect"));
  assert.equal(redirectResponse.status, 302);
  assert.equal(redirectResponse.headers.get("location"), "https://talentlaunch.test/sign-in");
  assert.ok(redirectResponse.headers.get("x-request-id"));
}

async function verifyInputs(): Promise<void> {
  const valid = new Request("https://talentlaunch.test/api/example", {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ name: "Talent Launch" }),
  });
  assert.deepEqual(await readApiJson(valid, 100), { name: "Talent Launch" });

  await assert.rejects(
    readApiJson(new Request("https://talentlaunch.test/api/example", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "{}",
    })),
    (error: unknown) => error instanceof ApiError && error.status === 415,
  );
  await assert.rejects(
    readApiJson(new Request("https://talentlaunch.test/api/example", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ value: "too large" }),
    }), 4),
    (error: unknown) => error instanceof ApiError && error.status === 413,
  );

  const paginationRequest = new Request("https://talentlaunch.test/api/items?limit=25&cursor=abc");
  assert.deepEqual(parseApiPagination(paginationRequest), { limit: 25, cursor: "abc" });
  assert.throws(
    () => parseApiPagination(new Request("https://talentlaunch.test/api/items?limit=0")),
    (error: unknown) => error instanceof ApiError && error.status === 400,
  );
  const cursor = encodeApiOffsetCursor(40);
  assert.equal(decodeApiOffsetCursor(cursor), 40);
  assert.throws(() => decodeApiOffsetCursor("not-a-valid-offset"), ApiError);
}

async function verifyMutationOriginProtection(): Promise<void> {
  const mutation = withApiContract(async () => Response.json({ ok: true }));
  const sameOrigin = await mutation(new Request("https://talentlaunch.test/api/example", {
    method: "POST",
    headers: { Origin: "https://talentlaunch.test", Cookie: "session=private" },
  }));
  assert.equal(sameOrigin.status, 200);

  const crossOrigin = await mutation(new Request("https://talentlaunch.test/api/example", {
    method: "POST",
    headers: { Origin: "https://attacker.example", Cookie: "session=private", "Sec-Fetch-Site": "cross-site" },
  }));
  assert.equal(crossOrigin.status, 403);
  assert.equal((await crossOrigin.json()).code, "CROSS_SITE_REQUEST_BLOCKED");

  const missingOrigin = await mutation(new Request("https://talentlaunch.test/api/example", {
    method: "POST",
    headers: { Cookie: "session=private" },
  }));
  assert.equal(missingOrigin.status, 403);

  const bearerRequest = await mutation(new Request("https://talentlaunch.test/api/example", {
    method: "POST",
    headers: { Authorization: "Bearer signed-token" },
  }));
  assert.equal(bearerRequest.status, 200);

  const webhook = withApiContract(async () => Response.json({ ok: true }), { csrfProtection: false });
  const webhookResponse = await webhook(new Request("https://talentlaunch.test/api/webhook", {
    method: "POST",
    headers: { Origin: "https://provider.example", "Sec-Fetch-Site": "cross-site" },
  }));
  assert.equal(webhookResponse.status, 200);
}

function verifyRouteArchitecture(): void {
  const apiRoot = path.join(process.cwd(), "src", "app", "api");
  const routeFiles: string[] = [];
  const walk = (directory: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (entry.name === "route.ts") routeFiles.push(fullPath);
    }
  };
  walk(apiRoot);
  assert.ok(routeFiles.length >= 50, "all API routes are included in the audit");

  const authExceptions = new Map([
    [path.join("payments", "webhook", "route.ts"), "verifyWebhookSignature"],
    [path.join("career-guidance", "calcom-webhook", "route.ts"), "x-cal-signature-256"],
    [path.join("admin", "reminders", "run", "route.ts"), "safeEqual"],
    [path.join("internal", "jobs", "domain-events", "route.ts"), "safeEqual"],
    [path.join("internal", "jobs", "learning-catalog", "route.ts"), "safeEqual"],
    [path.join("internal", "jobs", "job-feed", "route.ts"), "safeEqual"],
    [path.join("test-auth", "sign-in", "route.ts"), "isLocalPlaywrightRuntime"],
  ]);
  for (const file of routeFiles) {
    const source = fs.readFileSync(file, "utf8");
    const relative = path.relative(apiRoot, file);
    assert.match(source, /withApiContract/, `${relative} uses the shared API contract`);
    assert.doesNotMatch(source, /export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)/, `${relative} cannot bypass the shared API contract`);
    assert.match(source, /export const (GET|POST|PUT|PATCH|DELETE) = withApiContract\(/, `${relative} exports wrapped handlers`);
    assert.doesNotMatch(source, /await\s+(req|request)\.json\(/, `${relative} uses bounded JSON parsing`);
    assert.doesNotMatch(source, /console\.(error|warn|info|log)/, `${relative} uses request-aware structured logging`);

    const exceptionSignal = authExceptions.get(relative);
    if (exceptionSignal) {
      assert.ok(source.includes(exceptionSignal), `${relative} verifies its non-user credential`);
    } else {
      assert.match(source, /getAuthUserId|getIdentityUserId|requiredFeature|requireFeature|requireAdminApi|requireInterviewApiAccess|recruiterApiUser|enterpriseApiUser/, `${relative} declares authentication or authorization`);
    }
  }
}

async function verifyCronAuthentication(): Promise<void> {
  const previousSecret = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    const cronPaths = ["/api/admin/reminders/run", "/api/internal/jobs/domain-events", "/api/internal/jobs/job-feed"];
    const routes = await Promise.all([
      import("../src/app/api/admin/reminders/run/route"),
      import("../src/app/api/internal/jobs/domain-events/route"),
      import("../src/app/api/internal/jobs/job-feed/route"),
    ]);
    for (const [index, route] of routes.entries()) {
      const path = cronPaths[index];
      for (const [method, handler] of [["GET", route.GET], ["POST", route.POST]] as const) {
        const missing = await handler(new Request(`https://talentlaunch.test${path}`, { method }));
        assert.equal(missing.status, 503, `${method} ${path} fails closed without CRON_SECRET`);
      }
    }

    process.env.CRON_SECRET = "test-cron-secret";
    for (const [index, route] of routes.entries()) {
      const path = cronPaths[index];
      for (const [method, handler] of [["GET", route.GET], ["POST", route.POST]] as const) {
        const unauthorized = await handler(new Request(`https://talentlaunch.test${path}`, {
          method,
          headers: { Authorization: "Bearer wrong-secret" },
        }));
        assert.equal(unauthorized.status, 401, `${method} ${path} rejects the wrong cron credential`);
      }
    }
  } finally {
    if (previousSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
  }
}

async function verifyLearningCatalogCronAuthentication(): Promise<void> {
  const previousSecret = process.env.CRON_SECRET;
  const route = await import("../src/app/api/internal/jobs/learning-catalog/route");
  const url = "https://talentlaunch.test/api/internal/jobs/learning-catalog";
  try {
    delete process.env.CRON_SECRET;
    for (const [method, handler] of [["GET", route.GET], ["POST", route.POST]] as const) {
      assert.equal((await handler(new Request(url, { method }))).status, 503, `${method} learning-catalog fails closed without CRON_SECRET`);
    }
    process.env.CRON_SECRET = "test-cron-secret";
    for (const [method, handler] of [["GET", route.GET], ["POST", route.POST]] as const) {
      const unauthorized = await handler(new Request(url, { method, headers: { Authorization: "Bearer wrong-secret" } }));
      assert.equal(unauthorized.status, 401, `${method} learning-catalog rejects the wrong cron credential`);
    }
  } finally {
    if (previousSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
  }
}

async function main(): Promise<void> {
  await verifyResponses();
  await verifyInputs();
  await verifyMutationOriginProtection();
  verifyRouteArchitecture();
  await verifyCronAuthentication();
  await verifyLearningCatalogCronAuthentication();
  console.log("API contract tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
