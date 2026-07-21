"use client";

import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";

export default function AdminUserDetailError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Page size="narrow" className="pb-12">
      <PageHeader title="User data is unavailable" description="No account values or permissions were changed." />
      <Alert tone="danger" className="mt-7" title="The account workspace could not be loaded">
        Retry the live data request. If it still fails, return to the user directory and verify the affected data source before taking an admin action.
      </Alert>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden="true" />Retry</Button>
        <Link href="/dashboard/admin/users" className={buttonStyles({ variant: "secondary" })}><ArrowLeft className="h-4 w-4" aria-hidden="true" />User directory</Link>
      </div>
    </Page>
  );
}
