"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { CircleAlert, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <section className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center text-center" role="alert">
      <CircleAlert className="h-7 w-7 text-danger-light" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-semibold">This workspace could not load</h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted">Your data was not changed. Retry the page, or return to the dashboard if the problem continues.</p>
      <Button type="button" onClick={reset} className="mt-6"><RotateCcw className="h-4 w-4" aria-hidden="true" />Retry</Button>
    </section>
  );
}
