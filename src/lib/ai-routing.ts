export type AiAdapter =
  | "openai_responses"
  | "openai_compatible"
  | "anthropic"
  | "gemini"
  | "custom";

export type AiRoutingMode =
  | "auto"
  | "manual"
  | "priority"
  | "cost"
  | "performance"
  | "latency"
  | "fallback";

export type AiAgent =
  | "resume"
  | "github"
  | "linkedin"
  | "job_description"
  | "career"
  | "template"
  | "project";

export type AiRoutingCandidate = {
  providerSlug: string;
  modelName: string;
  providerPriority: number;
  modelPriority: number;
  keyPriority: number;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  qualityScore: number;
  latencyScore: number;
};

export type AiErrorKind =
  | "authentication"
  | "rate_limit"
  | "quota"
  | "timeout"
  | "provider"
  | "network"
  | "invalid_request"
  | "unknown";

export type AiErrorClassification = {
  kind: AiErrorKind;
  retrySameCandidate: boolean;
};

function chainRank(candidate: AiRoutingCandidate, chain: string[]): number {
  const identifiers = [
    `${candidate.providerSlug}:${candidate.modelName}`,
    candidate.modelName,
    candidate.providerSlug,
  ];
  const index = chain.findIndex((entry) => identifiers.includes(entry));
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

function priorityScore(candidate: AiRoutingCandidate): number {
  return candidate.providerPriority * 1_000_000 + candidate.modelPriority * 1_000 + candidate.keyPriority;
}

export function sortAiCandidates<T extends AiRoutingCandidate>(
  candidates: T[],
  mode: AiRoutingMode,
  chain: string[] = [],
): T[] {
  const filtered = mode === "manual" && chain.length
    ? candidates.filter((candidate) => chainRank(candidate, chain) !== Number.MAX_SAFE_INTEGER)
    : candidates;

  return filtered
    .map((candidate, index) => ({ candidate, index }))
    .sort((left, right) => {
      const a = left.candidate;
      const b = right.candidate;
      if (chain.length) {
        const byChain = chainRank(a, chain) - chainRank(b, chain);
        if (byChain) return byChain;
      }
      if (mode === "cost") {
        const byCost =
          a.inputCostPerMillion + a.outputCostPerMillion -
          (b.inputCostPerMillion + b.outputCostPerMillion);
        if (byCost) return byCost;
      }
      if (mode === "performance") {
        const byQuality = b.qualityScore - a.qualityScore;
        if (byQuality) return byQuality;
      }
      if (mode === "latency") {
        const byLatency = b.latencyScore - a.latencyScore;
        if (byLatency) return byLatency;
      }
      if (mode === "auto") {
        const aScore = a.qualityScore * 2 + a.latencyScore;
        const bScore = b.qualityScore * 2 + b.latencyScore;
        if (aScore !== bScore) return bScore - aScore;
      }
      return priorityScore(a) - priorityScore(b) || left.index - right.index;
    })
    .map(({ candidate }) => candidate);
}

export function classifyAiError(status?: number, message = ""): AiErrorClassification {
  const lower = message.toLowerCase();
  if (status === 401 || status === 403 || /invalid api key|unauthorized|authentication/.test(lower)) {
    return { kind: "authentication", retrySameCandidate: false };
  }
  if (status === 429 || /rate.?limit/.test(lower)) {
    return { kind: "rate_limit", retrySameCandidate: true };
  }
  if (status === 402 || /quota|insufficient[_ ]quota|billing limit/.test(lower)) {
    return { kind: "quota", retrySameCandidate: false };
  }
  if (status === 408 || status === 504 || /timeout|timed out|aborterror/.test(lower)) {
    return { kind: "timeout", retrySameCandidate: true };
  }
  if (status && status >= 500) return { kind: "provider", retrySameCandidate: true };
  if (!status && /fetch failed|network|econn|socket|dns/.test(lower)) {
    return { kind: "network", retrySameCandidate: true };
  }
  if (status && status >= 400) return { kind: "invalid_request", retrySameCandidate: false };
  return { kind: "unknown", retrySameCandidate: false };
}

export function estimateAiCost(
  tokensIn: number,
  tokensOut: number,
  inputCostPerMillion: number,
  outputCostPerMillion: number,
): number {
  return (tokensIn * inputCostPerMillion + tokensOut * outputCostPerMillion) / 1_000_000;
}
