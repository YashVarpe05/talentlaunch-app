import { withApiContract } from "@/lib/api-contract";
import { requireInterviewApiAccess } from "@/lib/interview-access";
import { createLiveSessionHandlers } from "@/lib/interview-voice-service";

export const runtime = "nodejs";
export const maxDuration = 30;

const handlers = createLiveSessionHandlers({ requireAccess: requireInterviewApiAccess });

export const POST = withApiContract(handlers.POST);
export const DELETE = withApiContract(handlers.DELETE);
