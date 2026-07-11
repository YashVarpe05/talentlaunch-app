"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  MAX_PROJECT_IMPORT_BYTES,
  normalizeProjectFiles,
  type ProjectFileInput,
} from "@/lib/project-files";
import {
  createProjectAction,
  importProjectFromUrlAction,
} from "@/app/dashboard/admin/projects/actions";

type CategoryOption = {
  id: string;
  label: string;
};

type UploadMode = "github" | "zip" | "folder" | "json";

type Suggested = {
  title: string;
  description: string;
  skills: string[];
  tags: string[];
  category: string;
} | null;

const CREATE_STAGES = [
  "Initializing template",
  "Reading project files",
  "Parsing metadata",
  "Validating structure",
  "Generating project JSON",
  "Detecting technologies",
  "Normalizing tags and track",
  "Saving database records",
  "Running final validation",
];

export function ProjectUploadPanel({
  categories,
  defaultFilesJson,
}: {
  categories: CategoryOption[];
  defaultFilesJson: string;
}) {
  const [mode, setMode] = useState<UploadMode>("github");
  const [filesJson, setFilesJson] = useState(defaultFilesJson);
  const [summary, setSummary] = useState("1 source file ready");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [suggested, setSuggested] = useState<Suggested>(null);
  const [createStage, setCreateStage] = useState<number | null>(null);
  const [importing, startImport] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (createStage === null) return;
    if (createStage >= CREATE_STAGES.length - 1) return;
    const timer = window.setTimeout(() => {
      setCreateStage((current) => (current === null ? null : Math.min(current + 1, CREATE_STAGES.length - 1)));
    }, createStage < 3 ? 350 : 650);
    return () => window.clearTimeout(timer);
  }, [createStage]);

  function importFromUrl() {
    setError("");
    setSuggested(null);
    startImport(async () => {
      const result = await importProjectFromUrlAction(repoUrl);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setFilesJson(result.filesJson);
      setSummary(`${result.fileCount} source file${result.fileCount === 1 ? "" : "s"} imported from ${result.meta.owner}/${result.meta.repo}`);
      setWarnings(result.warnings);
      setSuggested(result.suggested);
      // Prefill the form fields from AI suggestions + repo metadata.
      const form = formRef.current;
      if (form) {
        const set = (name: string, value: string) => {
          const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
          if (el && value) el.value = value;
        };
        set("name", result.meta.repo);
        set("title", result.suggested?.title ?? result.meta.repo);
        set("description", result.suggested?.description ?? result.meta.description);
        set("skills", (result.suggested?.skills ?? []).join(", "));
        set("tags", (result.suggested?.tags ?? []).join(", "));
        set("category", result.suggested?.category ?? "web_dev");
      }
    });
  }

  async function readZip(file: File | null) {
    if (!file) return;
    if (file.size > MAX_PROJECT_IMPORT_BYTES) {
      setError("ZIP is larger than 20 MB.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const entries: ProjectFileInput[] = [];
      const importWarnings: string[] = [];
      let totalBytes = 0;

      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const bytes = await entry.async("uint8array");
        totalBytes += bytes.byteLength;
        if (totalBytes > MAX_PROJECT_IMPORT_BYTES) {
          throw new Error("ZIP expands beyond the 20 MB project import limit.");
        }
        try {
          const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          entries.push({ path: entry.name, content, sizeBytes: bytes.byteLength });
        } catch {
          importWarnings.push(`Skipped ${entry.name}: file is not UTF-8 text.`);
        }
      }
      applyNormalized(entries, importWarnings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the ZIP file.");
    } finally {
      setBusy(false);
    }
  }

  async function readFolder(fileList: FileList | null) {
    if (!fileList?.length) return;
    setBusy(true);
    setError("");
    try {
      const entries: ProjectFileInput[] = [];
      let totalBytes = 0;
      for (const file of Array.from(fileList)) {
        totalBytes += file.size;
        if (totalBytes > MAX_PROJECT_IMPORT_BYTES) {
          throw new Error("Selected folder is larger than the 20 MB project import limit.");
        }
        entries.push({
          path: file.webkitRelativePath || file.name,
          content: await file.text(),
          sizeBytes: file.size,
        });
      }
      applyNormalized(entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the selected folder.");
    } finally {
      setBusy(false);
    }
  }

  function applyNormalized(entries: ProjectFileInput[], importWarnings: string[] = []) {
    try {
      const normalized = normalizeProjectFiles(entries);
      setFilesJson(JSON.stringify(normalized.files, null, 2));
      setSummary(`${normalized.files.length} source file${normalized.files.length === 1 ? "" : "s"} ready`);
      setWarnings([...importWarnings, ...normalized.warnings].slice(0, 12));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Project files are not valid.");
      setWarnings(importWarnings);
    }
  }

  const folderInputProps: React.InputHTMLAttributes<HTMLInputElement> & {
    webkitdirectory?: string;
    directory?: string;
  } = {
    type: "file",
    multiple: true,
    webkitdirectory: "",
    directory: "",
    onChange: (event) => void readFolder(event.currentTarget.files),
    className: "field",
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Upload project template</h2>
          <p className="mt-1 text-xs text-foreground/45">
            Import from a GitHub repo URL, a ZIP, a folder, or paste JSON. Secrets, binaries, and build folders are filtered out.
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-foreground/55">
          {summary}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {(["github", "zip", "folder", "json"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setMode(item)}
            className={`rounded-full border px-3 py-1.5 text-xs ${
              mode === item
                ? "border-brand bg-brand/15 text-brand-light"
                : "border-white/10 text-foreground/55 hover:bg-white/5"
            }`}
          >
            {item === "github" ? "GitHub URL" : item === "json" ? "JSON" : item.charAt(0).toUpperCase() + item.slice(1)}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {mode === "github" && (
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={repoUrl}
              onChange={(event) => setRepoUrl(event.currentTarget.value)}
              placeholder="https://github.com/owner/repo"
              className="field flex-1"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  importFromUrl();
                }
              }}
            />
            <button
              type="button"
              onClick={importFromUrl}
              disabled={importing || !repoUrl.trim()}
              className="rounded-full bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importing ? "Importing…" : "Import repo"}
            </button>
          </div>
        )}
        {mode === "zip" && (
          <input
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            onChange={(event) => void readZip(event.currentTarget.files?.[0] ?? null)}
            className="field"
          />
        )}
        {mode === "folder" && <input {...folderInputProps} />}
        {mode === "json" && (
          <p className="rounded-lg border border-white/10 bg-black/15 px-3 py-2 text-xs text-foreground/45">
            Paste or edit the files JSON below. Each item needs <code>path</code> and <code>content</code>.
          </p>
        )}
      </div>

      {suggested && (
        <p className="mt-3 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2 text-xs text-emerald-200/80">
          ✨ AI pre-filled the title, description, skills, tags and track from the repo — review and edit below before creating.
        </p>
      )}
      {busy && <p className="mt-3 text-xs text-brand-light">Reading project files...</p>}
      {error && (
        <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}
      {warnings.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-200/80">
          <p className="font-medium text-amber-200">Import notes</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <form
        ref={formRef}
        action={createProjectAction}
        onSubmit={() => setCreateStage(0)}
        className="mt-5 space-y-4"
      >
        <input type="hidden" name="filesJson" value={filesJson} readOnly />
        <Field label="Repo name">
          <input name="name" required placeholder="ai-interview-prep" className="field" />
        </Field>
        <Field label="Project title">
          <input name="title" required placeholder="AI Interview Prep Dashboard" className="field" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Track">
            <select name="category" defaultValue="web_dev" className="field">
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Visibility">
            <select name="visibility" defaultValue="public" className="field">
              <option value="public">Public library</option>
              <option value="assigned">Assigned only</option>
            </select>
          </Field>
        </div>
        <input type="hidden" name="requiresUnlock" value="off" />
        <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-xs text-foreground/60">
          <input name="requiresUnlock" type="checkbox" defaultChecked className="h-4 w-4 accent-brand" />
          Require project unlock before GitHub push
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Price override (paise)">
            <input name="priceAmount" inputMode="numeric" placeholder="blank = global price" className="field" />
          </Field>
          <Field label="Currency override">
            <input name="priceCurrency" placeholder="INR" className="field" />
          </Field>
        </div>
        <Field label="Skills">
          <input name="skills" required placeholder="React, Node.js, REST APIs" className="field" />
        </Field>
        <Field label="Tags">
          <input name="tags" placeholder="frontend, analytics, beginner" className="field" />
        </Field>
        <Field label="Description">
          <textarea
            name="description"
            required
            rows={3}
            placeholder="A recruiter-ready project that demonstrates..."
            className="field resize-none"
          />
        </Field>
        <Field label="Project files JSON">
          <textarea
            value={filesJson}
            onChange={(event) => {
              setFilesJson(event.currentTarget.value);
              setSummary("Manual JSON edited");
            }}
            rows={8}
            className="field font-mono text-xs"
          />
        </Field>
        {createStage !== null && (
          <div className="rounded-xl border border-brand/20 bg-brand/[0.06] p-3">
            <p className="text-xs font-medium text-brand-light">Creating template</p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {CREATE_STAGES.map((stage, index) => (
                <div
                  key={stage}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    index <= createStage
                      ? "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-200"
                      : "border-white/10 bg-black/15 text-foreground/35"
                  }`}
                >
                  {index < createStage ? "✓" : index === createStage ? "•" : "○"} {stage}
                </div>
              ))}
            </div>
          </div>
        )}
        <button
          disabled={busy || createStage !== null}
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {createStage !== null ? "Creating template..." : "Create template"}
        </button>
      </form>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-foreground/55">{label}</span>
      {children}
    </label>
  );
}
