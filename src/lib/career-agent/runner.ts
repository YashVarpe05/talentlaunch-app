import "server-only";

import { listApplications } from "../applications";
import { getStoredGithubPublicScan } from "../github-public-scan";
import { listResumeInterviewSessions } from "../resume-interview";
import { getLatestLinkedInAnalysis } from "../linkedin-repository";
import type { Feature } from "../plans";
import { getBaseResumeResource } from "../resume-repository";
import { sha256Hex, stableResumeJson } from "../resume-hash";
import { CareerIntelligenceError, getSavedCareerIntelligence } from "../career-service";
import { apiLogError } from "../api-contract";
import { appUserAllowsConfiguredFeature, getAppUserById } from "../users";
import { CAREER_AGENTS } from "./agents";
import { assemblePlan, completedOutputs } from "./plan";
import { claimCareerAgentLease, createOrGetCareerAgentRun, saveCareerAgentProgress } from "./repository";
import { writePlanSummary } from "./summary";
import type { AgentContext, AgentStep, CareerAgentRun, CareerAgentTrigger } from "./types";
import { CAREER_AGENT_ENGINE_VERSION } from "./types";

const AGENT_TIMEOUT_MS = 20_000;
const SLICE_BUDGET_MS = 45_000;
const MAX_STEP_ATTEMPTS = 2;
const FEATURES: readonly Feature[] = ["resume_optimize", "resume_export", "linkedin", "application_kit", "interview_prep", "github_readme", "cover_letter"];

/**
 * A fingerprint of everything an agent reads, so unchanged inputs reuse the last run. The feed day is
 * included because the job feed refreshes daily.
 */
export async function careerAgentFingerprint(userId: string, now: Date): Promise<string> {
  const [resume, github, linkedin, applications, interviews] = await Promise.all([
    getBaseResumeResource(userId).catch(() => null),
    getStoredGithubPublicScan(userId).catch(() => null),
    getLatestLinkedInAnalysis(userId).catch(() => null),
    listApplications(userId).catch(() => []),
    listResumeInterviewSessions(userId, 50).catch(() => []),
  ]);
  return sha256Hex(stableResumeJson({
    engine: CAREER_AGENT_ENGINE_VERSION,
    resumeVersion: resume?.currentVersionId ?? null,
    github: github?.profileUrl ? { repos: github.repoCount } : null,
    linkedin: linkedin?.analysisId ?? null,
    applications: applications.map((item) => [item.id, item.status, item.updated_at]),
    interviews: interviews.filter((item) => item.status === "completed").length,
    feedDay: now.toISOString().slice(0, 10),
  }));
}

async function loadFeatures(userId: string): Promise<Set<Feature>> {
  const user = await getAppUserById(userId);
  const allowed = await Promise.all(FEATURES.map(async (feature) => (await appUserAllowsConfiguredFeature(user, feature)) ? feature : null));
  return new Set(allowed.filter((feature): feature is Feature => feature !== null));
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The agent took too long.")), ms);
    work.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

export async function startCareerAgentRun(userId: string, trigger: CareerAgentTrigger, options: { force?: boolean; now?: Date } = {}): Promise<CareerAgentRun> {
  const now = options.now ?? new Date();
  const run = await createOrGetCareerAgentRun(userId, trigger, await careerAgentFingerprint(userId, now), options.force === true);
  return run.status === "running" ? advanceCareerAgentRun(userId, run, now) : run;
}

/**
 * Runs the agents that have no result yet, saving after each one, so a run that is cut off resumes
 * where it stopped. A failing agent is retried once, then reported as unavailable while the others
 * still report.
 */
export async function advanceCareerAgentRun(userId: string, run: CareerAgentRun, now: Date = new Date()): Promise<CareerAgentRun> {
  if (run.status !== "running" || !(await claimCareerAgentLease(run.id))) return run;
  const deadline = Date.now() + SLICE_BUDGET_MS;
  const steps: AgentStep[] = [...run.steps];
  const features = await loadFeatures(userId);
  let careerPromise: ReturnType<AgentContext["career"]> | null = null;
  const context: AgentContext = {
    userId, features, now,
    career: () => careerPromise ??= getSavedCareerIntelligence(userId)
      .then((result) => result.report)
      .catch((error: unknown) => { if (error instanceof CareerIntelligenceError && error.code === "BASE_RESUME_REQUIRED") return null; throw error; }),
  };

  for (const agent of CAREER_AGENTS) {
    const existing = steps.find((step) => step.agent === agent.id);
    if (existing && (existing.status === "done" || existing.attempts >= MAX_STEP_ATTEMPTS)) continue;
    if (Date.now() > deadline) break;
    const attempts = (existing?.attempts ?? 0) + 1;
    let step: AgentStep;
    try {
      const output = await withTimeout(agent.run(context), AGENT_TIMEOUT_MS);
      step = { agent: agent.id, status: "done", attempts, output, error: null, finishedAt: new Date().toISOString() };
    } catch (error) {
      step = { agent: agent.id, status: "failed", attempts, output: null, error: (error instanceof Error ? error.message : "The agent failed.").slice(0, 200), finishedAt: new Date().toISOString() };
    }
    const index = steps.findIndex((item) => item.agent === agent.id);
    if (index >= 0) steps[index] = step; else steps.push(step);
    await saveCareerAgentProgress(run.id, { steps, status: "running" });
  }

  const finished = CAREER_AGENTS.every((agent) => {
    const step = steps.find((item) => item.agent === agent.id);
    return step && (step.status === "done" || step.attempts >= MAX_STEP_ATTEMPTS);
  });
  if (!finished) {
    await saveCareerAgentProgress(run.id, { steps, status: "running", releaseLease: true });
    return { ...run, steps };
  }
  const outputs = completedOutputs(steps);
  const status = outputs.length === CAREER_AGENTS.length ? "completed" : outputs.length ? "partial" : "failed";
  const provisional = assemblePlan({ outputs, features, summary: null, now });
  const summary = outputs.length ? await writePlanSummary(userId, outputs, provisional.nextStep, run.inputFingerprint) : null;
  const plan = assemblePlan({ outputs, features, summary, now });
  await saveCareerAgentProgress(run.id, { steps, status, plan, releaseLease: true });
  return { ...run, steps, status, plan, completedAt: now.toISOString() };
}

/** Fire-and-forget entry for upload, save and interview routes; a failure never affects the response. */
export async function triggerCareerAgentInBackground(userId: string, trigger: CareerAgentTrigger, request?: Request): Promise<void> {
  try {
    await startCareerAgentRun(userId, trigger, { force: trigger === "manual" });
  } catch (error) {
    if (request) apiLogError(request, "career_agent_run_failed", error);
  }
}
