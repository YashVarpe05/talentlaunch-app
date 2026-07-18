import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function SettingsLoading() {
  return (
    <Page className="pb-16">
      <div className="mx-auto max-w-6xl" role="status" aria-busy="true" aria-label="Loading Settings">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-3 h-8 w-36" />
            <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-9 w-44" />
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)] xl:gap-12">
          <div>
            <Skeleton className="h-4 w-20" />
            <div className="mt-3 grid grid-cols-2 gap-2 border-y border-ui py-2 lg:grid-cols-1 lg:border-y-0">
              {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-11 w-full" />)}
            </div>
          </div>

          <div className="min-w-0 space-y-10 sm:space-y-12">
            <section>
              <SectionTitleSkeleton />
              <div className="mt-5 grid gap-px overflow-hidden rounded-lg border border-ui bg-ui sm:grid-cols-3">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="bg-surface p-5">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="mt-3 h-4 w-32" />
                  </div>
                ))}
              </div>
            </section>

            <section className="border-t border-ui pt-8">
              <SectionTitleSkeleton />
              <Skeleton className="mt-6 h-10 w-full max-w-xl" />
              <div className="mt-7 space-y-px border-y border-ui bg-ui">
                {[0, 1, 2].map((item) => <Skeleton key={item} className="h-20 w-full rounded-none bg-surface" />)}
              </div>
              <div className="mt-6 flex justify-end border-t border-ui pt-5"><Skeleton className="h-11 w-40" /></div>
            </section>

            <section className="border-t border-ui pt-8">
              <SectionTitleSkeleton />
              <Skeleton className="mt-5 h-72 w-full" />
            </section>
          </div>
        </div>
      </div>
    </Page>
  );
}

function SectionTitleSkeleton() {
  return (
    <div className="flex gap-3">
      <Skeleton className="h-9 w-9 shrink-0" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-2 h-4 w-full max-w-xl" />
      </div>
    </div>
  );
}
