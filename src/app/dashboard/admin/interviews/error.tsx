"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";

export default function AdminInterviewPreviewError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[admin-interview-preview] render failed", error);
  }, [error]);

  return (
    <section aria-labelledby="interview-preview-error-heading">
      <h2
        id="interview-preview-error-heading"
        className="text-2xl font-semibold"
      >
        Interview Coach preview
      </h2>
      <Alert
        className="mt-5"
        tone="danger"
        title="The preview could not be displayed"
      >
        Reload the workspace. If the problem continues, verify the Interview
        schema and server logs.
      </Alert>
      <Button className="mt-4" variant="secondary" onClick={reset}>
        <RotateCcw className="h-4 w-4" /> Try again
      </Button>
    </section>
  );
}
