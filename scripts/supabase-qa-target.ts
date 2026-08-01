export const TALENTLAUNCH_PRODUCTION_SUPABASE_PROJECT_REF = "mbxgcncckytllkmjycpw";

const SUPABASE_PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/;

export function supabaseProjectRef(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("SUPABASE_URL must be a canonical https://<project-ref>.supabase.co URL.");
  }

  const match = /^([a-z0-9]{20})\.supabase\.co$/i.exec(parsed.hostname);
  const hasCanonicalPath = parsed.pathname === "/";
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    parsed.search ||
    parsed.hash ||
    !hasCanonicalPath ||
    !match
  ) {
    throw new Error("SUPABASE_URL must be a canonical https://<project-ref>.supabase.co URL.");
  }

  return match[1].toLowerCase();
}

export function assertSupabaseQaTarget(url: string, expectedProjectRef: string | undefined): string {
  const expected = expectedProjectRef?.trim().toLowerCase();
  if (!expected || !SUPABASE_PROJECT_REF_PATTERN.test(expected)) {
    throw new Error(
      "SUPABASE_QA_PROJECT_REF must be an explicit 20-character non-production project ref.",
    );
  }

  const actual = supabaseProjectRef(url);
  if (actual === TALENTLAUNCH_PRODUCTION_SUPABASE_PROJECT_REF) {
    throw new Error(
      `Live QA is blocked for the production Supabase project ${TALENTLAUNCH_PRODUCTION_SUPABASE_PROJECT_REF}.`,
    );
  }
  if (actual !== expected) {
    throw new Error(
      `Supabase QA target mismatch: SUPABASE_URL resolves to ${actual}, expected ${expected}.`,
    );
  }

  return actual;
}
