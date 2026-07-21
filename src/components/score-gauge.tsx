"use client";

import { useEffect, useId, useRef, useState } from "react";

/** Animate a number 0 → value on mount (eased). Lands instantly for users
 *  with reduced motion, and never re-runs on later prop updates — those
 *  jump straight to the new value (live re-score must feel immediate). */
function useCountUp(value: number, ms = 700): number {
  const [display, setDisplay] = useState(0);
  const animated = useRef(false);

  useEffect(() => {
    // All setState calls happen inside rAF callbacks (async boundary) — the
    // react-hooks/set-state-in-effect rule rightly forbids sync updates here.
    const instant =
      animated.current ||
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    if (instant) {
      animated.current = true;
      raf = requestAnimationFrame(() => setDisplay(value));
      return () => cancelAnimationFrame(raf);
    }
    animated.current = true;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - start) / ms, 1);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      setDisplay(value * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);

  return display;
}

/** Gradient stops per score band — the arc reads as lit, not a flat stroke. */
const BANDS = {
  strong: { from: "#34d399", to: "#22d3ee", glow: "rgb(52 211 153 / 0.45)" },
  mid: { from: "#fbbf24", to: "#f59e0b", glow: "rgb(251 191 36 / 0.4)" },
  low: { from: "#fb7185", to: "#f43f5e", glow: "rgb(244 63 94 / 0.4)" },
} as const;

export function ScoreGauge({ value }: { value: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const animatedValue = useCountUp(value);
  const rounded = Math.round(value);
  const shown = Math.round(animatedValue);
  const band = value >= 85 ? BANDS.strong : value >= 70 ? BANDS.mid : BANDS.low;
  // Unique per instance so multiple gauges (before → after) don't collide.
  const gradientId = useId();

  return (
    <div
      className="relative h-40 w-40 flex-shrink-0"
      role="meter"
      aria-valuenow={rounded}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`Score: ${rounded} out of 100`}
    >
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={band.from} />
            <stop offset="100%" stopColor={band.to} />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth="10" />
        <circle
          className="score-gauge-progress"
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(animatedValue, 100) / 100)}
          style={{ filter: `drop-shadow(0 0 8px ${band.glow})` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
        <span className="text-4xl font-semibold tabular-nums text-foreground">{shown}</span>
        <span className="text-xs text-subtle">/ 100</span>
      </div>
    </div>
  );
}
