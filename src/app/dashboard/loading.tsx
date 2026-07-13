import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function DashboardLoading() {
  return (
    <Page className="motion-reduce:animate-none" aria-busy="true" aria-label="Loading career overview">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Skeleton className="h-7 w-56" />
          <Skeleton className="mt-2 h-4 w-full max-w-xl sm:w-[520px]" />
        </div>
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>

      <div className="mt-8 grid gap-5 border-y border-ui py-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div>
          <Skeleton className="h-7 w-40" />
          <Skeleton className="mt-3 h-6 w-full max-w-md" />
          <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
        </div>
        <Skeleton className="h-11 w-36" />
      </div>

      <div className="mt-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-2 h-6 w-44" />
          <Skeleton className="mt-2 h-4 w-full max-w-lg sm:w-[480px]" />
        </div>
        <Skeleton className="h-10 w-full max-w-64" />
      </div>

      <div className="mt-5 grid divide-y divide-ui border-y border-ui lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {[0, 1, 2].map((item) => (
          <div key={item} className="py-5 lg:px-6 lg:first:pl-0 lg:last:pr-0">
            <div className="flex justify-between gap-4"><Skeleton className="h-5 w-24" /><Skeleton className="h-4 w-24" /></div>
            <Skeleton className="mt-4 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-3/4" />
            <Skeleton className="mt-4 h-4 w-28" />
            <Skeleton className="mt-4 h-5 w-24" />
          </div>
        ))}
      </div>

      <div className="mt-10 grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <Skeleton className="h-6 w-28" />
          <Skeleton className="mt-2 h-4 w-72" />
          <div className="mt-4 divide-y divide-ui border-y border-ui">
            {[0, 1].map((item) => <Skeleton key={item} className="my-5 h-16 w-full" />)}
          </div>
        </div>
        <Card className="h-72 p-6"><Skeleton className="h-full w-full" /></Card>
      </div>
    </Page>
  );
}
