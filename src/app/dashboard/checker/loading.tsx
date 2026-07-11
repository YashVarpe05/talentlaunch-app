import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";

export default function ResumeCheckerLoading() {
  return (
    <div className="report-loading mx-auto w-full max-w-[1800px]" role="status" aria-busy="true" aria-label="Loading Resume Checker">
      <span className="sr-only">Loading Resume Checker</span>
      <Skeleton className="h-8 w-52" />
      <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
      <Card className="mt-8 overflow-hidden p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-28" />)}
        </div>
        <div className="mt-4 grid gap-3 xl:grid-cols-[220px_minmax(0,1fr)]">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </Card>
    </div>
  );
}
