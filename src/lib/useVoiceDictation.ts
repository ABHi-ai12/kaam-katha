"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLang = "en-IN" | "hi-IN";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapSpeechErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Mic permission blocked hai. Browser bar se Mic allow karein, ya Wispr Flow / neeche Demo Voice buttons use karein.";
    case "audio-capture":
      return "Microphone device nahi mila. Type karein, Wispr Flow bolein, ya Demo Voice button dabakar try karein.";
    case "no-speech":
      return "Koi awaaz sunai nahi di. Phir se 'Tap to Speak Work' dabakar thoda tez bolein.";
    case "network":
      return "Browser speech service offline hai. Type karein, Wispr Flow use karein, ya Demo button try karein.";
    default:
      return "Voice capture ruk gaya. Dobara mic dabayein ya text box mein likhein.";
  }
}

export function useVoiceDictation(options: {
  lang: VoiceLang;
  onTranscriptChange: (text: string) => void;
  onResultComplete: (finalText: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const cancelledRef = useRef(false);
  const latestTextRef = useRef("");
  const onTranscriptChangeRef = useRef(options.onTranscriptChange);
  const onResultCompleteRef = useRef(options.onResultComplete);

  useEffect(() => {
    onTranscriptChangeRef.current = options.onTranscriptChange;
    onResultCompleteRef.current = options.onResultComplete;
  }, [options.onTranscriptChange, options.onResultComplete]);

  useEffect(() => {
    setSupported(getSpeechRecognitionCtor() !== null);
  }, []);

  const abort = useCallback(() => {
    cancelledRef.current = true;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.abort();
      } catch {
        // Ignore cleanup errors on already-ended instances.
      }
    }
    setListening(false);
    setInterimText("");
  }, []);

  const stop = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        setListening(false);
      }
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        "Is browser mein live Mic speech API nahi hai (Chrome/Edge best chalta hai). Wispr Flow, typing, ya Demo Voice buttons use karein.",
      );
      return;
    }

    abort();
    cancelledRef.current = false;
    latestTextRef.current = "";
    setError(null);
    setInterimText("");

    try {
      const rec = new Ctor();
      rec.lang = options.lang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let finalSeg = "";
        let interimSeg = "";
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res?.[0]?.transcript ?? "";
          if (!text) continue;
          if (res?.isFinal) finalSeg += `${text} `;
          else interimSeg += `${text} `;
        }
        const combined = `${finalSeg}${interimSeg}`.trim();
        latestTextRef.current = combined;
        setInterimText(interimSeg.trim());
        if (combined) {
          onTranscriptChangeRef.current(combined);
        }
      };

      rec.onerror = (event) => {
        if (event.error === "aborted") return;
        cancelledRef.current = true;
        setListening(false);
        setInterimText("");
        setError(mapSpeechErrorMessage(event.error));
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        setInterimText("");
        const finalText = latestTextRef.current.trim();
        if (!cancelledRef.current && finalText) {
          onResultCompleteRef.current(finalText);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError("Mic shuru nahi ho paaya. Browser mic permission check karein.");
    }
  }, [abort, options.lang]);

  useEffect(() => abort, [abort]);

  return {
    supported,
    listening,
    interimText,
    error,
    clearError: useCallback(() => setError(null), []),
    start,
    stop,
    abort,
  };
}

export function speakText(text: string, lang: VoiceLang = "en-IN"): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.96;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
