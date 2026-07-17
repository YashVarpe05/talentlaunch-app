import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function CareerLoading() {
  return (
    <Page className="pb-12">
      <div role="status" aria-busy="true" aria-label="Loading Career Intelligence">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>

        <div className="mt-7 grid gap-6 rounded-lg border border-brand/20 bg-surface-elevated p-5 sm:p-6 lg:grid-cols-[168px_minmax(0,1fr)] xl:grid-cols-[168px_minmax(0,1fr)_320px] xl:items-center">
          <div className="flex items-center gap-4 lg:flex-col">
            <Skeleton className="h-28 w-28 rounded-full" />
            <div className="flex-1 lg:w-full">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-2 h-3 w-20" />
            </div>
          </div>
          <div>
            <Skeleton className="h-6 w-28" />
            <Skeleton className="mt-3 h-7 w-full max-w-sm" />
            <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
            <Skeleton className="mt-2 h-4 w-4/5 max-w-xl" />
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-9 w-full" />)}
            </div>
          </div>
          <div className="border-t border-ui pt-5 lg:col-span-2 xl:col-span-1 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-3 h-10 w-full" />
            <Skeleton className="mt-3 h-10 w-full" />
            <Skeleton className="mt-2 h-3 w-4/5" />
          </div>
        </div>

        <div className="mt-10 rounded-lg border border-brand/20 bg-brand/5 p-5 sm:p-6">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-4 h-6 w-full max-w-lg" />
          <Skeleton className="mt-2 h-4 w-full max-w-3xl" />
          <Skeleton className="mt-4 h-10 w-40" />
        </div>

        <div className="mt-10">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="mt-2 h-4 w-full max-w-xl" />
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="rounded-lg border border-ui bg-surface p-4">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="mt-3 h-7 w-16" />
                <Skeleton className="mt-3 h-2 w-full" />
                <Skeleton className="mt-3 h-4 w-full" />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.7fr)]">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    </Page>
  );
}
