"use client";

import { useState } from "react";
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
      <button
        onClick={() => setConfirming(true)}
        className="rounded-lg border border-red-500/30 px-4 py-2 text-sm font-medium text-red-400 transition-colors hover:bg-red-500/10"
      >
        Delete my account
      </button>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-red-400/80">Are you sure? This is permanent.</span>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
      >
        {deleting ? "Deleting…" : "Yes, delete everything"}
      </button>
        <button
          onClick={() => { setConfirming(false); setError(null); }}
          disabled={deleting}
          className="rounded-lg border border-white/10 px-4 py-2 text-sm text-foreground/60 transition-colors hover:bg-white/5"
      >
        Cancel
      </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </div>
  );
}
