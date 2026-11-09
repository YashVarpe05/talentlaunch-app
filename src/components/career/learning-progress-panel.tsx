"use client";

import { useState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import type { CareerLearningRecord } from "@/lib/career-memory";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { Alert, Progress } from "@/components/ui/feedback";

type ApiPayload = { data?: { id: string; version: number }; detail?: string; error?: string };
export type NewLearningRecord = Pick<CareerLearningRecord, "skill" | "activity" | "status" | "progress">;

/** Save one learning record through the existing Career Memory learning API. */
export async function saveLearningRecord(
  authenticatedFetch: ReturnType<typeof useAuthenticatedFetch>["authenticatedFetch"],
  record: NewLearningRecord,
): Promise<CareerLearningRecord> {
  const response = await authenticatedFetch("/api/v1/career-memory/learning", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(record),
  });
  const payload = await response.json() as ApiPayload;
  if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Learning record could not be saved.");
  return { ...record, id: payload.data.id, evidenceUrl: null, occurredAt: new Date().toISOString() };
}

export function LearningProgressPanel({
  records,
  onSaved,
  headingId = "learning-progress-heading",
}: {
  records: CareerLearningRecord[];
  onSaved: (record: CareerLearningRecord) => void | Promise<void>;
  headingId?: string;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [skill, setSkill] = useState("");
  const [activity, setActivity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!skill.trim() || !activity.trim()) { setError("Add a skill and learning activity."); return; }
    setBusy(true); setError(null);
    try {
      await onSaved(await saveLearningRecord(authenticatedFetch, { skill: skill.trim(), activity: activity.trim(), status: "in_progress", progress: 10 }));
      setSkill(""); setActivity("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Learning record could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return <div data-testid="learning-progress-panel">
    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-sky-300" aria-hidden="true" /><h2 id={headingId} className="font-semibold">Learning progress</h2></div>
    {error && <Alert tone="danger" className="mt-3">{error}</Alert>}
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="Skill" value={skill} onChange={setSkill} placeholder="System design" /><Field label="Activity" value={activity} onChange={setActivity} placeholder="Complete course and project" /></div>
    <Button className="mt-3" onClick={add} disabled={busy}><Plus className="h-4 w-4" aria-hidden="true" />Track learning</Button>
    <div className="mt-4 space-y-2">
      {records.map((item) => <div key={item.id} className="rounded-md border border-ui p-3"><div className="flex justify-between gap-3"><p className="text-sm font-medium">{item.skill}</p><span className="text-xs text-muted">{item.progress}%</span></div><p className="mt-1 text-xs text-muted">{item.activity}</p><Progress value={item.progress} className="mt-2" /></div>)}
      {!records.length && <p className="text-sm text-muted">Nothing tracked yet. Add a course from a skill gap or log your own.</p>}
    </div>
  </div>;
}

function Field({ label: text, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  const id = `learning-${text.toLowerCase().replaceAll(" ", "-")}`;
  return <div><Label htmlFor={id}>{text}</Label><Input id={id} className="mt-1.5" value={value} maxLength={200} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></div>;
}
