import { withApiContract } from "@/lib/api-contract";
import { requireInterviewApiAccess } from "@/lib/interview-access";
import { createAnswerAudioHandler } from "@/lib/interview-voice-service";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = withApiContract(createAnswerAudioHandler({ requireAccess: requireInterviewApiAccess }));
