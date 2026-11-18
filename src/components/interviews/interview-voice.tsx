"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Mic, Phone, PhoneOff, RotateCcw, Send, Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, ProcessingState, Progress } from "@/components/ui/feedback";
import { pickSpeechVoice } from "@/lib/interview-voice";
import type { ResumeInterviewQuestion, ResumeInterviewSession } from "@/lib/resume-interview";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { useLiveInterview } from "@/lib/use-live-interview";
import { useVoiceRecorder } from "@/lib/use-voice-recorder";

export type AnswerMode = "text" | "voice" | "live";
type Envelope<T> = { data?: T; detail?: string; error?: string };

const MODES: Array<{ id: AnswerMode; label: string; icon: typeof Mic }> = [
  { id: "text", label: "Text", icon: Keyboard },
  { id: "voice", label: "Voice", icon: Mic },
  { id: "live", label: "Live call", icon: Phone },
];

/** Native radio group, so arrow keys, Tab, and screen readers work without custom key handling. */
export function AnswerModeSwitcher({ mode, onMode, liveEnabled, voiceEnabled = true, disabled }: { mode: AnswerMode; onMode: (mode: AnswerMode) => void; liveEnabled: boolean; voiceEnabled?: boolean; disabled?: boolean }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-3" data-testid="interview-answer-mode">
      <legend className="sr-only">Answer mode</legend>
      <span className="text-xs font-medium text-muted" aria-hidden="true">Answer by</span>
      <div className="inline-flex rounded-lg border border-ui bg-surface/40 p-1">
        {MODES.filter((item) => (item.id !== "live" || liveEnabled) && (item.id !== "voice" || voiceEnabled)).map((item) => {
          const Icon = item.icon;
          const checked = mode === item.id;
          return (
            <label
              key={item.id}
              className={`relative flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-brand/40 sm:min-h-9 ${checked ? "bg-brand/12 text-brand-light" : "text-muted hover:text-foreground"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="radio"
                name="interview-answer-mode"
                value={item.id}
                checked={checked}
                disabled={disabled}
                onChange={() => onMode(item.id)}
                className="sr-only"
              />
              <Icon className="h-4 w-4" aria-hidden="true" />
              {item.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function MicPermissionExplainer({ denied, live }: { denied?: boolean; live?: boolean }) {
  if (denied) {
    return (
      <Alert tone="warning" title="Microphone access is blocked">
        Allow the microphone for this site in your browser&apos;s address bar, then try again. You can keep practising with typed answers.
      </Alert>
    );
  }
  return (
    <Alert title="How voice practice uses your microphone">
      {live
        ? "The live call streams your voice to the AI interviewer only while the call is running. Captions show what was heard, and each answer is scored from its transcript."
        : "Your browser asks for the microphone when you start recording. The recording is transcribed once and then discarded; only the transcript is saved as your answer."}
    </Alert>
  );
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** Read text aloud with the browser's speech engine, preferring an Indian-English voice. */
export function useQuestionSpeech() {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  useEffect(() => {
    if (!supported) return;
    const load = () => setVoice(pickSpeechVoice(window.speechSynthesis.getVoices()));
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, [supported]);
  const speak = useCallback((text: string) => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? "en-IN";
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  }, [supported, voice]);
  const cancel = useCallback(() => {
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);
  return { supported, speak, cancel };
}

export function VoiceAnswer({ session, question, onSession }: { session: ResumeInterviewSession; question: ResumeInterviewQuestion; onSession: (session: ResumeInterviewSession) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const recorder = useVoiceRecorder();
  const speech = useQuestionSpeech();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { speak, cancel } = speech;

  useEffect(() => {
    speak(question.question);
    return cancel;
  }, [question.id, question.question, speak, cancel]);

  async function submit() {
    if (!recorder.recording) return;
    setBusy(true);
    setError(null);
    try {
      const url = `/api/v1/interviews/${session.id}/answer-audio?questionId=${encodeURIComponent(question.id)}&duration=${recorder.recording.durationSeconds}`;
      const response = await authenticatedFetch(url, {
        method: "POST",
        headers: { "Content-Type": recorder.recording.blob.type || "audio/webm" },
        body: recorder.recording.blob,
      });
      const payload = (await response.json().catch(() => ({}))) as Envelope<{ session: ResumeInterviewSession }>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "The voice answer could not be saved.");
      recorder.reset();
      onSession(payload.data.session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The voice answer could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const recording = recorder.state === "recording";
  return (
    <div className="mt-6 space-y-4" data-testid="interview-voice-answer">
      <MicPermissionExplainer denied={recorder.state === "denied"} />
      {recorder.state === "unsupported" && (
        <Alert tone="warning" title="Recording is not supported here">This browser cannot record audio. Switch to Text to answer.</Alert>
      )}
      {error && <Alert tone="danger" title="Voice answer failed">{error}</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        {speech.supported && (
          <Button variant="ghost" size="sm" onClick={() => speak(question.question)} disabled={busy}>
            <Volume2 className="h-4 w-4" /> Replay question
          </Button>
        )}
        {recording ? (
          <Button variant="danger" onClick={recorder.stop}>
            <Square className="h-4 w-4" /> Stop recording
          </Button>
        ) : (
          <Button
            variant={recorder.recording ? "secondary" : "primary"}
            onClick={() => { cancel(); void recorder.start(); }}
            disabled={busy || recorder.state === "requesting"}
            pending={recorder.state === "requesting"}
            pendingLabel="Waiting for microphone"
          >
            {recorder.recording ? <RotateCcw className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {recorder.recording ? "Record again" : "Start recording"}
          </Button>
        )}
        {recorder.recording && !recording && (
          <Button variant="primary" onClick={submit} disabled={busy} pending={busy} pendingLabel="Transcribing and scoring">
            <Send className="h-4 w-4" /> Submit spoken answer
          </Button>
        )}
      </div>
      <div aria-live="polite" className="text-xs tabular-nums text-subtle">
        {recording && <span>Recording {formatClock(recorder.seconds)} of {formatClock(recorder.maxSeconds)}</span>}
        {!recording && recorder.recording && (
          <span>
            Recorded {formatClock(recorder.recording.durationSeconds)}.{recorder.recording.truncated ? " The recording reached the limit and was stopped." : ""} Submit it or record again.
          </span>
        )}
      </div>
      {recording && <Progress value={Math.round((recorder.seconds / recorder.maxSeconds) * 100)} ariaLabel="Recording time used" />}
      {busy && <ProcessingState title="Transcribing your answer" description="Turning your recording into text, then scoring it like a typed answer." />}
    </div>
  );
}

export function LiveCall({ session, onSession, onReview, onFinish, finishing }: {
  session: ResumeInterviewSession;
  onSession: (session: ResumeInterviewSession) => void;
  onReview: () => void;
  onFinish: () => void;
  finishing: boolean;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const submitAnswer = useCallback(async (questionId: string, answer: string) => {
    const response = await authenticatedFetch(`/api/v1/interviews/${session.id}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionId, answer }),
    });
    const payload = (await response.json().catch(() => ({}))) as Envelope<ResumeInterviewSession>;
    if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Answer could not be saved.");
    onSession(payload.data);
  }, [authenticatedFetch, onSession, session.id]);
  const call = useLiveInterview({ sessionId: session.id, questionIds: session.questions.map((item) => item.id), authenticatedFetch, submitAnswer });
  const captionsRef = useRef<HTMLOListElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const list = captionsRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [call.captions]);
  useEffect(() => {
    if (call.state === "ended") summaryRef.current?.focus();
  }, [call.state]);

  const active = call.state === "connecting" || call.state === "live" || call.state === "ending";
  const current = session.questions[call.questionIndex];

  return (
    <section className="rounded-lg border border-ui bg-surface/60 p-5 sm:p-6" aria-labelledby="live-call-heading" data-testid="interview-live-call">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 id="live-call-heading" className="text-lg font-semibold">Live mock interview</h4>
          <p className="mt-1 text-xs text-muted">
            The interviewer asks your {session.questions.length} planned questions with natural follow-ups. Answers are scored after each question.
          </p>
        </div>
        {call.state === "live" && (
          <p className="font-mono text-sm tabular-nums text-foreground" aria-label={`${formatClock(call.secondsLeft)} left in this call`}>
            {formatClock(call.secondsLeft)} left
          </p>
        )}
      </div>

      {!active && call.state !== "ended" && <div className="mt-5"><MicPermissionExplainer live denied={call.state === "denied"} /></div>}
      {call.error && <Alert className="mt-4" tone="danger" title="Live call problem">{call.error}</Alert>}

      {call.state === "ended" && call.summary ? (
        <div className="mt-5 space-y-4" data-testid="interview-live-summary">
          <h5 ref={summaryRef} tabIndex={-1} className="font-semibold outline-none">Call summary</h5>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-muted">Call length</dt><dd className="mt-1 font-medium tabular-nums">{formatClock(call.summary.durationSeconds)}</dd></div>
            <div><dt className="text-xs text-muted">Answers scored</dt><dd className="mt-1 font-medium tabular-nums">{call.summary.submitted.length}</dd></div>
            <div><dt className="text-xs text-muted">Minutes counted today</dt><dd className="mt-1 font-medium tabular-nums">{call.summary.usedMinutes ?? "Pending"}</dd></div>
          </dl>
          {call.summary.skipped.length > 0 && (
            <Alert tone="warning" title="Some answers were not scored">
              {call.summary.skipped.length} answer{call.summary.skipped.length === 1 ? " was" : "s were"} too short or could not be saved. You can answer them by text or voice.
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onReview}>Review answers and feedback</Button>
            <Button variant="primary" onClick={onFinish} disabled={finishing || session.answers.length === 0} pending={finishing} pendingLabel="Building report">Finish interview</Button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {active ? (
            <Button variant="danger" onClick={() => void call.end()} disabled={call.state === "ending"} pending={call.state === "ending"} pendingLabel="Ending call">
              <PhoneOff className="h-4 w-4" /> End call
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void call.start()}>
              <Phone className="h-4 w-4" /> Start live call
            </Button>
          )}
          {call.state === "connecting" && <span className="text-xs text-muted" role="status">Connecting to the interviewer…</span>}
          {call.state === "live" && current && (
            <span className="text-xs text-muted" role="status">Question {call.questionIndex + 1} of {session.questions.length}: {current.topic ?? "planned question"}</span>
          )}
        </div>
      )}

      {(active || call.captions.length > 0) && call.state !== "ended" && (
        <div className="mt-5">
          <h5 className="text-xs font-medium text-muted" id="live-captions-heading">Live captions</h5>
          <ol
            ref={captionsRef}
            className="mt-2 max-h-72 space-y-2 overflow-y-auto rounded-lg border border-ui bg-surface/40 p-3 text-sm"
            aria-labelledby="live-captions-heading"
            aria-live="polite"
            aria-relevant="additions"
            data-testid="interview-live-captions"
          >
            {call.captions.length === 0 && <li className="text-xs text-subtle">Captions appear here when the interviewer starts speaking.</li>}
            {call.captions.map((caption) => (
              <li key={caption.id} className={caption.final ? "" : "text-muted"}>
                <span className="font-medium text-foreground">{caption.speaker === "interviewer" ? "Interviewer" : "You"}:</span> {caption.text}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
