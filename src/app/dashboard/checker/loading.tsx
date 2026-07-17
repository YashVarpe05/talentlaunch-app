import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function ResumeCheckerLoading() {
  return (
    <Page size="full" className="pb-12">
      <div className="report-loading" role="status" aria-busy="true" aria-label="Loading Resume Checker">
        <span className="sr-only">Loading Resume Checker</span>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-8 w-52" />
            <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-9 w-24" />
        </div>
        <div className="mt-6 overflow-hidden rounded-lg border border-ui bg-surface/40 p-5 sm:p-6 lg:p-8">
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)] xl:gap-10">
            <div>
              <Skeleton className="h-4 w-40" />
              <Skeleton className="mt-4 h-8 w-full max-w-xl" />
              <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
              <Skeleton className="mt-6 h-56 w-full" />
              <Skeleton className="mt-5 h-11 w-52" />
            </div>
            <div className="border-t border-ui pt-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-1">
              <Skeleton className="h-4 w-48" />
              <div className="mt-5 space-y-5">
                {[0, 1, 2].map((item) => <Skeleton key={item} className="h-14 w-full" />)}
              </div>
            </div>
          </div>
        </div>
        <div className="mt-8 rounded-lg border border-ui bg-surface/40 p-5">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-4 h-14 w-full" />
          <Skeleton className="mt-3 h-14 w-full" />
        </div>
      </div>
    </Page>
  );
}
