import assert from "node:assert/strict";
import { normalizeProjectFiles, parseProjectFilesJson } from "../src/lib/project-files";

function paths(input: ReturnType<typeof normalizeProjectFiles>): string[] {
  return input.files.map((file) => file.path);
}

{
  const result = normalizeProjectFiles([
    { path: "src/app/page.tsx", content: "export default function Page() { return null }\n" },
    { path: "lib/util.ts", content: "export const ok = true;\n" },
  ]);
  assert.deepEqual(paths(result), ["lib/util.ts", "src/app/page.tsx"]);
}

assert.throws(
  () => normalizeProjectFiles([{ path: "/etc/passwd", content: "nope" }]),
  /Unsafe project path/,
);
assert.throws(
  () => normalizeProjectFiles([{ path: "../secret.ts", content: "nope" }]),
  /Unsafe project path/,
);

{
  const result = normalizeProjectFiles([
    { path: ".env.local", content: "TOKEN=secret\n" },
    { path: "id_rsa", content: "private key\n" },
    { path: "node_modules/pkg/index.js", content: "module.exports = {}\n" },
    { path: "src/index.ts", content: "console.log('safe');\n" },
  ]);
  assert.deepEqual(paths(result), ["src/index.ts"]);
  assert.ok(result.warnings.some((warning) => warning.includes(".env.local")));
  assert.ok(result.warnings.some((warning) => warning.includes("id_rsa")));
  assert.ok(result.warnings.some((warning) => warning.includes("node_modules")));
}

{
  const result = normalizeProjectFiles([
    { path: "public/logo.png", content: "\u0000PNG" },
    { path: "src/main.ts", content: "export {}\n" },
  ]);
  assert.deepEqual(paths(result), ["src/main.ts"]);
}

{
  const result = normalizeProjectFiles([
    { path: "src/app.ts", content: "first\n" },
    { path: "src/app.ts", content: "second\n" },
  ]);
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].content, "first\n");
  assert.ok(result.warnings.some((warning) => warning.includes("duplicate")));
}

{
  const result = parseProjectFilesJson(JSON.stringify([{ path: "README.md", content: "custom readme" }, { path: "src/a.ts", content: "ok" }]));
  assert.deepEqual(paths(result), ["README.md", "src/a.ts"]);
}

console.log("project-files tests passed");
