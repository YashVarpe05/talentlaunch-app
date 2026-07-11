import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function DashboardLoading() {
  return (
    <Page size="narrow" className="motion-reduce:animate-none" aria-busy="true" aria-label="Loading dashboard">
      {/* Header skeleton */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Skeleton className="h-7 w-56" />
          <Skeleton className="mt-2 h-4 w-72" />
        </div>
        <Skeleton className="h-8 w-28 rounded-full" />
      </div>

      {/* Card grid skeleton */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-3 w-12" />
            </div>
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-2/3" />
            <Skeleton className="mt-4 h-4 w-16" />
          </Card>
        ))}
      </div>

      {/* Checklist skeleton */}
      <div className="mt-8 space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="h-5 w-5" />
            <Skeleton className="h-4 w-48" />
          </Card>
        ))}
      </div>
    </Page>
  );
}
