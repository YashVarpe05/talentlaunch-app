"use client";

import { useState } from "react";
import type { PaymentTrendPoint, PlanRevenue, SubscriptionCount } from "@/lib/admin-payments";
import type { DailyTrend } from "@/lib/admin-users";

type ChartTab = "day" | "week" | "month" | "year" | "paying";

export function AdminCharts({
  revenueByDay,
  revenueByWeek,
  revenueByMonth,
  revenueByYear,
  newPayingUsersByDay,
  signupTrend,
  pushTrend,
  revenueByPlan,
  subscriptionCounts,
  showOperationalTrends = true,
}: {
  revenueByDay: PaymentTrendPoint[];
  revenueByWeek: PaymentTrendPoint[];
  revenueByMonth: PaymentTrendPoint[];
  revenueByYear: PaymentTrendPoint[];
  newPayingUsersByDay: PaymentTrendPoint[];
  signupTrend: DailyTrend[];
  pushTrend: DailyTrend[];
  revenueByPlan: PlanRevenue[];
  subscriptionCounts: SubscriptionCount[];
  showOperationalTrends?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<ChartTab>("day");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeData =
    activeTab === "week"
      ? revenueByWeek
      : activeTab === "month"
        ? revenueByMonth
        : activeTab === "year"
          ? revenueByYear
          : activeTab === "paying"
            ? newPayingUsersByDay
            : revenueByDay;

  const valueForPoint = (point: PaymentTrendPoint) =>
    activeTab === "paying" ? point.count : point.amount / 100;

  const formattedValue = (value: number) =>
    activeTab === "paying"
      ? `${Math.round(value)} users`
      : `Rs ${Math.round(value).toLocaleString("en-IN")}`;

  const maxVal = Math.max(...activeData.map(valueForPoint), 1);
  const width = 600;
  const height = 220;
  const paddingX = 40;
  const paddingY = 25;
  const chartW = width - paddingX * 2;
  const chartH = height - paddingY * 2;

  const points = activeData.map((point, index) => {
    const value = valueForPoint(point);
    const denominator = Math.max(activeData.length - 1, 1);
    const x = paddingX + (index / denominator) * chartW;
    const y = paddingY + chartH - (value / maxVal) * chartH;
    return { x, y, date: point.date, rawVal: value };
  });

  const linePath =
    points.length > 0
      ? `M ${points[0].x} ${points[0].y} ${points.slice(1).map((point) => `L ${point.x} ${point.y}`).join(" ")}`
      : "";
  const areaPath = linePath
    ? `${linePath} L ${points[points.length - 1].x} ${paddingY + chartH} L ${points[0].x} ${paddingY + chartH} Z`
    : "";
  const maxPlanRevenue = Math.max(...revenueByPlan.map((item) => item.amount), 1);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground/80">Revenue Analytics</h3>
            <p className="mt-0.5 text-xs text-foreground/45">
              Successful payments only; refunded, failed, and pending rows are excluded from revenue.
            </p>
          </div>
          <div className="flex flex-wrap rounded-lg border border-white/10 bg-black/30 p-1">
            {[
              ["day", "Day"],
              ["week", "Week"],
              ["month", "Month"],
              ["year", "Year"],
              ["paying", "Paying users"],
            ].map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => {
                  setActiveTab(tab as ChartTab);
                  setHoveredIdx(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                  activeTab === tab ? "bg-brand text-white shadow" : "text-foreground/50 hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-6">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
            <defs>
              <linearGradient id="adminPaymentAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-brand)" stopOpacity="0.25" />
                <stop offset="100%" stopColor="var(--color-brand)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = paddingY + chartH - ratio * chartH;
              const value = ratio * maxVal;
              return (
                <g key={ratio} className="opacity-40">
                  <line
                    x1={paddingX}
                    y1={y}
                    x2={width - paddingX}
                    y2={y}
                    stroke="rgba(255, 255, 255, 0.08)"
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
                    {activeTab === "paying" ? Math.round(value) : `Rs ${Math.round(value)}`}
                  </text>
                </g>
              );
            })}

            {points.length >= 2 && (
              <g className="opacity-45" fontSize="9" fontFamily="monospace" fill="currentColor">
                <text x={points[0].x} y={height - 5} textAnchor="start">
                  {points[0].date}
                </text>
                <text x={points[Math.floor(points.length / 2)].x} y={height - 5} textAnchor="middle">
                  {points[Math.floor(points.length / 2)].date}
                </text>
                <text x={points[points.length - 1].x} y={height - 5} textAnchor="end">
                  {points[points.length - 1].date}
                </text>
              </g>
            )}

            {areaPath && <path d={areaPath} fill="url(#adminPaymentAreaGrad)" />}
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

            {points.map((point, index) => {
              const colWidth = chartW / Math.max(points.length - 1, 1);
              return (
                <rect
                  key={point.date}
                  x={point.x - colWidth / 2}
                  y={paddingY}
                  width={colWidth}
                  height={chartH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(index)}
                  onMouseMove={() => setHoveredIdx(index)}
                />
              );
            })}

            {hoveredIdx !== null && points[hoveredIdx] && (
              <g>
                <line
                  x1={points[hoveredIdx].x}
                  y1={paddingY}
                  x2={points[hoveredIdx].x}
                  y2={paddingY + chartH}
                  stroke="var(--color-brand-light)"
                  strokeOpacity="0.4"
                />
                <circle
                  cx={points[hoveredIdx].x}
                  cy={points[hoveredIdx].y}
                  r="5"
                  fill="var(--color-brand)"
                  stroke="rgba(255,255,255,0.8)"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>

          {hoveredIdx !== null && points[hoveredIdx] && (
            <div
              className="pointer-events-none absolute z-20 rounded-xl border border-white/15 bg-black/85 p-3 text-xs shadow-2xl backdrop-blur-md"
              style={{
                left: `${Math.min(Math.max(((points[hoveredIdx].x - paddingX) / chartW) * 100 - 10, 5), 80)}%`,
                top: `${Math.max(((points[hoveredIdx].y - paddingY) / chartH) * 100 - 30, 0)}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <p className="font-mono text-[10px] text-foreground/45">{points[hoveredIdx].date}</p>
              <p className="mt-1 font-semibold text-white">{formattedValue(points[hoveredIdx].rawVal)}</p>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <h3 className="text-sm font-semibold text-foreground/80">Revenue by Plan</h3>
          <div className="mt-4 space-y-3">
            {revenueByPlan.map((plan) => (
              <div key={plan.planId}>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-foreground/65">{plan.label}</span>
                  <span className="font-mono text-foreground/50">
                    Rs {Math.round(plan.amount / 100).toLocaleString("en-IN")} · {plan.count}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{ width: `${Math.max(4, (plan.amount / maxPlanRevenue) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {revenueByPlan.length === 0 && <p className="text-xs text-foreground/40">No successful payments yet.</p>}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <h3 className="text-sm font-semibold text-foreground/80">Subscription Counts</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {subscriptionCounts.map((plan) => (
              <div key={plan.planId} className="rounded-xl border border-white/10 bg-black/15 p-3">
                <p className="truncate text-xs text-foreground/45">{plan.label}</p>
                <p className="mt-1 text-2xl font-semibold text-white">{plan.count}</p>
              </div>
            ))}
            {subscriptionCounts.length === 0 && <p className="text-xs text-foreground/40">No users found.</p>}
          </div>
        </div>
      </div>

      {showOperationalTrends && (
        <div className="grid gap-3 sm:grid-cols-2">
          <SmallTrend title="New signups" rows={signupTrend} suffix="users" />
          <SmallTrend title="Projects pushed" rows={pushTrend} suffix="pushes" />
        </div>
      )}
    </div>
  );
}

function SmallTrend({ title, rows, suffix }: { title: string; rows: DailyTrend[]; suffix: string }) {
  const total = rows.reduce((sum, row) => sum + Number(row.count ?? 0), 0);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <p className="text-xs font-medium text-foreground/50">{title}</p>
      <p className="mt-1 text-xl font-semibold text-white">
        {total.toLocaleString("en-IN")} <span className="text-xs font-normal text-foreground/40">{suffix}</span>
      </p>
    </div>
  );
}
