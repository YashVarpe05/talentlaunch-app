export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-4xl animate-pulse">
      {/* Header skeleton */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="h-7 w-56 rounded-lg bg-white/[0.06]" />
          <div className="mt-2 h-4 w-72 rounded-md bg-white/[0.04]" />
        </div>
        <div className="h-8 w-28 rounded-full bg-white/[0.06]" />
      </div>

      {/* Card grid skeleton */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-white/10 bg-white/[0.02] p-5"
          >
            <div className="flex items-center justify-between">
              <div className="h-5 w-20 rounded-md bg-white/[0.06]" />
              <div className="h-3 w-12 rounded bg-white/[0.04]" />
            </div>
            <div className="mt-3 h-4 w-full rounded-md bg-white/[0.04]" />
            <div className="mt-2 h-4 w-2/3 rounded-md bg-white/[0.04]" />
            <div className="mt-4 h-4 w-16 rounded-md bg-white/[0.06]" />
          </div>
        ))}
      </div>

      {/* Checklist skeleton */}
      <div className="mt-8 space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3"
          >
            <div className="h-5 w-5 rounded bg-white/[0.06]" />
            <div className="h-4 w-48 rounded-md bg-white/[0.04]" />
          </div>
        ))}
      </div>
    </div>
  );
}
