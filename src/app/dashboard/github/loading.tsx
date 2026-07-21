import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";

export default function GitHubLoading() {
  return (
    <Page>
      <div className="space-y-8 pb-8" aria-label="Loading GitHub evidence" aria-busy="true">
      <PageHeader
        eyebrow="Career evidence"
        title="GitHub evidence"
        description="Loading your connection and public repository evidence."
      />

      <section className="overflow-hidden rounded-lg border border-ui bg-surface" data-testid="github-loading-overview">
        <div className="grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="border-b border-ui p-5 sm:p-6 lg:border-b-0 lg:border-r">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-6 h-10 w-32" />
            <Skeleton className="mt-4 h-1.5 w-full" />
            <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-ui bg-ui">
              <Skeleton className="h-16 rounded-none" />
              <Skeleton className="h-16 rounded-none" />
            </div>
          </div>
          <div className="p-5 sm:p-6">
            <Skeleton className="h-9 w-9" />
            <Skeleton className="mt-4 h-5 w-44" />
            <Skeleton className="mt-3 h-4 w-full max-w-xl" />
            <Skeleton className="mt-2 h-4 w-4/5 max-w-lg" />
            <div className="mt-6 flex gap-2">
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-9 w-28" />
            </div>
          </div>
        </div>
      </section>

      <Card as="section" className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Skeleton className="h-9 w-9 shrink-0" />
          <div className="w-full max-w-2xl">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-2/3" />
          </div>
        </div>
      </Card>

      <section>
        <div className="border-b border-ui pb-5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="mt-3 h-4 w-full max-w-xl" />
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <Card key={item} className="min-h-[300px] p-5">
              <Skeleton className="h-9 w-9" />
              <Skeleton className="mt-5 h-5 w-3/5" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-4/5" />
              <Skeleton className="mt-6 h-9 w-36" />
            </Card>
          ))}
        </div>
      </section>
      </div>
    </Page>
  );
}
