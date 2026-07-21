import { Skeleton } from "@/components/ui/feedback";
import { Page } from "@/components/ui/page";

export default function InterviewsLoading() {
  return (
    <Page className="pb-12">
      <div role="status" aria-busy="true" aria-label="Loading Interview Coach">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="mt-3 h-8 w-64 max-w-full" />
        <Skeleton className="mt-3 h-5 w-[34rem] max-w-full" />
        <Skeleton className="mt-7 h-20 w-full" />
        <div className="mt-7 grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="mt-7 h-[30rem] w-full" />
        <span className="sr-only">Loading Interview Coach</span>
      </div>
    </Page>
  );
}
