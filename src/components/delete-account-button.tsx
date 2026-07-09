"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteAccountButton() {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch("/api/account/delete", { method: "DELETE" });
      if (res.ok) {
        router.push("/");
        router.refresh();
      } else {
        const body = await res.json().catch(() => ({}));
        alert(body.error || "Failed to delete account. Please try again.");
        setDeleting(false);
        setConfirming(false);
      }
    } catch {
      alert("Network error. Please try again.");
      setDeleting(false);
      setConfirming(false);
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
    <div className="flex items-center gap-3">
      <span className="text-sm text-red-400/80">Are you sure? This is permanent.</span>
      <button
        onClick={handleDelete}
        disabled={deleting}
        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
      >
        {deleting ? "Deleting…" : "Yes, delete everything"}
      </button>
      <button
        onClick={() => setConfirming(false)}
        disabled={deleting}
        className="rounded-lg border border-white/10 px-4 py-2 text-sm text-foreground/60 transition-colors hover:bg-white/5"
      >
        Cancel
      </button>
    </div>
  );
}
