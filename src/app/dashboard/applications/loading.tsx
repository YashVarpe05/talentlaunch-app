import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function ApplicationsLoading() {
  return (
    <Page className="pb-12">
      <div role="status" aria-busy="true" aria-label="Loading Applications and Job Tailoring">
        <span className="sr-only">Loading Applications and Job Tailoring</span>
        <Skeleton className="h-8 w-44" />
        <Skeleton className="mt-3 h-4 w-full max-w-3xl" />

        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-28 w-full" />)}
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Skeleton className="h-9 flex-1" />
          <Skeleton className="h-9 w-full sm:w-40" />
          <Skeleton className="h-9 w-full sm:w-32" />
        </div>

        <div className="mt-5 rounded-lg border border-ui bg-surface/40 p-4 sm:overflow-hidden">
          <div className="grid gap-3 sm:min-w-[920px] sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-40 w-full" />)}
          </div>
        </div>

        <div className="mt-8 rounded-lg border border-ui bg-surface p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1"><Skeleton className="h-6 w-72 max-w-full" /><Skeleton className="mt-2 h-4 w-40" /></div>
            <Skeleton className="h-8 w-28" />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 border-y border-ui py-5 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(240px,0.7fr)_minmax(0,1.7fr)]">
            <Skeleton className="h-56 w-full" />
            <div className="space-y-3">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-16 w-full" />)}</div>
          </div>
        </div>
      </div>
    </Page>
  );
}
