"use client";

import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";

export default function InterviewsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Page size="narrow" className="pb-12">
      <PageHeader title="Interview Coach is unavailable" description="Your saved practice history was not changed." />
      <Alert tone="danger" className="mt-7" title="The workspace could not be loaded">
        Retry the request. If the issue continues, return to Applications and keep working from the saved role.
      </Alert>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" onClick={reset}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
        <Link href="/dashboard/applications" className={buttonStyles({ variant: "secondary" })}>Applications</Link>
      </div>
    </Page>
  );
}
