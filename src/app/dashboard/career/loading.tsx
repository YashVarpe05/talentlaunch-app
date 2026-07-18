import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function CareerLoading() {
  return (
    <Page className="pb-12">
      <div role="status" aria-busy="true" aria-label="Loading Career Intelligence">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-3 h-7 w-48" />
            <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>

        <div className="mt-7 overflow-hidden rounded-lg border border-brand/20 bg-surface-elevated">
          <div className="flex items-center justify-between border-b border-ui px-5 py-3 sm:px-6">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-28" />
          </div>
          <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
            <div className="p-5 sm:p-7 lg:col-start-1 lg:row-start-1 lg:px-8 lg:pb-6 lg:pt-8">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="mt-4 h-8 w-full max-w-md" />
              <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
            </div>
            <div className="border-t border-ui bg-background/20 p-5 sm:p-7 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l lg:border-t-0 lg:p-8">
              <Skeleton className="h-9 w-40" />
              <Skeleton className="mt-5 h-7 w-full max-w-sm" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-4/5" />
              <div className="mt-5 grid grid-cols-2 gap-4 border-y border-ui py-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
              <Skeleton className="mt-6 h-10 w-40" />
            </div>
            <div className="border-t border-ui p-5 sm:p-7 lg:col-start-1 lg:row-start-2 lg:px-8 lg:pb-8 lg:pt-6">
              <div className="grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
                <Skeleton className="h-28 w-28 rounded-full" />
                <div className="border-t border-ui pt-5 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="mt-2 h-5 w-52" />
                  <Skeleton className="mt-3 h-4 w-full max-w-sm" />
                  <Skeleton className="mt-4 h-2 w-full" />
                </div>
              </div>
              <Skeleton className="mt-7 h-11 w-48" />
            </div>
          </div>
          <div className="grid gap-px border-t border-ui bg-ui sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="bg-surface-elevated px-5 py-4 sm:px-6">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-3 h-4 w-20" />
                <Skeleton className="mt-3 h-2 w-full" />
              </div>
            ))}
          </div>
        </div>

        <div className="sticky top-16 z-20 -mx-2 mt-4 border-y border-ui bg-background/95 px-2 py-2">
          <div className="flex min-h-11 items-center gap-3">
            <Skeleton className="h-8 w-8" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="ml-auto h-4 w-14" />
            <Skeleton className="hidden h-8 w-24 sm:block" />
          </div>
        </div>

        <section className="mt-14 border-y border-ui py-8 sm:mt-16 sm:py-10" data-testid="career-loading-readiness">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="mt-2 h-4 w-full max-w-xl" />
          <div className="mt-7 grid gap-10 lg:grid-cols-2 lg:gap-14">
            {[0, 1].map((group) => (
              <div key={group}>
                <Skeleton className="h-5 w-40" />
                <Skeleton className="mt-2 h-4 w-full max-w-md" />
                <div className="mt-4 divide-y divide-ui border-y border-ui">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="py-4">
                      <div className="flex items-center gap-3"><Skeleton className="h-4 w-32" /><Skeleton className="ml-auto h-4 w-20" /><Skeleton className="h-4 w-8" /></div>
                      <Skeleton className="mt-3 h-2 w-full" />
                      <Skeleton className="mt-3 h-4 w-4/5" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-14 sm:mt-16">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="mt-2 h-4 w-full max-w-xl" />
        </div>
        <div className="mt-7 grid gap-12 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)] xl:gap-16">
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    </Page>
  );
}
