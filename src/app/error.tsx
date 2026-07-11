"use client";

import { useEffect } from "react";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import { RotateCcw } from "lucide-react";
import { buttonStyles, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Card className="max-w-lg border-danger/25 p-8 sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight">
          Something went wrong
        </h1>
        <p className="mt-2 max-w-md text-sm text-foreground/60">
          An unexpected error occurred. You can try again, or head back to the
          dashboard.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button variant="primary" size="lg" onClick={reset}><RotateCcw className="h-4 w-4" />Try again</Button>
          <Link
            href="/dashboard"
            className={buttonStyles({ size: "lg" })}
          >
            Go to dashboard
          </Link>
        </div>
      </Card>
    </main>
  );
}
