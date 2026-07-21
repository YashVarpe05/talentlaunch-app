import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function AdminUserDetailLoading() {
  return (
    <Page size="full" className="pb-12">
      <div role="status" aria-busy="true" aria-label="Loading user account data">
        <Skeleton className="h-8 w-28" />
        <div className="mt-5 flex items-center gap-4 border-b border-ui pb-6">
          <Skeleton className="h-16 w-16 shrink-0" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-64 max-w-full" />
            <Skeleton className="mt-3 h-4 w-80 max-w-full" />
          </div>
        </div>
        <div className="grid gap-px border-b border-ui bg-ui sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-28 rounded-none" />)}
        </div>
        <Skeleton className="mt-6 h-12 w-full" />
        <div className="mt-8 grid gap-6 xl:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
        <span className="sr-only">Loading user account data</span>
      </div>
    </Page>
  );
}
