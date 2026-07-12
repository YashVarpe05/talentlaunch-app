export const INTERVIEW_TYPES = [
  "technical", "behavioral", "hr", "managerial", "system_design", "coding", "frontend", "backend",
  "ai_ml", "data_science", "cloud", "devops", "mobile", "cybersecurity", "product_management",
  "ui_ux", "research", "portfolio", "github_project", "resume", "company", "custom",
] as const;

export type InterviewType = (typeof INTERVIEW_TYPES)[number];
export type InterviewDifficulty = "auto" | "foundation" | "intermediate" | "advanced";
export type InterviewQuestionKind = "intro" | "technical" | "behavioral" | "role_fit" | "risk" | "coding" | "system_design" | "project" | "company" | "hr" | "managerial";
