import { apiLogError } from "./api-contract";
import { CareerMemoryError } from "./career-memory-service";
import { resumeProblem } from "./resume-api";

export function careerMemoryFailure(request: Request, error: unknown) {
  if (error instanceof CareerMemoryError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, "career_memory.request_failed", error);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Career Memory is temporarily unavailable.", true);
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  const value = await request.json().catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  return value.replace(/\s+/g, " ").trim().slice(0, max) || null;
}

export function cleanStrings(value: unknown, limit: number, max = 80): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => cleanText(item, max)).filter((item): item is string => Boolean(item)))].slice(0, limit);
}
