"use client";

import { Trash2, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

export function DeleteAccountButton() {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      const res = await authenticatedFetch("/api/account/delete", {
        method: "DELETE",
        headers: { "X-Confirm-Account-Deletion": "DELETE" },
      });
      if (res.ok) {
        window.location.assign("/");
      } else {
        const body = await res.json().catch(() => ({}));
        setError(body.error || "Failed to delete account. Please try again.");
        setDeleting(false);
      }
    } catch {
      setError("Network error. Please try again.");
      setDeleting(false);
    }
  }

  if (!confirming) {
    return (
      <Button variant="danger" size="lg" onClick={() => setConfirming(true)} data-testid="delete-account-button">
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        Delete my account
      </Button>
    );
  }

  return (
    <div aria-live="polite" data-testid="delete-account-confirmation">
      <p className="text-sm font-semibold text-danger-light">Confirm permanent deletion</p>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
        Deletion starts immediately and sign-in is disabled. Durable scheduled cleanup removes
        private files and product data after in-flight operations and short-lived upload tokens have
        safely expired. After completion, a one-way deletion receipt that does not contain your
        original account ID prevents accidental account re-creation for 30 days, then expires. This
        cannot be undone.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="danger" size="lg" onClick={handleDelete} pending={deleting} pendingLabel="Deleting account">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Yes, permanently delete
        </Button>
        <Button
          variant="ghost"
          size="lg"
          onClick={() => { setConfirming(false); setError(null); }}
          disabled={deleting}
        >
          <X className="h-4 w-4" aria-hidden="true" />
          Cancel
        </Button>
      </div>
      {error && (
        <Alert tone="danger" title="Account deletion failed" className="mt-4">
          {error}
        </Alert>
      )}
    </div>
  );
}
