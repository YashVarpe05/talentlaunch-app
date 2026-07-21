"use client";

import Image from "next/image";
import { Moon, Sun } from "lucide-react";

export type ProfileReadmeTheme = "dark" | "light";

export function ProfileReadmePreview({
  svg,
  theme,
  username,
  onThemeChange,
}: {
  svg: string;
  theme: ProfileReadmeTheme;
  username?: string;
  onThemeChange: (theme: ProfileReadmeTheme) => void;
}) {
  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  return (
    <section aria-labelledby="github-profile-preview-title" data-testid="github-profile-readme-preview">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 id="github-profile-preview-title" className="text-sm font-semibold text-foreground">Banner preview</h3>
          <p className="mt-1 text-xs leading-5 text-subtle">Theme-aware artwork generated from public repository evidence.</p>
        </div>
        <div
          role="group"
          aria-label="Banner preview theme"
          className="grid grid-cols-2 rounded-lg border border-ui bg-control p-0.5"
        >
          {(["dark", "light"] as const).map((option) => {
            const selected = theme === option;
            const Icon = option === "dark" ? Moon : Sun;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                onClick={() => onThemeChange(option)}
                className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium capitalize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none sm:min-h-8 ${selected ? "bg-surface-raised text-foreground shadow-sm" : "text-muted hover:bg-surface-hover hover:text-foreground"}`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {option}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative mt-3 aspect-[1180/610] overflow-hidden rounded-lg border border-ui bg-surface-raised">
        <Image
          src={source}
          alt={`${username ? `@${username}` : "GitHub"} profile banner in ${theme} theme`}
          fill
          unoptimized
          sizes="(max-width: 1279px) 100vw, 58vw"
          className="object-contain"
          data-testid="github-profile-readme-banner"
        />
      </div>

      <p className="mt-2 text-xs text-subtle" aria-live="polite">
        Previewing {theme} theme. GitHub selects the matching banner automatically.
      </p>
    </section>
  );
}
