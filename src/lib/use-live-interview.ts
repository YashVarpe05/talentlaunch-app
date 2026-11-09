"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { transcriptToAnswer } from "./interview-voice";
import type { AuthenticatedFetch } from "./use-authenticated-fetch";

export type LiveCallState = "idle" | "connecting" | "live" | "ending" | "ended" | "denied" | "error";
export type LiveCaption = { id: string; speaker: "interviewer" | "candidate"; text: string; final: boolean };
export type LiveCallSummary = { durationSeconds: number; submitted: string[]; skipped: string[]; usedMinutes: number | null };

type Envelope<T> = { data?: T; detail?: string; error?: string };
type StartResponse = { liveCallId: string; sdpAnswer: string; grantedMinutes: number; endsAt: string };
type RealtimeEvent = { type?: string; item_id?: string; response_id?: string; delta?: string; transcript?: string; name?: string; call_id?: string; arguments?: string; error?: { message?: string } };

const MAX_CAPTIONS = 60;

/**
 * Run one live interview call over WebRTC. The server starts the call and
 * holds the provider key; the browser only exchanges SDP with our API. Every
 * finished candidate turn is buffered under the current planned question and
 * posted to the normal answer route when the interviewer moves on, so a live
 * answer is scored exactly like a typed one.
 */
export function useLiveInterview(input: {
  sessionId: string;
  questionIds: string[];
  authenticatedFetch: AuthenticatedFetch;
  submitAnswer: (questionId: string, answer: string) => Promise<void>;
}) {
  const [state, setState] = useState<LiveCallState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [captions, setCaptions] = useState<LiveCaption[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [summary, setSummary] = useState<LiveCallSummary | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const liveCallIdRef = useRef<string | null>(null);
  const startedAtRef = useRef(0);
  const currentRef = useRef(0);
  const buffersRef = useRef<Map<number, string[]>>(new Map());
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const submittedRef = useRef<string[]>([]);
  const skippedRef = useRef<string[]>([]);
  const endingRef = useRef(false);
  const inputRef = useRef(input);
  useEffect(() => {
    inputRef.current = input;
  });

  const upsertCaption = useCallback((caption: LiveCaption, append: boolean) => {
    setCaptions((current) => {
      const index = current.findIndex((item) => item.id === caption.id);
      if (index === -1) return [...current, caption].slice(-MAX_CAPTIONS);
      const next = [...current];
      next[index] = { ...caption, text: append ? `${current[index].text}${caption.text}` : caption.text };
      return next;
    });
  }, []);

  const flush = useCallback((index: number) => {
    const parts = buffersRef.current.get(index);
    buffersRef.current.delete(index);
    const questionId = inputRef.current.questionIds[index];
    if (!questionId || !parts?.length) return;
    const answer = transcriptToAnswer(parts.join(" "));
    if (!answer.ok) {
      skippedRef.current.push(questionId);
      return;
    }
    queueRef.current = queueRef.current.then(() => inputRef.current.submitAnswer(questionId, answer.answer)).then(
      () => { submittedRef.current.push(questionId); },
      () => { skippedRef.current.push(questionId); },
    );
  }, []);

  const send = useCallback((event: Record<string, unknown>) => {
    const channel = channelRef.current;
    if (channel?.readyState === "open") channel.send(JSON.stringify(event));
  }, []);

  const teardown = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    channelRef.current?.close();
    channelRef.current = null;
    pcRef.current?.getSenders().forEach((sender) => sender.track?.stop());
    pcRef.current?.close();
    pcRef.current = null;
    micRef.current?.getTracks().forEach((track) => track.stop());
    micRef.current = null;
    if (audioRef.current) {
      audioRef.current.srcObject = null;
      audioRef.current.remove();
      audioRef.current = null;
    }
  }, []);

  const end = useCallback(async () => {
    if (endingRef.current || !liveCallIdRef.current) {
      teardown();
      return;
    }
    endingRef.current = true;
    setState("ending");
    flush(currentRef.current);
    teardown();
    const liveCallId = liveCallIdRef.current;
    liveCallIdRef.current = null;
    let usedMinutes: number | null = null;
    try {
      const response = await inputRef.current.authenticatedFetch(`/api/v1/interviews/${inputRef.current.sessionId}/live-session`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liveCallId }),
        keepalive: true,
      });
      const payload = (await response.json().catch(() => ({}))) as Envelope<{ usedMinutes?: number }>;
      usedMinutes = typeof payload.data?.usedMinutes === "number" ? payload.data.usedMinutes : null;
    } catch {
      usedMinutes = null;
    }
    await queueRef.current;
    setSummary({
      durationSeconds: Math.round((Date.now() - startedAtRef.current) / 1000),
      submitted: [...submittedRef.current],
      skipped: [...skippedRef.current],
      usedMinutes,
    });
    setState("ended");
  }, [flush, teardown]);

  const handleEvent = useCallback((event: RealtimeEvent) => {
    switch (event.type) {
      case "conversation.item.input_audio_transcription.delta":
        if (event.item_id && event.delta) upsertCaption({ id: `c:${event.item_id}`, speaker: "candidate", text: event.delta, final: false }, true);
        break;
      case "conversation.item.input_audio_transcription.completed": {
        const text = event.transcript?.trim() ?? "";
        if (event.item_id) upsertCaption({ id: `c:${event.item_id}`, speaker: "candidate", text, final: true }, false);
        if (text) {
          const parts = buffersRef.current.get(currentRef.current) ?? [];
          parts.push(text);
          buffersRef.current.set(currentRef.current, parts);
        }
        break;
      }
      case "response.output_audio_transcript.delta":
        if (event.response_id && event.delta) upsertCaption({ id: `i:${event.response_id}`, speaker: "interviewer", text: event.delta, final: false }, true);
        break;
      case "response.output_audio_transcript.done":
        if (event.response_id) upsertCaption({ id: `i:${event.response_id}`, speaker: "interviewer", text: event.transcript?.trim() ?? "", final: true }, false);
        break;
      case "response.function_call_arguments.done": {
        if (!event.call_id) break;
        if (event.name === "move_to_question") {
          let number = 0;
          try {
            number = Number((JSON.parse(event.arguments ?? "{}") as { number?: unknown }).number);
          } catch {
            number = 0;
          }
          const index = Number.isInteger(number) ? number - 1 : -1;
          const valid = index >= 0 && index < inputRef.current.questionIds.length;
          if (valid && index !== currentRef.current) {
            flush(currentRef.current);
            currentRef.current = index;
            setQuestionIndex(index);
          }
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: event.call_id, output: JSON.stringify({ ok: valid }) } });
          send({ type: "response.create" });
        } else if (event.name === "end_interview") {
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: event.call_id, output: JSON.stringify({ ok: true }) } });
          setTimeout(() => void end(), 2_500);
        }
        break;
      }
      case "error":
        setError(event.error?.message ?? "The live call reported an error.");
        break;
    }
  }, [end, flush, send, upsertCaption]);

  const start = useCallback(async () => {
    if (state === "connecting" || state === "live") return;
    setError(null);
    setCaptions([]);
    setSummary(null);
    buffersRef.current = new Map();
    submittedRef.current = [];
    skippedRef.current = [];
    endingRef.current = false;
    currentRef.current = 0;
    setQuestionIndex(0);
    if (typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setState("error");
      setError("This browser does not support live calls. Use voice answers instead.");
      return;
    }
    setState("connecting");
    try {
      micRef.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (cause) {
      setState(cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError") ? "denied" : "error");
      return;
    }
    try {
      const pc = new RTCPeerConnection();
      pcRef.current = pc;
      const audio = document.createElement("audio");
      audio.autoplay = true;
      audioRef.current = audio;
      pc.ontrack = (event) => {
        audio.srcObject = event.streams[0] ?? null;
      };
      micRef.current.getTracks().forEach((track) => pc.addTrack(track, micRef.current as MediaStream));
      const channel = pc.createDataChannel("oai-events");
      channelRef.current = channel;
      channel.onopen = () => send({ type: "response.create" });
      channel.onmessage = (message) => {
        try {
          handleEvent(JSON.parse(String(message.data)) as RealtimeEvent);
        } catch {
          // Ignore events that are not JSON.
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") void end();
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const response = await inputRef.current.authenticatedFetch(`/api/v1/interviews/${inputRef.current.sessionId}/live-session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sdp: offer.sdp }),
      });
      const payload = (await response.json().catch(() => ({}))) as Envelope<StartResponse>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "The live call could not be started.");
      liveCallIdRef.current = payload.data.liveCallId;
      await pc.setRemoteDescription({ type: "answer", sdp: payload.data.sdpAnswer });
      startedAtRef.current = Date.now();
      const endsAt = Date.parse(payload.data.endsAt);
      setSecondsLeft(Math.max(0, Math.round((endsAt - Date.now()) / 1000)));
      timerRef.current = setInterval(() => {
        const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
        setSecondsLeft(left);
        if (left === 0) void end();
      }, 1_000);
      setState("live");
    } catch (cause) {
      const liveCallId = liveCallIdRef.current;
      teardown();
      if (liveCallId) {
        liveCallIdRef.current = null;
        void inputRef.current.authenticatedFetch(`/api/v1/interviews/${inputRef.current.sessionId}/live-session`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ liveCallId }),
        }).catch(() => undefined);
      }
      setError(cause instanceof Error ? cause.message : "The live call could not be started.");
      setState("error");
    }
  }, [end, handleEvent, send, state, teardown]);

  useEffect(() => () => {
    const liveCallId = liveCallIdRef.current;
    teardown();
    if (liveCallId && !endingRef.current) {
      void inputRef.current.authenticatedFetch(`/api/v1/interviews/${inputRef.current.sessionId}/live-session`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liveCallId }),
        keepalive: true,
      }).catch(() => undefined);
    }
  }, [teardown]);

  return { state, error, captions, questionIndex, secondsLeft, summary, start, end };
}
