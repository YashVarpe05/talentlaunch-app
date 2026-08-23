<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# TalentLaunch engineering workflow

Before changing a module:

1. Read `.ai/README.md` and the relevant section of `docs/ENGINEERING.md`.
2. Trace the complete path from page or API route to service, repository/provider, database, and tests.
3. Reuse existing contracts and helpers. Do not introduce a second Resume JSON, API envelope, AI router, tenant model, or permission system.
4. Keep the change scoped to the requested module. Preserve compatibility routes and existing user changes.
5. Run the smallest relevant test script first, then lint and TypeScript. Run the full suite and production build for cross-cutting or release changes.

Treat Ponytail as a simplification and over-engineering review tool. It does not replace reading the codebase or the canonical architecture documents.

## Loop Engineering gate

For every non-trivial task, read `.ai/LOOP_ENGINEERING.md` and decide whether to apply or skip a
loop. Apply one only when the work is repeatable, objectively verifiable, end-to-end actionable, and
bounded by explicit success and failure stops. Briefly tell the user when a loop is intentionally
skipped. Prefer deterministic checkers and a single-agent closed loop; add specialist agents only
for independent, justified work. Keep auth, payments, migrations, secrets, security policy, and
deployments deterministic and human-controlled.
