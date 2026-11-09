"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VOICE_ANSWER_LIMITS } from "./interview-voice";

export type VoiceRecorderState = "idle" | "requesting" | "recording" | "recorded" | "denied" | "unsupported" | "error";
export type VoiceRecording = { blob: Blob; durationSeconds: number; truncated: boolean };

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"];

function supportedMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

/**
 * Record one spoken answer with MediaRecorder (Opus where the browser has it),
 * stopping automatically at 3 minutes or 10 MB. The recording stays in memory
 * until the caller uploads or discards it.
 */
export function useVoiceRecorder(limits: { maxSeconds?: number; maxBytes?: number } = {}) {
  const maxSeconds = limits.maxSeconds ?? VOICE_ANSWER_LIMITS.maxSeconds;
  const maxBytes = limits.maxBytes ?? VOICE_ANSWER_LIMITS.maxBytes;
  const [state, setState] = useState<VoiceRecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [recording, setRecording] = useState<VoiceRecording | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef(0);
  const truncatedRef = useRef(false);

  const release = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const start = useCallback(async () => {
    const mimeType = supportedMimeType();
    if (mimeType === null || !navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      return;
    }
    setRecording(null);
    setSeconds(0);
    setState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (error) {
      setState(error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError") ? "denied" : "error");
      return;
    }
    streamRef.current = stream;
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 32_000 } : undefined);
    const chunks: Blob[] = [];
    let bytes = 0;
    truncatedRef.current = false;
    recorder.ondataavailable = (event) => {
      if (!event.data.size) return;
      chunks.push(event.data);
      bytes += event.data.size;
      if (bytes >= maxBytes * 0.95) {
        truncatedRef.current = true;
        stop();
      }
    };
    recorder.onstop = () => {
      const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      release();
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
      setRecording(blob.size && blob.size <= maxBytes ? { blob, durationSeconds: Math.min(durationSeconds, maxSeconds), truncated: truncatedRef.current } : null);
      setState(blob.size && blob.size <= maxBytes ? "recorded" : "error");
    };
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    recorder.start(1_000);
    setState("recording");
    timerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= maxSeconds) {
        truncatedRef.current = true;
        stop();
      }
    }, 250);
  }, [maxBytes, maxSeconds, release, stop]);

  const reset = useCallback(() => {
    setRecording(null);
    setSeconds(0);
    setState("idle");
  }, []);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
    }
    release();
  }, [release]);

  return { state, seconds, maxSeconds, recording, start, stop, reset };
}
