import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function LinkedInLoading() {
  return (
    <Page className="pb-10">
      <div className="space-y-8" role="status" aria-label="Loading LinkedIn evidence" aria-busy="true">
        <div>
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-3 h-8 w-64 max-w-full" />
          <Skeleton className="mt-3 h-4 w-[38rem] max-w-full" />
        </div>

        <div className="grid overflow-hidden rounded-lg border border-ui bg-surface lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-5 p-5 sm:p-6">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-11 w-40" />
          </div>
          <div className="border-t border-ui bg-surface-raised p-5 lg:border-l lg:border-t-0">
            <Skeleton className="h-5 w-36" />
            <div className="mt-5 space-y-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </div>
        </div>
      </div>
    </Page>
  );
}
