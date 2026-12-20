"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type MicLabels = { hold: string; listening: string; reading: string; denied: string };

/** 16 kbit/s mono Opus: small enough for a slow line, clear enough for speech (W5 step 24). */
export const RECORD_BITS = 16_000;
export const MAX_RECORD_MS = 25_000;
const MIN_RECORD_MS = 600;

function pickMime(): string | null {
  if (typeof window === "undefined" || typeof window.MediaRecorder === "undefined") return null;
  for (const m of ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return null;
}

/**
 * Hold to talk (touch or mouse), or press once to start and again to stop (keyboard). Hands the recording to
 * `onRecorded` with its length in seconds; the parent sends it and fills its own form with the result.
 * Hidden where the browser cannot record, and while `busy` it shows the reading state.
 * Self-contained on purpose: other Galmee apps copy src/components/galmee unchanged.
 */
export function MicButton({
  labels,
  disabled,
  busy,
  onRecorded,
  className,
}: {
  labels: MicLabels;
  disabled?: boolean;
  busy?: boolean;
  onRecorded: (audio: Blob, seconds: number) => void;
  className?: string;
}) {
  const [mime, setMime] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [denied, setDenied] = useState(false);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; started: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const onRecordedRef = useRef(onRecorded);
  // Released before the microphone was ready: stop as soon as it is (too short, so nothing is sent).
  const released = useRef(false);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
  }, [onRecorded]);

  useEffect(() => {
    // Read after mount so the server render and the first client render match.
    const m = window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" ? pickMime() : null;
    const id = setTimeout(() => setMime(m), 0);
    return () => {
      clearTimeout(id);
      const r = rec.current;
      if (r) {
        clearTimeout(r.timer);
        r.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  async function start() {
    if (!mime || rec.current || disabled || busy) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, sampleRate: 16_000, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setDenied(true);
      return;
    }
    setDenied(false);
    const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: RECORD_BITS });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const started = Date.now();
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const ms = Date.now() - started;
      if (ms >= MIN_RECORD_MS && chunks.length > 0) onRecordedRef.current(new Blob(chunks, { type: mime.split(";")[0] }), ms / 1000);
    };
    recorder.start();
    rec.current = { recorder, stream, started, timer: setTimeout(stop, MAX_RECORD_MS) };
    setRecording(true);
    if (released.current) stop();
  }

  function stop() {
    const r = rec.current;
    if (!r) return;
    clearTimeout(r.timer);
    rec.current = null;
    setRecording(false);
    if (r.recorder.state !== "inactive") r.recorder.stop();
  }

  if (!mime) return null;
  const label = busy ? labels.reading : recording ? labels.listening : labels.hold;

  return (
    <div className={cn("grid gap-1", className)}>
      <Button
        type="button"
        variant={recording ? "default" : "outline"}
        className={cn("h-12 w-full touch-none select-none gap-2", recording && "animate-pulse")}
        disabled={disabled || busy}
        aria-pressed={recording}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId); // keep the release even if the finger slides off
          } catch {
            // no active pointer to capture (e.g. a synthetic event): the button still works
          }
          released.current = false;
          void start();
        }}
        onPointerUp={() => {
          released.current = true;
          stop();
        }}
        onPointerCancel={() => {
          released.current = true;
          stop();
        }}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            released.current = false;
            if (rec.current) stop();
            else void start();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Mic className="size-5" aria-hidden />
        {label}
      </Button>
      <p aria-live="polite" className="text-sm font-semibold text-expiry-red empty:hidden">
        {denied ? labels.denied : ""}
      </p>
    </div>
  );
}
