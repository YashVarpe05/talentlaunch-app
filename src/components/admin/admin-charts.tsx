"use client";

import { useState } from "react";
import type { DailyTrend } from "@/lib/admin-users";

type ChartTab = "revenue" | "signups" | "pushes";

export function AdminCharts({
  revenueTrend,
  signupTrend,
  pushTrend,
}: {
  revenueTrend: DailyTrend[];
  signupTrend: DailyTrend[];
  pushTrend: DailyTrend[];
}) {
  const [activeTab, setActiveTab] = useState<ChartTab>("revenue");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeData =
    activeTab === "revenue"
      ? revenueTrend
      : activeTab === "signups"
        ? signupTrend
        : pushTrend;

  // Map values depending on whether it's paise (revenue) or direct count
  const getDisplayVal = (d: DailyTrend) => {
    if (activeTab === "revenue") {
      return (d.amount ?? 0) / 100; // in INR
    }
    return d.count ?? 0;
  };

  const getFormattedVal = (val: number) => {
    if (activeTab === "revenue") {
      return `₹${Math.round(val).toLocaleString("en-IN")}`;
    }
    return `${val} ${activeTab === "signups" ? "users" : "pushes"}`;
  };

  // Find max value for scale
  const maxVal = Math.max(...activeData.map(getDisplayVal), 1);

  // SVG dimensions
  const width = 600;
  const height = 220;
  const paddingX = 40;
  const paddingY = 25;

  const chartW = width - paddingX * 2;
  const chartH = height - paddingY * 2;

  // Build coordinate points
  const points = activeData.map((d, i) => {
    const val = getDisplayVal(d);
    const x = paddingX + (i / (activeData.length - 1)) * chartW;
    const y = paddingY + chartH - (val / maxVal) * chartH;
    return { x, y, date: d.date, rawVal: val };
  });

  // Construct SVG Path string
  let linePath = "";
  let areaPath = "";

  if (points.length > 0) {
    linePath = `M ${points[0].x} ${points[0].y} ` +
      points.slice(1).map((p) => `L ${p.x} ${p.y}`).join(" ");

    areaPath =
      `${linePath} ` +
      `L ${points[points.length - 1].x} ${paddingY + chartH} ` +
      `L ${points[0].x} ${paddingY + chartH} Z`;
  }

  // Horizontal guide lines
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground/80">Telemetry Trends</h3>
          <p className="mt-0.5 text-xs text-foreground/45">Daily telemetry monitoring from the last 14 days.</p>
        </div>
        <div className="flex rounded-lg border border-white/10 bg-black/30 p-1">
          {(["revenue", "signups", "pushes"] as ChartTab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setActiveTab(tab);
                setHoveredIdx(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium uppercase tracking-wider transition-all ${
                activeTab === tab
                  ? "bg-brand text-white shadow"
                  : "text-foreground/50 hover:text-foreground"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-6">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
          <defs>
            {/* Area gradient fill */}
            <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-brand)" stopOpacity="0.25" />
              <stop offset="100%" stopColor="var(--color-brand)" stopOpacity="0.0" />
            </linearGradient>
            {/* Glow effect on hover indicator */}
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Grid lines */}
          {gridLines.map((ratio) => {
            const y = paddingY + chartH - ratio * chartH;
            const val = ratio * maxVal;
            return (
              <g key={ratio} className="opacity-40">
                <line
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  stroke="rgba(255, 255, 255, 0.08)"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x={paddingX - 10}
                  y={y + 4}
                  fill="rgba(231, 233, 238, 0.4)"
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="end"
                >
                  {activeTab === "revenue"
                    ? `₹${Math.round(val)}`
                    : Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* X axis labels (first, middle, last dates to keep clean) */}
          {points.length >= 2 && (
            <g className="opacity-45" fontSize="9" fontFamily="monospace" fill="currentColor">
              <text x={points[0].x} y={height - 5} textAnchor="start">
                {points[0].date.slice(5)}
              </text>
              <text x={points[Math.floor(points.length / 2)].x} y={height - 5} textAnchor="middle">
                {points[Math.floor(points.length / 2)].date.slice(5)}
              </text>
              <text x={points[points.length - 1].x} y={height - 5} textAnchor="end">
                {points[points.length - 1].date.slice(5)}
              </text>
            </g>
          )}

          {/* Gradient area underneath */}
          {areaPath && (
            <path d={areaPath} fill="url(#areaGrad)" />
          )}

          {/* Trend line */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--color-brand)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover interactive columns */}
          {points.map((p, i) => {
            const colWidth = chartW / (points.length - 1);
            return (
              <rect
                key={i}
                x={p.x - colWidth / 2}
                y={paddingY}
                width={colWidth}
                height={chartH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseMove={() => setHoveredIdx(i)}
              />
            );
          })}

          {/* Hover guidelines and tooltips */}
          {hoveredIdx !== null && points[hoveredIdx] && (
            <g>
              {/* Vertical line indicator */}
              <line
                x1={points[hoveredIdx].x}
                y1={paddingY}
                x2={points[hoveredIdx].x}
                y2={paddingY + chartH}
                stroke="var(--color-brand-light)"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              {/* Data point circle glow */}
              <circle
                cx={points[hoveredIdx].x}
                cy={points[hoveredIdx].y}
                r="6"
                fill="var(--color-brand)"
                stroke="rgba(255,255,255,0.8)"
                strokeWidth="2"
                filter="url(#glow)"
              />
            </g>
          )}
        </svg>

        {/* Live popup tooltip overlay */}
        {hoveredIdx !== null && points[hoveredIdx] && (
          <div
            className="pointer-events-none absolute z-20 rounded-xl border border-white/15 bg-black/85 p-3 text-xs shadow-2xl backdrop-blur-md"
            style={{
              left: `${Math.min(
                Math.max(
                  ((points[hoveredIdx].x - paddingX) / chartW) * 100 - 10,
                  5
                ),
                80
              )}%`,
              top: `${Math.max(
                ((points[hoveredIdx].y - paddingY) / chartH) * 100 - 30,
                0
              )}%`,
              transform: "translate(-50%, -50%)",
            }}
          >
            <p className="font-mono text-[10px] text-foreground/45">{points[hoveredIdx].date}</p>
            <p className="mt-1 font-semibold text-white">{getFormattedVal(points[hoveredIdx].rawVal)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
