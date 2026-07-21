"use client";

import { useState } from "react";
import { Check, Copy, Download, ExternalLink, FileText, GitBranch, PackageCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, ProcessingState } from "@/components/ui/feedback";
import { Label, Textarea } from "@/components/ui/form";
import {
  GITHUB_PROFILE_README_PATHS,
  isGithubProfileReadmePackage,
  type GithubProfileReadmePackage,
} from "@/lib/github-profile-readme";
import type { AuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { ProfileReadmePreview, type ProfileReadmeTheme } from "./profile-readme-preview";

type Phase = "idle" | "generating" | "ready" | "pushing" | "done";

/** Generate + push the special USERNAME/USERNAME profile README from the
 *  user's real repos. Self-contained so the parent github-flow only mounts it. */
export function ProfileReadmeCard({ username, apiFetch }: { username?: string; apiFetch: AuthenticatedFetch }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [markdown, setMarkdown] = useState("");
  const [profilePackage, setProfilePackage] = useState<GithubProfileReadmePackage | null>(null);
  const [previewTheme, setPreviewTheme] = useState<ProfileReadmeTheme>("dark");
  const [repoUrl, setRepoUrl] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  async function generate() {
    setPhase("generating");
    setError("");
    setProfilePackage(null);
    setDownloaded(false);
    try {
      const res = await apiFetch("/api/github/profile-readme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      });
      const data = await res.json() as { error?: string; markdown?: unknown; profilePackage?: unknown };
      if (!res.ok) {
        setError(data.error ?? "Couldn't generate the README.");
        setPhase("idle");
        return;
      }
      if (typeof data.markdown !== "string" || !isGithubProfileReadmePackage(data.profilePackage)) {
        setError("The generated README package was incomplete. Please regenerate it.");
        setPhase("idle");
        return;
      }
      setMarkdown(data.markdown);
      setProfilePackage(data.profilePackage);
      setPreviewTheme("dark");
      setPhase("ready");
    } catch {
      setError("Network error — please try again.");
      setPhase("idle");
    }
  }

  async function push() {
    setPhase("pushing");
    setError("");
    try {
      const res = await apiFetch("/api/github/profile-readme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "push", markdown }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Push failed.");
        setPhase("ready");
        return;
      }
      setRepoUrl(data.repoUrl);
      setPhase("done");
    } catch {
      setError("Network error — please try again.");
      setPhase("ready");
    }
  }

  async function downloadPackage() {
    if (!profilePackage) return;
    setDownloading(true);
    setDownloaded(false);
    setError("");
    try {
      const JSZip = (await import("jszip")).default;
      const archive = new JSZip();
      for (const file of profilePackage.files) {
        archive.file(
          file.path,
          file.path === GITHUB_PROFILE_README_PATHS.readme ? markdown : file.content,
          { date: new Date("2000-01-01T00:00:00.000Z") },
        );
      }
      const blob = await archive.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
        mimeType: "application/zip",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `talentlaunch-${username ?? "github"}-profile-readme.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch {
      setError("The README package could not be downloaded. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  const previewPath = previewTheme === "dark"
    ? GITHUB_PROFILE_README_PATHS.darkBanner
    : GITHUB_PROFILE_README_PATHS.lightBanner;
  const previewSvg = profilePackage?.files.find((file) => file.path === previewPath)?.content ?? "";

  return (
    <Card as="section" className="p-5 sm:p-6" data-testid="github-profile-readme">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
            <FileText className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Profile README</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">
              Review a profile introduction generated from your public repositories before anything is pushed to GitHub.
            </p>
            <p className="mt-1 max-w-full truncate font-mono text-[11px] text-subtle" title={`${username ?? "username"}/${username ?? "username"}/README.md`}>
              {username ?? "username"}/{username ?? "username"}/README.md
            </p>
          </div>
        </div>
        {phase === "idle" && (
          <Button variant="primary" size="md" onClick={() => void generate()} className="w-full sm:w-auto">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            Generate README
          </Button>
        )}
      </div>

      {phase === "generating" && (
        <ProcessingState
          className="mt-5"
          title="Reading your public repositories"
          description="Preparing a draft from repository names, descriptions, and visible language evidence."
          detail="You will review the complete Markdown before it can be pushed."
          ariaLabel="Generating GitHub profile README"
        />
      )}

      {error && (
        <Alert tone="danger" title="Profile README action stopped" className="mt-5">
          {error} Your current GitHub profile remains unchanged.
        </Alert>
      )}

      {(phase === "ready" || phase === "pushing") && (
        <div className="mt-5 border-t border-ui pt-5">
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(360px,0.88fr)] xl:items-start">
            <div className="min-w-0">
              {previewSvg && (
                <ProfileReadmePreview
                  svg={previewSvg}
                  theme={previewTheme}
                  username={username}
                  onThemeChange={setPreviewTheme}
                />
              )}
              <div className="mt-3 flex items-start gap-2 border-t border-ui pt-3 text-xs">
                <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
                <div>
                  <p className="font-medium text-foreground">Three-file package ready</p>
                  <p className="mt-0.5 leading-5 text-subtle">README.md and both theme banners will stay together.</p>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <Label htmlFor="github-profile-readme-editor">Review generated Markdown</Label>
              <p id="github-profile-readme-help" className="mb-3 text-xs leading-5 text-subtle">
                Edit any claim that does not accurately represent your work. TalentLaunch will push and download exactly what appears here.
              </p>
              <Textarea
                id="github-profile-readme-editor"
                aria-describedby="github-profile-readme-help"
                value={markdown}
                onChange={(event) => {
                  setMarkdown(event.target.value);
                  setDownloaded(false);
                }}
                readOnly={phase === "pushing"}
                aria-busy={phase === "pushing" || undefined}
                rows={14}
                spellCheck={false}
                className="min-h-[320px] resize-y p-4 font-mono text-[13px] leading-6"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              variant="primary"
              size="lg"
              onClick={() => void push()}
              pending={phase === "pushing"}
              pendingLabel="Pushing README"
              className="w-full sm:w-auto"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Push to GitHub profile
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => void downloadPackage()}
              pending={downloading}
              pendingLabel="Building ZIP"
              disabled={phase === "pushing" || !profilePackage}
              className="w-full sm:w-auto"
            >
              {downloaded ? <Check className="h-4 w-4 text-success-light" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
              {downloaded ? "ZIP downloaded" : "Download ZIP"}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              disabled={phase === "pushing"}
              className="w-full sm:w-auto"
              onClick={async () => {
                await navigator.clipboard.writeText(markdown);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check className="h-4 w-4 text-success-light" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy Markdown"}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => void generate()} disabled={phase === "pushing"} className="w-full sm:w-auto">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Regenerate
            </Button>
          </div>
          <p className="sr-only" aria-live="polite">{downloaded ? "GitHub profile README ZIP downloaded." : ""}</p>
        </div>
      )}

      {phase === "done" && (
        <Alert tone="success" title="Profile README is live" className="mt-5">
          <p>Your reviewed Markdown was pushed to your GitHub profile.</p>
          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex max-w-full items-center gap-1.5 break-all font-medium text-brand-light hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55"
          >
            {repoUrl}
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </Alert>
      )}
    </Card>
  );
}
