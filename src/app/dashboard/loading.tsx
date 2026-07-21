import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function DashboardLoading() {
  return (
    <Page className="pb-16">
      <div role="status" aria-busy="true" aria-label="Loading dashboard">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="mt-2 h-4 w-full max-w-lg" />
          </div>
          <Skeleton className="h-8 w-24" />
        </div>

        <div className="mt-8 overflow-hidden rounded-lg border border-ui bg-surface/35 shadow-card xl:grid xl:grid-cols-[minmax(340px,0.82fr)_minmax(0,1.18fr)]">
          <div className="bg-surface/55 p-5 sm:p-6 lg:p-7">
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-20" />
            </div>
            <div className="mt-5 flex items-center gap-5">
              <Skeleton className="h-24 w-24 rounded-full" />
              <div className="min-w-0 flex-1">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="mt-2 h-4 w-48" />
              </div>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-5">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          </div>
          <div className="border-t border-ui bg-surface-elevated/65 p-5 sm:p-6 lg:p-7 xl:border-l xl:border-t-0">
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-7 w-20" />
            </div>
            <Skeleton className="mt-5 h-6 w-full max-w-md" />
            <Skeleton className="mt-2 h-4 w-full max-w-xl" />
            <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <Skeleton className="h-9 w-64" />
              <Skeleton className="h-11 w-40" />
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-2 h-4 w-full max-w-xl" />
          </div>
          <Skeleton className="h-8 w-56" />
        </div>
        <div className="mt-5 overflow-hidden rounded-lg border border-ui bg-surface/25">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui bg-surface-raised/45 px-4 py-3 sm:px-5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-8 w-full sm:w-72" />
          </div>
          <div className="grid gap-px bg-ui md:grid-cols-2 xl:grid-cols-4" data-testid="dashboard-loading-evidence-ledger">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="min-h-32 bg-surface/85 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <Skeleton className="h-9 w-9" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="mt-2 h-3 w-28" />
                  </div>
                  <Skeleton className="h-4 w-4" />
                </div>
                <div className="mt-5 flex items-end justify-between gap-3">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-7 w-20" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-2 h-4 w-72" />
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="flex gap-3 md:block">
                <Skeleton className="h-8 w-8 rounded-full" />
                <Skeleton className="h-10 flex-1 md:mt-3 md:w-44" />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <Skeleton className="h-6 w-32" />
            <Skeleton className="mt-2 h-4 w-72" />
            <div className="mt-4 border-y border-ui">
              {[0, 1].map((item) => <Skeleton key={item} className="my-4 h-20 w-full" />)}
            </div>
          </div>
          <div className="border-y border-ui bg-surface/25 px-5 py-5">
            <Skeleton className="h-9 w-44" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-4/5" />
            <Skeleton className="mt-5 h-11 w-full" />
          </div>
        </div>
      </div>
    </Page>
  );
}
