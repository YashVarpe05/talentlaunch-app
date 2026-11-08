export const JOB_SOURCE_KINDS = ["greenhouse", "lever", "ashby", "adzuna"] as const;

export type JobSourceKind = (typeof JOB_SOURCE_KINDS)[number];

export type JobSource = {
  id: string;
  kind: JobSourceKind;
  boardToken: string;
  companyName: string;
  country: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastStatus: "pending" | "ok" | "empty" | "failed";
  lastError: string | null;
  lastJobCount: number;
  consecutiveFailures: number;
  addedBy: string;
};

// One open role as published by an employer board, before skill extraction. Every field is
// bounded and plain text; HTML never leaves the adapter.
export type NormalizedJobPosting = {
  externalId: string;
  title: string;
  company: string;
  location: string | null;
  country: string | null;
  isRemote: boolean;
  employmentType: string | null;
  department: string | null;
  applyUrl: string;
  description: string;
  postedAt: string | null;
};

export const JOB_SOURCE_LABELS: Record<JobSourceKind, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  adzuna: "Adzuna",
};

export function isJobSourceKind(value: unknown): value is JobSourceKind {
  return typeof value === "string" && (JOB_SOURCE_KINDS as readonly string[]).includes(value);
}

export function isValidBoardToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(value);
}
