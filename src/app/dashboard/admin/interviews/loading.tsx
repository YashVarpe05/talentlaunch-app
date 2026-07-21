import { Skeleton } from "@/components/ui/feedback";

export default function AdminInterviewPreviewLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading Interview Coach preview"
    >
      <Skeleton className="h-3 w-36" />
      <Skeleton className="mt-3 h-8 w-72 max-w-full" />
      <Skeleton className="mt-3 h-4 w-[34rem] max-w-full" />
      <Skeleton className="mt-5 h-20 w-full" />
      <div
        className="mt-7 grid gap-px overflow-hidden rounded-lg border border-ui bg-ui sm:grid-cols-2 xl:grid-cols-4"
        data-testid="interview-loading-analytics"
      >
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-28 rounded-none" />
        ))}
      </div>
      <div className="mt-7 grid gap-7 xl:grid-cols-[380px_minmax(0,1fr)]">
        <Skeleton className="h-[34rem]" />
        <div>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-4 h-3 w-full" />
          <div className="mt-6 grid gap-px overflow-hidden rounded-lg border border-ui bg-ui sm:grid-cols-2">
            <Skeleton className="h-24 rounded-none" />
            <Skeleton className="h-24 rounded-none" />
          </div>
          <Skeleton className="mt-6 h-12 w-full rounded-none" />
        </div>
      </div>
      <span className="sr-only">Loading Interview Coach preview</span>
    </div>
  );
}
