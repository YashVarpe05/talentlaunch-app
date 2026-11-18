import "server-only";

import { randomUUID } from "node:crypto";
import { getIntegrationRuntimeConfig } from "./admin-config";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { canStartRealtimeCall, canTranscribeAudio, createRealtimeCall, hangupRealtimeCall, recordRealtimeCallUsage, transcribeAudio } from "./ai-orchestrator";
import { resolveRegisteredPrompt } from "./ai-prompt-registry";
import { apiData, apiLogError, apiProblem, ApiError, isApiUuid, readApiJson } from "./api-contract";
import {
  buildLiveInterviewerInstructions,
  LIVE_CALL_LIMITS,
  LIVE_INTERVIEW_TOOLS,
  liveMinuteGrant,
  liveMinutesUsed,
  normalizeAudioType,
  transcriptToAnswer,
  VOICE_ANSWER_LIMITS,
} from "./interview-voice";
import { answerResumeInterviewQuestion, getResumeInterviewSession, ResumeInterviewError } from "./resume-interview";
import { getSupabaseAdmin } from "./supabase/admin";
import { countUsageSince, enforceFixedWindowLimit, releaseUsageUnits, reserveUsageUnits, startOfUtcDay } from "./usage";

type Access = { userId: string; response?: never } | { response: Response; userId?: never };
type RouteContext = { params: Promise<{ sessionId: string }> };

/** Route dependencies. The routes pass the real access gate; tests pass a stub. */
export type VoiceRouteDeps = { requireAccess: (request: Request) => Promise<Access> };

export type LiveCallConfig = {
  enabled: boolean;
  provider: "openai" | "gemini";
  model: string;
  voice: string;
  dailyMinutes: number;
  costPerMinute: number;
};

const LIVE_FEATURE = "interview_live";
const MAX_SDP_CHARS = 20_000;

/**
 * Live calls need two switches: the deployment flag INTERVIEW_LIVE_ENABLED
 * (an operator decision) and an admin configuration that has not turned them
 * off. Only the OpenAI adapter is implemented; "gemini" is accepted by the
 * admin form but reports live calls as unavailable until its adapter exists.
 */
export async function getLiveCallConfig(): Promise<LiveCallConfig> {
  const config = await getIntegrationRuntimeConfig("interview_voice");
  const provider = config.live_provider === "gemini" ? "gemini" : "openai";
  const dailyMinutes = Number(config.live_daily_minutes);
  const costPerMinute = Number(config.live_cost_per_minute);
  return {
    enabled: process.env.INTERVIEW_LIVE_ENABLED === "true" && config.live_enabled !== "false" && provider === "openai" && await canStartRealtimeCall(LIVE_FEATURE),
    provider,
    model: config.live_model || "gpt-realtime-mini",
    voice: config.live_voice || "marin",
    dailyMinutes: Number.isInteger(dailyMinutes) && dailyMinutes > 0 ? Math.min(240, dailyMinutes) : LIVE_CALL_LIMITS.defaultDailyMinutes,
    costPerMinute: Number.isFinite(costPerMinute) && costPerMinute >= 0 ? costPerMinute : 0.06,
  };
}

/** Whether voice answers can be transcribed right now; the interview page hides the option otherwise. */
export async function isVoiceAnswerAvailable(): Promise<boolean> {
  // Browser tests mock the upload route and run without provider keys.
  if (isLocalPlaywrightRuntime()) return true;
  return canTranscribeAudio("interview_voice");
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The recording is larger than its length allows.");
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The recording is larger than its length allows.");
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function interviewFailure(request: Request, error: unknown, event: string, detail: string): Response {
  if (error instanceof ApiError) throw error;
  if (error instanceof ResumeInterviewError) return apiProblem(request, error.status, "INTERVIEW_ERROR", error.message, error.status >= 500);
  apiLogError(request, event, error);
  return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", detail, true);
}

/**
 * POST /api/v1/interviews/[sessionId]/answer-audio?questionId=…&duration=…
 * The body is the raw recording. It is transcribed in memory, never stored,
 * and the transcript goes through the same scoring as a typed answer.
 */
export function createAnswerAudioHandler(deps: VoiceRouteDeps) {
  return async function POST(request: Request, context: RouteContext): Promise<Response> {
    const access = await deps.requireAccess(request);
    if (access.response) return access.response;
    const { sessionId } = await context.params;
    if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
    const url = new URL(request.url);
    const questionId = url.searchParams.get("questionId")?.trim() ?? "";
    const duration = Number(url.searchParams.get("duration"));
    if (questionId.length < 2 || questionId.length > 120) return apiProblem(request, 422, "VALIDATION_FAILED", "A question is required.");
    if (!Number.isFinite(duration) || duration <= 0 || duration > VOICE_ANSWER_LIMITS.maxSeconds + 5) {
      return apiProblem(request, 422, "VALIDATION_FAILED", "Recordings can be at most 3 minutes long.");
    }
    const audioType = normalizeAudioType(request.headers.get("content-type"));
    if (!audioType) return apiProblem(request, 415, "UNSUPPORTED_MEDIA_TYPE", "Send the recording as WebM, Ogg, MP4, MP3, or WAV audio.");
    const limited = await enforceFixedWindowLimit(access.userId, "interview_voice_answer", 60, 3_600);
    if (limited) return limited;

    try {
      const session = await getResumeInterviewSession(access.userId, sessionId);
      if (!session) return apiProblem(request, 404, "NOT_FOUND", "Interview session not found.");
      if (session.status === "completed") return apiProblem(request, 409, "INTERVIEW_ERROR", "This interview session is already completed.");
      const question = session.questions.find((item) => item.id === questionId);
      if (!question) return apiProblem(request, 400, "VALIDATION_FAILED", "Question not found in this session.");
      const maxBytes = Math.min(VOICE_ANSWER_LIMITS.maxBytes, Math.ceil((duration + 5) * VOICE_ANSWER_LIMITS.maxBytesPerSecond));
      const audio = await readBoundedBody(request, maxBytes);
      if (!audio.byteLength) return apiProblem(request, 422, "VALIDATION_FAILED", "The recording is empty.");

      let transcript: string;
      try {
        transcript = (await transcribeAudio({
          audio: new Blob([audio as BlobPart], { type: audioType }),
          durationSeconds: Math.min(duration, VOICE_ANSWER_LIMITS.maxSeconds),
          feature: "interview_voice",
          userId: access.userId,
          language: "en",
          vocabularyHint: question.question,
        })).text;
      } catch (error) {
        apiLogError(request, "interview_voice.transcription_failed", error);
        return apiProblem(request, 503, "TRANSCRIPTION_UNAVAILABLE", "Voice answers are unavailable right now. Type your answer instead.", true);
      }
      const answer = transcriptToAnswer(transcript);
      if (!answer.ok) return apiProblem(request, 422, "TRANSCRIPT_TOO_SHORT", "We could not hear enough of an answer. Try again closer to the microphone.");
      const updated = await answerResumeInterviewQuestion({ userId: access.userId, sessionId, questionId, answer: answer.answer });
      return apiData(request, { session: updated, transcript: answer.answer, truncated: answer.truncated });
    } catch (error) {
      return interviewFailure(request, error, "interview_voice.answer_failed", "The voice answer could not be saved.");
    }
  };
}

type LiveCallRecord = {
  liveCallId: string;
  sessionId: string;
  callId: string | null;
  credentialRef: string;
  logId: string | null;
  grantedMinutes: number;
  startedAt: string;
  createdAt: string;
};

type AuditWrite = "written" | "duplicate" | "failed";

async function recordLiveAudit(userId: string, sessionId: string, action: "live.started" | "live.ended", details: Record<string, unknown>): Promise<AuditWrite> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return "failed";
  const { error } = await supabase.from("interview_audit_log").insert({ user_id: userId, session_id: sessionId, action, details });
  if (!error) return "written";
  // The unique index on live.ended per liveCallId makes ending a call a claim.
  if (error.code === "23505") return "duplicate";
  console.error("[interview-voice] audit insert failed", { action, code: error.code ?? "unknown" });
  return "failed";
}

async function openLiveCalls(userId: string, liveCallId?: string): Promise<{ started: LiveCallRecord[]; endedIds: Set<string> }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { started: [], endedIds: new Set() };
  let query = supabase
    .from("interview_audit_log")
    .select("action, session_id, details, created_at")
    .eq("user_id", userId)
    .in("action", ["live.started", "live.ended"])
    .gte("created_at", new Date(Date.now() - 2 * 3_600_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(50);
  if (liveCallId) query = query.filter("details->>liveCallId", "eq", liveCallId);
  const { data, error } = await query;
  if (error) throw new Error("Live call records could not be read.");
  const started: LiveCallRecord[] = [];
  const endedIds = new Set<string>();
  for (const row of data ?? []) {
    const details = (row.details ?? {}) as Record<string, unknown>;
    const id = typeof details.liveCallId === "string" ? details.liveCallId : "";
    if (!id) continue;
    if (row.action === "live.ended") endedIds.add(id);
    else started.push({
      liveCallId: id,
      sessionId: String(row.session_id),
      callId: typeof details.callId === "string" ? details.callId : null,
      credentialRef: typeof details.credentialRef === "string" ? details.credentialRef : "",
      logId: typeof details.logId === "string" ? details.logId : null,
      grantedMinutes: Number(details.grantedMinutes) || 0,
      startedAt: typeof details.startedAt === "string" ? details.startedAt : new Date().toISOString(),
      createdAt: String(row.created_at ?? ""),
    });
  }
  return { started, endedIds };
}

/**
 * Close one live call: hang it up at the provider, claim the end record, and
 * only then return reserved minutes that were not used and record the measured
 * cost. Minutes are refunded only after a confirmed hangup, so a client that
 * keeps the call open cannot get them back, and only by the request that wins
 * the end claim, so concurrent ends cannot refund twice.
 */
async function closeLiveCall(userId: string, call: LiveCallRecord, config: LiveCallConfig, reason: "ended" | "superseded" | "conflict") {
  const now = Date.now();
  const startedAtMs = Date.parse(call.startedAt);
  const usedMinutes = liveMinutesUsed(startedAtMs, now, call.grantedMinutes);
  const hungUp = call.callId ? await hangupRealtimeCall(LIVE_FEATURE, call.callId, call.credentialRef) : false;
  const refundable = hungUp && reason !== "superseded" ? Math.max(0, call.grantedMinutes - usedMinutes) : 0;
  const claim = await recordLiveAudit(userId, call.sessionId, "live.ended", { liveCallId: call.liveCallId, reason, usedMinutes, refundedMinutes: refundable, hungUp, endedAt: new Date(now).toISOString() });
  if (claim !== "written") return { usedMinutes, refundedMinutes: 0, alreadyEnded: claim === "duplicate" };
  if (refundable) await releaseUsageUnits(userId, "interview_live", refundable, startOfUtcDay());
  await recordRealtimeCallUsage(call.logId, now - startedAtMs, usedMinutes * config.costPerMinute);
  return { usedMinutes, refundedMinutes: refundable, alreadyEnded: false };
}

/**
 * Starts are not serialised, so two concurrent starts can both pass the
 * supersede step. After writing its own start record, each request looks
 * again; only the earliest open call survives and later ones end themselves.
 */
async function losesStartRace(userId: string, liveCallId: string): Promise<boolean> {
  const records = await openLiveCalls(userId);
  const open = records.started
    .filter((item) => !records.endedIds.has(item.liveCallId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.liveCallId.localeCompare(b.liveCallId));
  return open.length > 1 && open[0].liveCallId !== liveCallId;
}

/** POST starts a live call from the browser's SDP offer; DELETE ends it. */
export function createLiveSessionHandlers(deps: VoiceRouteDeps) {
  async function POST(request: Request, context: RouteContext): Promise<Response> {
    const access = await deps.requireAccess(request);
    if (access.response) return access.response;
    const { sessionId } = await context.params;
    if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
    const config = await getLiveCallConfig();
    if (!config.enabled) return apiProblem(request, 403, "FEATURE_DISABLED", "Live interview calls are not enabled.");
    const body = await readApiJson(request, 32_768);
    const sdpOffer = typeof body.sdp === "string" ? body.sdp : "";
    if (!sdpOffer.startsWith("v=0") || sdpOffer.length > MAX_SDP_CHARS) return apiProblem(request, 422, "VALIDATION_FAILED", "A WebRTC offer is required.");
    const limited = await enforceFixedWindowLimit(access.userId, "interview_live_start", 6, 86_400);
    if (limited) return limited;

    const windowStart = startOfUtcDay();
    let reserved = 0;
    try {
      const session = await getResumeInterviewSession(access.userId, sessionId);
      if (!session) return apiProblem(request, 404, "NOT_FOUND", "Interview session not found.");
      if (session.status === "completed") return apiProblem(request, 409, "INTERVIEW_ERROR", "This interview session is already completed.");
      if (!session.questions.length) return apiProblem(request, 422, "VALIDATION_FAILED", "This session has no questions.");

      const previous = await openLiveCalls(access.userId);
      for (const call of previous.started.filter((item) => !previous.endedIds.has(item.liveCallId))) {
        await closeLiveCall(access.userId, call, config, "superseded");
      }

      const used = await countUsageSince(access.userId, "interview_live", windowStart);
      if (used === null) return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Live call minutes could not be checked.", true);
      const grant = liveMinuteGrant({ usedMinutes: used, dailyMinutes: config.dailyMinutes });
      if (!grant) return apiProblem(request, 429, "RATE_LIMITED", `You have used today's ${config.dailyMinutes} live-call minutes. Voice and text practice are still available.`);
      reserved = await reserveUsageUnits(access.userId, "interview_live", grant, config.dailyMinutes, windowStart);
      if (reserved < LIVE_CALL_LIMITS.minimumGrantMinutes) {
        if (reserved) await releaseUsageUnits(access.userId, "interview_live", reserved, windowStart);
        reserved = 0;
        return apiProblem(request, 429, "RATE_LIMITED", "Not enough live-call minutes are left today.");
      }

      const [interviewer, followUp] = await Promise.all([
        resolveRegisteredPrompt("interview.live_interviewer", access.userId),
        resolveRegisteredPrompt("interview.voice_followup", access.userId),
      ]);
      const instructions = buildLiveInterviewerInstructions({ interviewerSystem: interviewer.system, followUpSystem: followUp.system, session, grantedMinutes: reserved });
      let call;
      try {
        call = await createRealtimeCall({
          feature: LIVE_FEATURE,
          userId: access.userId,
          model: config.model,
          sdpOffer,
          session: {
            instructions,
            output_modalities: ["audio"],
            max_output_tokens: 1_024,
            tools: LIVE_INTERVIEW_TOOLS,
            tool_choice: "auto",
            audio: {
              input: {
                transcription: { model: "gpt-4o-mini-transcribe", language: "en" },
                turn_detection: { type: "semantic_vad", eagerness: "low", create_response: true, interrupt_response: true },
                noise_reduction: { type: "near_field" },
              },
              output: { voice: config.voice },
            },
          },
        });
      } catch (error) {
        apiLogError(request, "interview_live.start_failed", error);
        await releaseUsageUnits(access.userId, "interview_live", reserved, windowStart);
        reserved = 0;
        return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The live call could not be started. Try voice answers instead.", true);
      }

      const liveCallId = randomUUID();
      const startedAt = new Date().toISOString();
      const audited = await recordLiveAudit(access.userId, sessionId, "live.started", {
        liveCallId,
        provider: call.provider,
        model: call.model,
        grantedMinutes: reserved,
        callId: call.callId,
        credentialRef: call.credentialRef,
        logId: call.logId,
        startedAt,
      });
      if (audited !== "written") {
        // Without the start record the call could not be ended, refunded, or
        // audited, so it must not run.
        if (call.callId) await hangupRealtimeCall(LIVE_FEATURE, call.callId, call.credentialRef);
        await releaseUsageUnits(access.userId, "interview_live", reserved, windowStart);
        reserved = 0;
        return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Live calls are unavailable until the latest database update is applied.", true);
      }
      if (await losesStartRace(access.userId, liveCallId)) {
        const grantedMinutes = reserved;
        reserved = 0;
        await closeLiveCall(access.userId, { liveCallId, sessionId, callId: call.callId, credentialRef: call.credentialRef, logId: call.logId, grantedMinutes, startedAt, createdAt: startedAt }, config, "conflict");
        return apiProblem(request, 409, "CONFLICT", "Another live call is already starting. Try again in a moment.");
      }
      return apiData(request, {
        liveCallId,
        sdpAnswer: call.sdpAnswer,
        grantedMinutes: reserved,
        endsAt: new Date(Date.parse(startedAt) + reserved * 60_000).toISOString(),
      }, 201);
    } catch (error) {
      if (reserved) await releaseUsageUnits(access.userId, "interview_live", reserved, windowStart).catch(() => undefined);
      return interviewFailure(request, error, "interview_live.start_failed", "The live call could not be started.");
    }
  }

  async function DELETE(request: Request, context: RouteContext): Promise<Response> {
    const access = await deps.requireAccess(request);
    if (access.response) return access.response;
    const { sessionId } = await context.params;
    if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
    const body = await readApiJson(request, 1_024);
    const liveCallId = typeof body.liveCallId === "string" ? body.liveCallId : "";
    if (!isApiUuid(liveCallId)) return apiProblem(request, 422, "VALIDATION_FAILED", "A live call ID is required.");
    try {
      const config = await getLiveCallConfig();
      const records = await openLiveCalls(access.userId, liveCallId);
      const call = records.started.find((item) => item.liveCallId === liveCallId && item.sessionId === sessionId);
      if (!call) return apiProblem(request, 404, "NOT_FOUND", "Live call not found.");
      if (records.endedIds.has(liveCallId)) return apiData(request, { liveCallId, alreadyEnded: true });
      const result = await closeLiveCall(access.userId, call, config, "ended");
      return apiData(request, { liveCallId, grantedMinutes: call.grantedMinutes, ...result });
    } catch (error) {
      return interviewFailure(request, error, "interview_live.end_failed", "The live call could not be ended cleanly.");
    }
  }

  return { POST, DELETE };
}
