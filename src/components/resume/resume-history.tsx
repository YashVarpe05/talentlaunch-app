"use client";

import { useEffect, useState } from "react";
import { Download, FileClock, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type HistoryItem = {
  id: string;
  title: string;
  category: string | null;
  originalName: string | null;
  beforeScore: number | null;
  afterScore: number | null;
  createdAt: string;
  originalUrl: string | null;
  optimizedUrl: string | null;
};

type BaseResumeVersion = {
  id: string;
  versionNumber: number;
  creationReason: string;
  createdAt: string;
  originalName: string | null;
  sourceFileId: string | null;
  documentHash: string;
};

const CATEGORY_LABEL: Record<string, string> = {
  dsa: "DSA / Core",
  web_dev: "Web Dev",
  ai_ml: "AI / ML",
};

function relativeDate(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function ResumeHistory() {
  const { authenticatedFetch, isLoaded, isSignedIn } = useAuthenticatedFetch();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [baseVersions, setBaseVersions] = useState<BaseResumeVersion[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    authenticatedFetch("/api/resume/history")
      .then(async (res) => ({ ok: res.ok, payload: await res.json() }))
      .then(({ ok, payload }) => {
        // withApiContract wraps handler output as { data: … }. Reading the root
        // returned undefined, so history silently rendered nothing.
        const data = payload?.data ?? payload;
        if (!ok) return setError(data?.error ?? payload?.error ?? "Couldn't load history.");
        setItems(Array.isArray(data.items) ? data.items : []);
        setBaseVersions(Array.isArray(data.baseResume?.versions) ? data.baseResume.versions : []);
      })
      .catch(() => setError("Network error - try again."));
  }, [authenticatedFetch, isLoaded, isSignedIn]);

  if (error) return null; // History is optional; do not block the page.
  if (!items) return null; // Avoid a flash of an empty state while loading.
  if (items.length === 0 && baseVersions.length === 0) return null;

  async function downloadSource(version: BaseResumeVersion) {
    if (!version.sourceFileId) return;
    setDownloading(version.id);
    try {
      const response = await authenticatedFetch(`/api/v1/resume-files/${version.sourceFileId}/download`, { method: "POST" });
      const payload = await response.json();
      const signedUrl = payload.data?.signedUrl;
      if (response.ok && typeof signedUrl === "string") window.location.assign(signedUrl);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="ui-section-enter mt-10">
      {baseVersions.length > 0 && (
        <>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-muted">
            <History className="h-4 w-4 text-subtle" aria-hidden="true" />
            Base Resume history
          </h2>
          <Card className="mt-3 divide-y divide-ui">
            {baseVersions.map((version) => (
              <div key={version.id} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-surface-elevated">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">Version {version.versionNumber}</p>
                  <p className="mt-0.5 truncate text-xs text-subtle">
                    {relativeDate(version.createdAt)}{version.originalName ? ` | ${version.originalName}` : ""}
                  </p>
                </div>
                <span className="text-xs text-subtle">{version.creationReason.replace(/_/g, " ")}</span>
                {version.sourceFileId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => downloadSource(version)}
                    disabled={downloading === version.id}
                    className="text-brand-light"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {downloading === version.id ? "Preparing" : "Download"}
                  </Button>
                )}
              </div>
            ))}
          </Card>
        </>
      )}
      {items.length > 0 && (
        <h2 className={`${baseVersions.length ? "mt-8" : ""} flex items-center gap-2 text-sm font-semibold text-muted`}>
          <FileClock className="h-4 w-4 text-subtle" aria-hidden="true" />
          Recent checks
        </h2>
      )}
      {items.length > 0 && <Card className="mt-3 divide-y divide-ui">
        {items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 transition-colors hover:bg-surface-elevated">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
              <p className="mt-0.5 text-xs text-subtle">
                {item.category && CATEGORY_LABEL[item.category] && `${CATEGORY_LABEL[item.category]} | `}
                {relativeDate(item.createdAt)}
                {item.originalName && ` | ${item.originalName}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs tabular-nums">
              <span className="rounded-full border border-ui px-2 py-1 text-muted">
                {item.beforeScore ?? "-"}%
              </span>
              {item.afterScore != null && (
                <>
                  <span className="text-subtle" aria-hidden="true">→</span>
                  <span className="rounded-full border border-success/25 bg-success/10 px-2 py-1 text-success-light">
                    {item.afterScore}%
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs">
              {item.originalUrl && (
                <a href={item.originalUrl} target="_blank" rel="noreferrer" className="text-subtle transition-colors hover:text-foreground">
                  Original
                </a>
              )}
              {item.optimizedUrl && (
                <a href={item.optimizedUrl} target="_blank" rel="noreferrer" className="text-brand-light hover:underline">
                  Optimized
                </a>
              )}
            </div>
          </div>
        ))}
      </Card>}
    </div>
  );
}
