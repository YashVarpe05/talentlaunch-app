import type { Feature } from "../plans";
import type { CareerIntelligenceReport } from "../career-intelligence";

export const CAREER_AGENT_ENGINE_VERSION = "career-agent-1.0";

export const CAREER_AGENT_IDS = ["resume", "profile", "jobs", "application", "learning", "interview"] as const;
export type CareerAgentId = (typeof CAREER_AGENT_IDS)[number];

export const CAREER_AGENT_LABELS: Record<CareerAgentId, string> = {
  resume: "Resume",
  profile: "Profile",
  jobs: "Jobs",
  application: "Applications",
  learning: "Learning",
  interview: "Interview",
};

export type AgentFactValue = string | number | boolean | null;

/** One thing a student can do next. Lower priority runs earlier in the journey. */
export type AgentAction = {
  id: string;
  label: string;
  href: string;
  priority: number;
  /** A paid feature the action needs, or null when every student can do it. */
  requires: Feature | null;
};

/**
 * What an agent reports. Facts are values read from the existing services, never model output, so
 * everything a plan says can be traced to a number or name stored here.
 */
export type AgentOutput = {
  agent: CareerAgentId;
  status: "ready" | "needs_input" | "unavailable";
  headline: string;
  facts: Record<string, AgentFactValue>;
  actions: AgentAction[];
};

export type AgentStep = {
  agent: CareerAgentId;
  status: "done" | "failed";
  attempts: number;
  output: AgentOutput | null;
  error: string | null;
  finishedAt: string;
};

export type AgentContext = {
  userId: string;
  features: ReadonlySet<Feature>;
  now: Date;
  /** Career intelligence for the current resume, loaded once and shared; null when there is no resume. */
  career: () => Promise<CareerIntelligenceReport | null>;
};

export type CareerAgent = {
  id: CareerAgentId;
  run(context: AgentContext): Promise<AgentOutput>;
};

export type PlanStep = AgentAction & { agent: CareerAgentId; locked: boolean };

export type CareerPlan = {
  nextStep: PlanStep | null;
  steps: PlanStep[];
  summary: string;
  summarySource: "model" | "template";
  generatedAt: string;
};

export type CareerAgentRunStatus = "running" | "completed" | "partial" | "failed";
export type CareerAgentTrigger = "resume_upload" | "job_saved" | "interview_finished" | "manual" | "page_view";

export type CareerAgentRun = {
  id: string;
  trigger: CareerAgentTrigger;
  status: CareerAgentRunStatus;
  inputFingerprint: string;
  steps: AgentStep[];
  plan: CareerPlan | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};
