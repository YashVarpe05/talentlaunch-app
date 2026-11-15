"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Lock, RefreshCw } from "lucide-react";
import { CAREER_AGENT_IDS, CAREER_AGENT_LABELS, type AgentStep, type CareerAgentRun, type CareerAgentId } from "@/lib/career-agent/types";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { ProcessingSteps } from "@/components/ui/processing-steps";

const POLL_MS = 3_000;
const MAX_POLLS = 30;

async function readRun(response: Response, onUnavailable?: () => void): Promise<CareerAgentRun | null> {
  const body = await response.json().catch(() => null) as { data?: { run: CareerAgentRun | null; unavailable?: boolean }; detail?: string; error?: string } | null;
  if (!response.ok || !body?.data) throw new Error(body?.detail ?? body?.error ?? `Request failed (${response.status}).`);
  if (body.data.unavailable) onUnavailable?.();
  return body.data.run;
}

/**
 * The student's career plan, built by the agents. It shows one next step first, then what each
 * agent found. A run that is still working shows real progress and is polled until it finishes.
 */
export function CareerPlan() {
  const { authenticatedFetch, isLoaded } = useAuthenticatedFetch();
  const [run, setRun] = useState<CareerAgentRun | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const polls = useRef(0);

  const load = useCallback(async () => {
    try {
      setError(null);
      setRun(await readRun(await authenticatedFetch("/api/v1/career-agent/runs/latest"), () => setError("Your career plan is not available yet. Check back soon.")));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your career plan could not be loaded.");
      setRun((current) => current ?? null);
    }
  }, [authenticatedFetch]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      polls.current = 0;
      setRun(await readRun(await authenticatedFetch("/api/v1/career-agent/runs", { method: "POST" })).catch(() => null));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your career plan could not be refreshed.");
    } finally {
      setRefreshing(false);
    }
  }, [authenticatedFetch]);

  useEffect(() => {
    if (!isLoaded) return;
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [isLoaded, load]);

  useEffect(() => {
    if (run?.status !== "running" || polls.current >= MAX_POLLS) return;
    const timer = window.setTimeout(() => { polls.current += 1; void load(); }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [run, load]);

  return (
    <section className="mt-8" aria-labelledby="career-plan-title" data-testid="career-plan">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="career-plan-title" className="text-lg font-semibold">Your career plan</h2>
          <p className="mt-1 text-sm text-muted">Built from your resume, profile, jobs, learning and interview practice. Every figure comes from your own data.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={refreshing || run?.status === "running"}>
          <RefreshCw className={refreshing ? "h-3.5 w-3.5 animate-spin motion-reduce:animate-none" : "h-3.5 w-3.5"} aria-hidden="true" />Refresh my plan
        </Button>
      </div>
      {error && <Alert tone="warning" className="mt-4" title="Career plan unavailable">{error}</Alert>}
      <div className="mt-4">
        {run === undefined ? <Skeleton className="h-40 w-full" /> : run === null ? (
          <Card className="p-5">
            <p className="text-sm text-muted">No plan yet. Upload your resume or press Refresh my plan and the agents will build one.</p>
          </Card>
        ) : run.status === "running" ? <RunningPlan run={run} /> : <FinishedPlan run={run} />}
      </div>
    </section>
  );
}

function RunningPlan({ run }: { run: CareerAgentRun }) {
  const done = run.steps.filter((step) => step.status === "done" || step.attempts >= 2).length;
  return (
    <ProcessingSteps
      title="Your agents are working"
      description="Each one reads your latest data. This takes under a minute."
      steps={CAREER_AGENT_IDS.map((id) => ({ label: `${CAREER_AGENT_LABELS[id]} agent` }))}
      activeStep={Math.min(done, CAREER_AGENT_IDS.length - 1)}
    />
  );
}

function FinishedPlan({ run }: { run: CareerAgentRun }) {
  const plan = run.plan;
  const byAgent = new Map<CareerAgentId, AgentStep>(run.steps.map((step) => [step.agent, step]));
  return (
    <div className="space-y-4">
      {plan && (
        <Card featured className="p-5" data-testid="career-plan-next">
          <p className="text-sm leading-6 text-foreground">{plan.summary}</p>
          {plan.nextStep && (
            <Link href={plan.nextStep.href} className={buttonStyles({ variant: "primary", className: "mt-4" })}>
              {plan.nextStep.label}<ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </Card>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {CAREER_AGENT_IDS.map((id) => {
          const step = byAgent.get(id);
          const output = step?.output ?? null;
          return (
            <li key={id}>
              <Card className="h-full p-4" data-testid={`career-agent-${id}`}>
                <p className="text-xs font-medium text-subtle">{CAREER_AGENT_LABELS[id]}</p>
                <p className="mt-1 text-sm leading-6 text-foreground">{output ? output.headline : "This agent could not report right now. Refresh to try again."}</p>
                {output?.actions.slice(0, 2).map((item) => {
                  const locked = plan?.steps.find((candidate) => candidate.id === item.id)?.locked ?? false;
                  return (
                    <Link key={item.id} href={item.href} className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-brand-light hover:underline max-sm:min-h-11">
                      {locked && <Lock className="h-3 w-3" aria-hidden="true" />}
                      {item.label}{locked && <span className="text-subtle"> (paid plan)</span>}
                    </Link>
                  );
                })}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
