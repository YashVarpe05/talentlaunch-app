import "server-only";
import {
  checkResumeCheckerDbReadiness,
  type ReadinessClient,
} from "./checker-db-readiness";
import { getSupabaseAdmin } from "./supabase/admin";

export type CheckerPersistenceStatus = {
  configured: boolean;
  available: boolean;
  warning: string | null;
  missingTables: string[];
  inaccessibleTables: string[];
  missingBuckets: string[];
  inaccessibleBuckets: string[];
};

const NOT_CONFIGURED_WARNING = "Saved checker history is not configured yet.";
const NOT_READY_WARNING =
  "Saved checker history is temporarily unavailable. Your current report still works, but drafts and report PDF paths will not persist.";

export async function getCheckerPersistenceStatus(): Promise<CheckerPersistenceStatus> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      configured: false,
      available: false,
      warning: NOT_CONFIGURED_WARNING,
      missingTables: [],
      inaccessibleTables: [],
      missingBuckets: [],
      inaccessibleBuckets: [],
    };
  }

  const readiness = await checkResumeCheckerDbReadiness(supabase as unknown as ReadinessClient);
  return {
    configured: true,
    available: readiness.ok,
    warning: readiness.ok ? null : NOT_READY_WARNING,
    missingTables: readiness.missingTables,
    inaccessibleTables: readiness.inaccessibleTables,
    missingBuckets: readiness.missingBuckets,
    inaccessibleBuckets: readiness.inaccessibleBuckets,
  };
}

export function unsavedCheckerHistoryWarning(): string {
  return NOT_READY_WARNING;
}
