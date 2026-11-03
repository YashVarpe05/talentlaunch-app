// Evidence elicitation — asking the candidate for the metric instead of
// inventing one.
//
// Impact and Evidence is the largest scoring category at 20% weight, and on two
// real resumes it scored 23 and then 0. Not because analysis is weak, but
// because the resumes carry no measurable outcomes. No vocabulary, model, or
// library fixes that: the number does not exist in the document, so the only
// honest way to obtain it is to ask the person who has it.
//
// Deliberately, almost none of this needs a model:
//
//   target selection  deterministic, from the same signals the scorer reads
//   question wording  deterministic templates
//   grounding         deterministic, and strict
//
// A model is optional polish on the final rewrite, and even then its output is
// gated by groundElicitedAnswer. Every number in a rewritten bullet must trace
// to the candidate's own answer or to the original text. That constraint is the
// whole point: the loop exists to obtain evidence, not to generate it.
import { allBullets, type BulletObservation } from "./resume-intelligence";
import type { CanonicalResumeDocument } from "./resume-foundation";

export const ELICITATION_ENGINE_VERSION = "1.0.0";

/** Why a bullet is worth asking about. */
export type ElicitationGap =
  /** Describes an outcome but never says how much it changed. */
  | "outcome_without_metric"
  /** Carries a bracketed placeholder a previous rewrite left behind. */
  | "unfilled_placeholder"
  /** Names an action with no outcome and no metric at all. */
  | "action_only";

export type ElicitationTarget = {
  bulletId: string;
  /** Section path, e.g. "experience[0]" — lets the UI scroll to the bullet. */
  path: string;
  text: string;
  gap: ElicitationGap;
  /** Shown to the candidate so the question never feels arbitrary. */
  reason: string;
  /** Higher is worth more. Drives ordering and the ask budget. */
  priority: number;
};

export type ElicitationQuestion = {
  bulletId: string;
  question: string;
  /** Concrete units to make the question answerable rather than open-ended. */
  examples: readonly string[];
  /**
   * Always offered. A candidate who does not know the number must have a way
   * out that does not end in a fabricated one.
   */
  escapeHatch: string;
};

export type GroundingResult =
  | { status: "grounded"; text: string; numbersUsed: readonly string[] }
  | { status: "rejected"; reason: string; inventedNumbers: readonly string[] }
  | { status: "no_answer"; reason: string };

/** Any number-like token, including currency, percentages and Indian units. */
const NUMBER_RE = /\d+(?:[.,]\d+)?\s*(?:%|percent|k\b|x\b|million|lakh|crore)?/gi;

const PLACEHOLDER_RE = /\[(?:x|n|number|metric|percentage|result)[^\]]*\]/i;

/** Answers that mean "I do not have this", in the forms people actually type. */
const NO_ANSWER_RE =
  /^\s*(?:no|none|nope|n\/?a|skip|idk|dunno|not sure|don'?t know|do not know|no idea|can'?t remember|cannot remember|unknown|nothing)\b/i;

function normalizeNumbers(value: string): string[] {
  return (value.match(NUMBER_RE) ?? [])
    .map((token) => token.replace(/\s+/g, "").toLowerCase())
    .filter(Boolean);
}

/** Bare digits, so "35%" in an answer licenses "35" in a rewrite. */
function numericCores(value: string): Set<string> {
  const cores = new Set<string>();
  for (const token of value.match(/\d+(?:[.,]\d+)?/g) ?? []) cores.add(token.replace(/,/g, ""));
  return cores;
}

function classify(observation: BulletObservation): ElicitationGap | null {
  if (PLACEHOLDER_RE.test(observation.bullet.text)) return "unfilled_placeholder";
  if (observation.metric) return null;
  if (observation.outcome) return "outcome_without_metric";
  if (observation.action) return "action_only";
  return null;
}

const REASONS: Record<ElicitationGap, string> = {
  unfilled_placeholder:
    "A previous rewrite left a placeholder here. It has to be filled in with a real number or removed before this goes to a recruiter.",
  outcome_without_metric:
    "This says something improved but not by how much, which is the difference between a claim and evidence.",
  action_only:
    "This describes what you did but not what changed because of it.",
};

// A placeholder is the most urgent: it is visibly unfinished. An outcome
// without a number is next, because the claim is already there and only needs
// quantifying. An action-only bullet needs the most work from the candidate.
const GAP_WEIGHT: Record<ElicitationGap, number> = {
  unfilled_placeholder: 100,
  outcome_without_metric: 60,
  action_only: 30,
};

/**
 * Bullets worth asking about, best first.
 *
 * Experience outranks projects: a recruiter reads it first, so a metric there
 * is worth more than the same metric further down.
 */
export function findElicitationTargets(
  document: CanonicalResumeDocument,
  options: { limit?: number } = {},
): ElicitationTarget[] {
  const targets: ElicitationTarget[] = [];
  for (const observation of allBullets(document)) {
    const gap = classify(observation);
    if (!gap) continue;
    const inExperience = observation.path.startsWith("experience");
    // Longer bullets describe more substantial work, so a number added there
    // carries more weight — but only mildly, and it is capped.
    const substance = Math.min(observation.words, 30) / 30;
    targets.push({
      bulletId: observation.bullet.id,
      path: observation.path,
      text: observation.bullet.text,
      gap,
      reason: REASONS[gap],
      priority: GAP_WEIGHT[gap] + (inExperience ? 20 : 0) + Math.round(substance * 10),
    });
  }
  targets.sort((left, right) => right.priority - left.priority || left.path.localeCompare(right.path));
  return typeof options.limit === "number" ? targets.slice(0, Math.max(0, options.limit)) : targets;
}

const UNIT_HINTS: { match: RegExp; examples: readonly string[] }[] = [
  { match: /\b(?:latency|response|load|speed|performance|slow|fast)\b/i, examples: ["milliseconds saved", "percent faster", "p95 before and after"] },
  { match: /\b(?:bug|error|crash|failure|defect|incident)\b/i, examples: ["errors per week before and after", "percent reduction", "incidents avoided"] },
  { match: /\b(?:user|customer|student|member|audience|traffic)\b/i, examples: ["people who used it", "monthly active users", "signups"] },
  { match: /\b(?:test|coverage|qa|automation)\b/i, examples: ["coverage percent before and after", "manual hours saved", "tests added"] },
  { match: /\b(?:deploy|release|ci|pipeline|build)\b/i, examples: ["deploys per week", "minutes per build", "time from commit to production"] },
  { match: /\b(?:revenue|cost|sales|budget|spend|price)\b/i, examples: ["rupees or dollars saved", "percent change", "monthly cost before and after"] },
  { match: /\b(?:api|request|throughput|query|transaction)\b/i, examples: ["requests per day", "queries per second", "records processed"] },
];

const DEFAULT_EXAMPLES = ["how many people it affected", "how much time or money it saved", "the before and after number"] as const;

/**
 * The question to put to the candidate.
 *
 * Templated rather than generated: the wording is formulaic, and a template is
 * free, instant, and testable. Sending this to a model would add cost and
 * latency to every turn for no gain the candidate can perceive.
 */
export function buildElicitationQuestion(target: ElicitationTarget): ElicitationQuestion {
  const hint = UNIT_HINTS.find((entry) => entry.match.test(target.text));
  const examples = hint?.examples ?? DEFAULT_EXAMPLES;
  const quoted = target.text.length > 120 ? `${target.text.slice(0, 117)}…` : target.text;

  const question =
    target.gap === "unfilled_placeholder"
      ? `This line still has a placeholder in it: "${quoted}" — what is the real number?`
      : target.gap === "outcome_without_metric"
        ? `You wrote: "${quoted}" — by how much did it change?`
        : `You wrote: "${quoted}" — what changed because of it?`;

  return {
    bulletId: target.bulletId,
    question,
    examples,
    escapeHatch: "If you do not know, say so and we will leave the number out rather than guess.",
  };
}

/**
 * Decide whether a proposed rewrite is licensed by what the candidate said.
 *
 * Strict on purpose. Every number in `proposedText` must appear in the
 * candidate's answer or in the original bullet. A model that adds "40%" to a
 * bullet the candidate never quantified is the one failure this product cannot
 * ship, and it is cheaper to reject a good rewrite than to let one through.
 */
export function groundElicitedAnswer(
  target: ElicitationTarget,
  answer: string,
  proposedText: string,
): GroundingResult {
  const trimmed = answer.trim();
  // The decision is numeric, not linguistic. Enumerating the ways people say
  // "I don't know" is a losing game — "I don't know", "no clue", "¯\_(ツ)_/¯",
  // another language — and every miss risks attributing a number to someone who
  // never gave one. If the answer contains no number, no metric can be grounded,
  // whatever it says. NO_ANSWER_RE only chooses the wording of the explanation.
  if (!trimmed || numericCores(trimmed).size === 0) {
    return {
      status: "no_answer",
      reason: !trimmed || NO_ANSWER_RE.test(trimmed)
        ? "The candidate does not have this number, so the bullet keeps its wording and no metric is added."
        : "The answer did not contain a number, so there is nothing to ground a metric in.",
    };
  }

  const licensed = numericCores(`${trimmed} ${target.text}`);
  const used = normalizeNumbers(proposedText);
  const invented = (proposedText.match(/\d+(?:[.,]\d+)?/g) ?? [])
    .map((token) => token.replace(/,/g, ""))
    .filter((token) => !licensed.has(token));

  if (invented.length) {
    return {
      status: "rejected",
      reason: "The rewrite contains a number the candidate never supplied.",
      inventedNumbers: [...new Set(invented)],
    };
  }

  if (PLACEHOLDER_RE.test(proposedText)) {
    return {
      status: "rejected",
      reason: "The rewrite still contains an unfilled placeholder.",
      inventedNumbers: [],
    };
  }

  return { status: "grounded", text: proposedText.trim(), numbersUsed: used };
}

export type ElicitationSession = {
  targets: readonly ElicitationTarget[];
  asked: number;
  budget: number;
  done: boolean;
};

/**
 * Open a bounded session.
 *
 * The budget exists because an interrogation is a worse experience than a
 * partial resume. Three questions is enough to move Impact and Evidence
 * materially without the candidate abandoning the flow.
 */
export function startElicitationSession(
  document: CanonicalResumeDocument,
  options: { budget?: number } = {},
): ElicitationSession {
  const budget = Math.max(1, Math.min(options.budget ?? 3, 8));
  const targets = findElicitationTargets(document, { limit: budget });
  return { targets, asked: 0, budget, done: targets.length === 0 };
}

/** The next question, or null when the session is finished. */
export function nextElicitationQuestion(session: ElicitationSession): ElicitationQuestion | null {
  if (session.done || session.asked >= session.budget || session.asked >= session.targets.length) return null;
  return buildElicitationQuestion(session.targets[session.asked]);
}

/** Advance the session. Answered or skipped both count against the budget. */
export function advanceElicitationSession(session: ElicitationSession): ElicitationSession {
  const asked = session.asked + 1;
  return { ...session, asked, done: asked >= session.budget || asked >= session.targets.length };
}
