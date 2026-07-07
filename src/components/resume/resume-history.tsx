"use client";

import { useEffect, useState } from "react";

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
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/resume/history")
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => (ok ? setItems(data.items) : setError(data.error ?? "Couldn't load history.")))
      .catch(() => setError("Network error — try again."));
  }, []);

  if (error) return null; // history is a bonus panel — fail silently, not blocking the page
  if (!items) return null; // loading — avoid a flash of an empty state
  if (items.length === 0) return null;

  return (
    <div className="mt-10">
      <h2 className="text-sm font-semibold text-foreground/70">Recent checks</h2>
      <div className="mt-3 divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/[0.02]">
        {items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.title}</p>
              <p className="mt-0.5 text-xs text-foreground/45">
                {item.category && CATEGORY_LABEL[item.category] && `${CATEGORY_LABEL[item.category]} · `}
                {relativeDate(item.createdAt)}
                {item.originalName && ` · ${item.originalName}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs tabular-nums">
              <span className="rounded-full border border-white/10 px-2 py-1 text-foreground/60">
                {item.beforeScore ?? "—"}%
              </span>
              {item.afterScore != null && (
                <>
                  <span className="text-foreground/30">→</span>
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
      </div>
    </div>
  );
}
