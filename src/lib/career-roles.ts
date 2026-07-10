export const CAREER_TARGET_ROLES = [
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "AI Engineer",
  "Machine Learning Engineer",
  "Data Scientist",
  "DevOps Engineer",
  "Cloud Engineer",
  "Android Developer",
  "Cybersecurity Engineer",
  "Product Manager",
  "UI/UX Designer",
  "Research Engineer",
] as const;

export function normalizeCareerTargetRole(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (normalized.length < 2 || normalized.length > 80) return null;
  const known = CAREER_TARGET_ROLES.find((item) => item.toLowerCase() === normalized.toLowerCase());
  return known ?? normalized;
}
