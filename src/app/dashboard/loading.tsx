import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function DashboardLoading() {
  return (
    <Page className="pb-12">
      <div role="status" aria-busy="true" aria-label="Loading dashboard">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="mt-2 h-4 w-full max-w-lg" />
          </div>
          <Skeleton className="h-8 w-24" />
        </div>

        <div className="mt-8 grid gap-5 rounded-lg border border-brand/20 bg-surface-elevated px-5 py-5 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_160px] lg:items-center">
          <div>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-3 h-6 w-full max-w-md" />
            <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-11 w-40" />
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(240px,300px)] md:items-end">
          <div>
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-2 h-4 w-full max-w-xl" />
          </div>
          <Skeleton className="h-8 w-full" />
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="rounded-lg border border-ui bg-surface p-4 sm:p-5">
              <div className="flex justify-between gap-4">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-4/5" />
              <div className="mt-4 flex items-end justify-between gap-3 border-t border-ui pt-4">
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-11 w-28" />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div>
            <Skeleton className="h-6 w-32" />
            <Skeleton className="mt-2 h-4 w-72" />
            <div className="mt-4 overflow-hidden rounded-lg border border-ui">
              {[0, 1].map((item) => <Skeleton key={item} className="m-4 h-20 w-[calc(100%-2rem)]" />)}
            </div>
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    </Page>
  );
}
