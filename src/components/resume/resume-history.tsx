"use client";

import { useEffect, useState } from "react";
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
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!ok) return setError(data.error ?? "Couldn't load history.");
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
    <div className="mt-10">
      {baseVersions.length > 0 && (
        <>
          <h2 className="text-sm font-semibold text-foreground/70">Base Resume history</h2>
          <div className="mt-3 divide-y divide-white/5 rounded-lg border border-white/10 bg-white/[0.02]">
            {baseVersions.map((version) => (
              <div key={version.id} className="flex items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Version {version.versionNumber}</p>
                  <p className="mt-0.5 truncate text-xs text-foreground/45">
                    {relativeDate(version.createdAt)}{version.originalName ? ` | ${version.originalName}` : ""}
                  </p>
                </div>
                <span className="text-xs text-foreground/45">{version.creationReason.replace(/_/g, " ")}</span>
                {version.sourceFileId && (
                  <button
                    type="button"
                    onClick={() => downloadSource(version)}
                    disabled={downloading === version.id}
                    className="text-xs font-medium text-brand-light hover:underline disabled:opacity-50"
                  >
                    {downloading === version.id ? "Preparing" : "Download"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {items.length > 0 && <h2 className={`${baseVersions.length ? "mt-8" : ""} text-sm font-semibold text-foreground/70`}>Recent checks</h2>}
      {items.length > 0 && <div className="mt-3 divide-y divide-white/5 rounded-lg border border-white/10 bg-white/[0.02]">
        {items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.title}</p>
              <p className="mt-0.5 text-xs text-foreground/45">
                {item.category && CATEGORY_LABEL[item.category] && `${CATEGORY_LABEL[item.category]} | `}
                {relativeDate(item.createdAt)}
                {item.originalName && ` | ${item.originalName}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs tabular-nums">
              <span className="rounded-full border border-white/10 px-2 py-1 text-foreground/60">
                {item.beforeScore ?? "-"}%
              </span>
              {item.afterScore != null && (
                <>
                  <span className="text-foreground/30">-&gt;</span>
                  <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-1 text-emerald-300">
                    {item.afterScore}%
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs">
              {item.originalUrl && (
                <a href={item.originalUrl} target="_blank" rel="noreferrer" className="text-foreground/50 hover:text-foreground/80">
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
      </div>}
    </div>
  );
}
