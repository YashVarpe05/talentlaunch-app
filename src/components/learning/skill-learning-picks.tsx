"use client";

import { useEffect, useState } from "react";
import type { LearningPick, SkillLearningRecommendation } from "@/lib/learning-recommendations";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Alert, Skeleton } from "@/components/ui/feedback";

const PICK_LABELS: Record<LearningPick["slot"], string> = { course: "Course", video: "Video", certification: "Certificate", docs: "Docs" };

/**
 * Courses, videos and certificates for a fixed list of skills, loaded from the learning
 * recommendations API. Used wherever a surface knows which skills a student lacks: job cards and
 * the interview report. Skills with no vetted resource are listed with a plain note.
 */
export function SkillLearningPicks({ skills, hideEmpty = false }: { skills: string[]; hideEmpty?: boolean }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [recommendations, setRecommendations] = useState<SkillLearningRecommendation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = skills.join("\u0000");

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    for (const skill of key.split("\u0000").filter(Boolean)) params.append("skill", skill);
    authenticatedFetch(`/api/v1/learning-recommendations?${params}`)
      .then(async (response) => {
        const body = await response.json().catch(() => null) as { data?: { recommendations: SkillLearningRecommendation[] }; detail?: string; error?: string } | null;
        if (!response.ok || !body?.data) throw new Error(body?.detail ?? body?.error ?? `Request failed (${response.status}).`);
        if (!cancelled) setRecommendations(body.data.recommendations);
      })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Learning picks could not be loaded."); });
    return () => { cancelled = true; };
  }, [authenticatedFetch, key]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!recommendations) return <div className="space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></div>;
  const visible = hideEmpty ? recommendations.filter((item) => item.picks.length) : recommendations;
  if (!visible.length) return null;
  return (
    <div className="space-y-5" data-testid="skill-learning-picks">
      {visible.map((item) => (
        <section key={item.skill} aria-label={item.skill}>
          <h3 className="text-sm font-semibold text-foreground">{item.skill}</h3>
          {item.picks.length ? (
            <ul className="mt-2 space-y-2">
              {item.picks.map((pick) => (
                <li key={`${pick.resource.provider}:${pick.resource.externalId}`} className="text-sm">
                  <span className="mr-2 rounded-md bg-surface-raised px-2 py-0.5 text-xs text-muted">{PICK_LABELS[pick.slot]}</span>
                  <a href={pick.resource.url} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-light hover:text-foreground">
                    {pick.resource.title}<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <p className="mt-0.5 text-xs text-subtle">{pick.reason}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-xs text-subtle">No vetted resource for this skill yet. Try the official documentation.</p>}
        </section>
      ))}
    </div>
  );
}
