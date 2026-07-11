import { readFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseResumeFile } from "../src/lib/resume-parser";

type BenchmarkCase = {
  file: string;
  category: string;
  requiredText: string[];
  requiredSections: string[];
};

function normalized(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").replace(/\s+/g, " ").trim();
}

export function benchmarkScore(text: string, sections: string[], testCase: BenchmarkCase): number {
  const haystack = normalized(text);
  const foundText = testCase.requiredText.filter((value) => haystack.includes(normalized(value))).length;
  const sectionSet = new Set(sections.map(normalized));
  const foundSections = testCase.requiredSections.filter((value) => sectionSet.has(normalized(value))).length;
  const checks = testCase.requiredText.length + testCase.requiredSections.length;
  return checks ? (foundText + foundSections) / checks : 0;
}

function doclingSections(markdown: string): string[] {
  return markdown
    .split("\n")
    .filter((line) => /^#{1,6}\s+/.test(line))
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim());
}

async function main() {
  const manifestPath = path.resolve(process.argv[2] || "evals/parser/manifest.local.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as { cases?: BenchmarkCase[] };
  if (!Array.isArray(manifest.cases) || !manifest.cases.length) throw new Error("Parser benchmark manifest has no cases.");
  const root = path.dirname(manifestPath);
  const rows: Array<Record<string, string | number>> = [];

  for (const testCase of manifest.cases) {
    const file = path.resolve(root, testCase.file);
    if (!file.startsWith(`${root}${path.sep}`)) throw new Error(`Fixture escapes the benchmark directory: ${testCase.file}`);
    const extension = path.extname(file).toLowerCase();
    if (extension !== ".pdf" && extension !== ".docx") throw new Error(`Unsupported fixture: ${testCase.file}`);
    const bytes = new Uint8Array(await readFile(file));

    const nativeStarted = performance.now();
    const native = await parseResumeFile(bytes, extension === ".pdf" ? "pdf" : "docx", { originalName: path.basename(file) });
    const nativeMs = Math.round(performance.now() - nativeStarted);
    const nativeScore = benchmarkScore(native.documentText, native.sections.map((section) => section.type), testCase);

    const python = process.env.DOCLING_PYTHON || (process.platform === "win32" ? "python" : "python3");
    const docling = spawnSync(python, [path.resolve("scripts/docling-extract.py"), file], {
      encoding: "utf8",
      maxBuffer: 25 * 1024 * 1024,
      timeout: 10 * 60 * 1_000,
    });
    if (docling.status !== 0) throw new Error(`Docling failed for ${testCase.file}: ${docling.stderr.trim()}`);
    const doclingResult = JSON.parse(docling.stdout) as { text: string; durationMs: number };
    const doclingScore = benchmarkScore(doclingResult.text, doclingSections(doclingResult.text), testCase);

    rows.push({
      case: path.basename(testCase.file),
      category: testCase.category,
      nativeScore: Number(nativeScore.toFixed(3)),
      doclingScore: Number(doclingScore.toFixed(3)),
      nativeMs,
      doclingMs: doclingResult.durationMs,
    });
  }

  console.table(rows);
  const average = (key: "nativeScore" | "doclingScore") => rows.reduce((sum, row) => sum + Number(row[key]), 0) / rows.length;
  const improvement = average("doclingScore") - average("nativeScore");
  console.log(`Docling accuracy delta: ${(improvement * 100).toFixed(1)} percentage points.`);
  console.log(improvement >= 0.08 ? "Recommendation: evaluate a Docling worker pilot." : "Recommendation: keep the production parser.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
