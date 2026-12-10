import type { Feature } from "../plans";
import type { AgentOutput, AgentStep, CareerPlan, PlanStep } from "./types";
import { CAREER_AGENT_LABELS } from "./types";

/**
 * Every action the agents proposed, in journey order. An action that needs a feature the student's
 * plan does not include is kept and marked locked, but it is never chosen as the next step: a free
 * student is not sent to a paywall as their first move.
 */
export function buildPlanSteps(outputs: readonly AgentOutput[], features: ReadonlySet<Feature>): PlanStep[] {
  return outputs
    .flatMap((output) => output.actions.map((item): PlanStep => ({ ...item, agent: output.agent, locked: Boolean(item.requires && !features.has(item.requires)) })))
    .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id));
}

export function pickNextStep(steps: readonly PlanStep[]): PlanStep | null {
  return steps.find((step) => !step.locked) ?? null;
}

export function completedOutputs(steps: readonly AgentStep[]): AgentOutput[] {
  return steps.flatMap((step) => (step.status === "done" && step.output ? [step.output] : []));
}

/** Plain, deterministic summary. Used when no model is configured or the model's text fails grounding. */
export function templateSummary(outputs: readonly AgentOutput[], nextStep: PlanStep | null): string {
  const lines = outputs
    .filter((output) => output.status === "ready" && output.headline)
    .slice(0, 3)
    .map((output) => output.headline.replace(/\s+/g, " ").trim());
  const next = nextStep ? `Next step: ${nextStep.label}.` : "You are up to date. Check back after new jobs arrive.";
  return [...lines, next].join(" ");
}

const NUMBER_PATTERN = /\d+(?:[.,]\d+)?/g;

/**
 * A model summary is accepted only if every number in it already appears in the agents' own text.
 * That is stricter than the router's runtime grounding score on purpose: a plan must never state a
 * figure the product did not compute.
 */
export function summaryIsGrounded(summary: string, outputs: readonly AgentOutput[], nextStep: PlanStep | null): boolean {
  const source = JSON.stringify([outputs.map((output) => [output.headline, output.facts]), nextStep?.label ?? ""]);
  const allowed = new Set(source.match(NUMBER_PATTERN) ?? []);
  return (summary.match(NUMBER_PATTERN) ?? []).every((value) => allowed.has(value));
}

export function assemblePlan(input: { outputs: readonly AgentOutput[]; features: ReadonlySet<Feature>; summary: string | null; now: Date }): CareerPlan {
  const steps = buildPlanSteps(input.outputs, input.features);
  const nextStep = pickNextStep(steps);
  const modelOk = Boolean(input.summary) && summaryIsGrounded(input.summary!, input.outputs, nextStep);
  return {
    nextStep,
    steps,
    summary: modelOk ? input.summary!.trim() : templateSummary(input.outputs, nextStep),
    summarySource: modelOk ? "model" : "template",
    generatedAt: input.now.toISOString(),
  };
}

export function agentLabel(agent: AgentOutput["agent"]): string {
  return CAREER_AGENT_LABELS[agent];
}
