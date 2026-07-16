import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function DashboardLoading() {
  return (
    <Page>
      <div role="status" aria-busy="true" aria-label="Loading dashboard">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="mt-2 h-4 w-full max-w-lg" />
          </div>
          <Skeleton className="h-8 w-24" />
        </div>

        <div className="mt-8 grid gap-5 border-y border-ui py-6 lg:grid-cols-[minmax(0,1fr)_160px] lg:items-center">
          <div>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-3 h-6 w-full max-w-md" />
            <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-11 w-40" />
        </div>

        <div className="mt-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-2 h-4 w-full max-w-xl" />
          </div>
          <Skeleton className="h-8 w-full sm:max-w-72" />
        </div>
        <div className="mt-5 grid divide-y divide-ui border-y border-ui lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {[0, 1, 2].map((item) => (
            <div key={item} className="py-5 lg:px-6 lg:first:pl-0 lg:last:pr-0">
              <div className="flex justify-between gap-4">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-4/5" />
              <Skeleton className="mt-4 h-4 w-32" />
              <Skeleton className="mt-4 h-11 w-28" />
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div>
            <Skeleton className="h-6 w-32" />
            <Skeleton className="mt-2 h-4 w-72" />
            <div className="mt-4 border-y border-ui">
              {[0, 1].map((item) => <Skeleton key={item} className="my-5 h-20 w-full" />)}
            </div>
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    </Page>
  );
}
