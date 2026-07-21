import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function PortfolioLoading() {
  return (
    <Page className="space-y-8 pb-10">
      <div role="status" aria-label="Loading portfolio evidence" aria-busy="true">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-3 h-8 w-64 max-w-full" />
            <Skeleton className="mt-3 h-4 w-full max-w-3xl" />
            <Skeleton className="mt-2 h-4 w-2/3 max-w-xl" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>

        <div className="mt-8 grid border-y border-ui sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 border-b border-ui px-4 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
              <Skeleton className="h-7 w-7 shrink-0" />
              <Skeleton className="h-4 w-28" />
            </div>
          ))}
        </div>

        <Card className="mt-6 overflow-hidden">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="p-5 sm:p-6">
              <Skeleton className="h-6 w-60 max-w-full" />
              <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
              <Skeleton className="mt-8 h-10 w-full" />
              <Skeleton className="mt-4 h-11 w-52" />
            </div>
            <div className="border-t border-ui bg-surface-raised p-5 lg:border-l lg:border-t-0 sm:p-6">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="mt-5 h-12 w-full" />
              <Skeleton className="mt-4 h-12 w-full" />
              <Skeleton className="mt-4 h-12 w-full" />
            </div>
          </div>
        </Card>
      </div>
    </Page>
  );
}
