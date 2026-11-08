import "server-only";

import { assertSafeOutboundUrl } from "../network-security";
import { parseAdzunaResults, parseAshbyJobs, parseGreenhouseJobs, parseLeverPostings } from "./parsers";
import type { JobSource, NormalizedJobPosting } from "./types";

const FETCH_TIMEOUT_MS = 20_000;
const MAX_RESPONSE_BYTES = 16_000_000;
const USER_AGENT = "TalentLaunch-Job-Feed/1.0 (+https://dorklab.tech)";
const BOARD_HOSTS = new Set(["boards-api.greenhouse.io", "api.lever.co", "api.ashbyhq.com", "api.adzuna.com"]);

export class JobSourceFetchError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
    this.name = "JobSourceFetchError";
  }
}

// Adzuna's free key is evaluation-only. Commercial display needs a signed licence, so the adapter
// stays off until an operator confirms one with ADZUNA_LICENSED=true.
export function adzunaConfigured(): boolean {
  return Boolean(process.env.ADZUNA_APP_ID?.trim() && process.env.ADZUNA_APP_KEY?.trim() && process.env.ADZUNA_LICENSED === "true");
}

export function jobSourceUrl(source: Pick<JobSource, "kind" | "boardToken">): string {
  const token = encodeURIComponent(source.boardToken);
  switch (source.kind) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`;
    case "lever":
      return `https://api.lever.co/v0/postings/${token}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${token}`;
    case "adzuna": {
      const params = new URLSearchParams({
        app_id: process.env.ADZUNA_APP_ID?.trim() ?? "",
        app_key: process.env.ADZUNA_APP_KEY?.trim() ?? "",
        what: source.boardToken.replace(/[-_.]+/g, " "),
        results_per_page: "50",
        max_days_old: "30",
        "content-type": "application/json",
      });
      return `https://api.adzuna.com/v1/api/jobs/in/search/1?${params}`;
    }
  }
}

export async function fetchJobSourcePostings(source: JobSource): Promise<NormalizedJobPosting[]> {
  if (source.kind === "adzuna" && !adzunaConfigured()) {
    throw new JobSourceFetchError("Adzuna is not licensed for this deployment.", false);
  }
  const payload = await fetchBoardJson(jobSourceUrl(source));
  switch (source.kind) {
    case "greenhouse":
      return parseGreenhouseJobs(payload, source);
    case "lever":
      return parseLeverPostings(payload, source);
    case "ashby":
      return parseAshbyJobs(payload, source);
    case "adzuna":
      return parseAdzunaResults(payload);
  }
}

async function fetchBoardJson(rawUrl: string): Promise<unknown> {
  const url = await assertSafeOutboundUrl(rawUrl);
  if (!BOARD_HOSTS.has(url.hostname)) throw new JobSourceFetchError("The job source host is not allowed.", false);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    throw new JobSourceFetchError("The job board did not respond.", true);
  }
  if (response.status === 404) throw new JobSourceFetchError("The job board was not found. Check the board token.", false);
  if (response.status === 429 || response.status >= 500) throw new JobSourceFetchError(`The job board returned HTTP ${response.status}.`, true);
  if (!response.ok) throw new JobSourceFetchError(`The job board returned HTTP ${response.status}.`, false);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) throw new JobSourceFetchError("The job board response is too large.", false);
  const text = await readBoundedText(response);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new JobSourceFetchError("The job board returned invalid JSON.", true);
  }
}

async function readBoundedText(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new JobSourceFetchError("The job board response is too large.", false);
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}
