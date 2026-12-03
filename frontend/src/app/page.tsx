"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Language = "ur" | "en";

interface AgentResult {
  spoken_text: string;
  language: Language;
  urgency: "low" | "medium" | "high";
  direction: "clear" | "left" | "right" | "stop";
  tool_used: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";
const MIN_AUTO_INTERVAL_MS = 10000;
const BACKOFF_MS = 18000;
const DOUBLE_TAP_WINDOW_MS = 380;

export default function HomePage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBusyRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const lastSampledGrayRef = useRef<Uint8Array | null>(null);
  const lastAutoCallAtRef = useRef<number>(0);
  const backoffUntilRef = useRef<number>(0);
  const lastSpokenRef = useRef<string>("");

  // Custom double-tap trackers for reliable mobile touch handling
  const lastLeftTapRef = useRef<number>(0);
  const lastRightTapRef = useRef<number>(0);
  const leftHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rightHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [language, setLanguage] = useState<Language>("ur");
  const [navActive, setNavActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [urgency, setUrgency] = useState<"low" | "medium" | "high">("low");
  const [subtitle, setSubtitle] = useState("بائیں طرف دو بار دبائیں: نیویگیشن • دائیں طرف دو بار دبائیں: بولیں");
  const [deviceId] = useState(() =>
    typeof window !== "undefined"
      ? localStorage.getItem("roshni_device_id") || `dev_${Math.random().toString(36).slice(2, 10)}`
      : "anonymous"
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("roshni_device_id", deviceId);
    }
  }, [deviceId]);

  useEffect(() => {
    setSubtitle(
      language === "ur"
        ? "بائیں دو بار دبائیں: نیویگیشن • دائیں دو بار دبائیں: بولیں"
        : "Double tap left: Navigation • Double tap right: Voice input"
    );
  }, [language]);

  // Optional GPS for hazard logging
  useEffect(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Full-screen rear camera feed
  useEffect(() => {
    let stream: MediaStream | null = null;
    async function startCamera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setCameraReady(true);
        }
      } catch {
        setSubtitle("Camera permission needed. Allow camera access.");
      }
    }
    startCamera();
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const playTone = useCallback((freq: number, durationSec = 0.12, volume = 0.2) => {
    if (typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationSec);
    } catch {
      // Ignore autoplay blocks
    }
  }, []);

  const speakText = useCallback((text: string, lang: Language, audioBase64?: string | null) => {
    if (typeof window === "undefined" || !text.trim()) return;

    if (audioBase64) {
      try {
        const audio = new Audio(`data:audio/mp3;base64,${audioBase64}`);
        isSpeakingRef.current = true;
        audio.onended = () => {
          isSpeakingRef.current = false;
        };
        audio.onerror = () => {
          isSpeakingRef.current = false;
        };
        void audio.play().catch(() => {
          isSpeakingRef.current = false;
        });
        return;
      } catch {
        isSpeakingRef.current = false;
      }
    }

    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "ur" ? "ur-PK" : "en-US";
    utterance.rate = 1.0;
    isSpeakingRef.current = true;
    utterance.onend = () => {
      isSpeakingRef.current = false;
    };
    utterance.onerror = () => {
      isSpeakingRef.current = false;
    };
    window.speechSynthesis.speak(utterance);
  }, []);

  const computeSceneDelta = useCallback((): { overall: number; center: number } => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return { overall: 0, center: 0 };

    const w = 16;
    const h = 12;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { overall: 100, center: 0 };

    ctx.drawImage(video, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const idx = i * 4;
      gray[i] = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
    }

    const prev = lastSampledGrayRef.current;
    lastSampledGrayRef.current = gray;
    if (!prev) return { overall: 100, center: 0 };

    let diffSum = 0;
    let centerDiff = 0;
    let centerCount = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const d = Math.abs(gray[i] - prev[i]);
        diffSum += d;
        if (x >= 4 && x <= 11 && y >= 3 && y <= 9) {
          centerDiff += d;
          centerCount++;
        }
      }
    }
    return {
      overall: diffSum / gray.length,
      center: centerCount ? centerDiff / centerCount : 0,
    };
  }, []);

  const captureFrameBlob = useCallback((): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) {
        resolve(null);
        return;
      }
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.72);
    });
  }, []);

  const sendToAgent = useCallback(
    async (audioBlob?: Blob | null, isManualQuery = false) => {
      if (isBusyRef.current) return;
      const frameBlob = await captureFrameBlob();
      if (!frameBlob) return;

      isBusyRef.current = true;
      if (!isManualQuery) {
        lastAutoCallAtRef.current = Date.now();
      }
      setSubtitle(language === "ur" ? "راستہ چیک ہو رہا ہے..." : "Checking path...");

      try {
        const formData = new FormData();
        formData.append("image", frameBlob, "frame.jpg");
        formData.append("language", language);
        formData.append("device_id", deviceId);
        if (coords) {
          formData.append("lat", String(coords.lat));
          formData.append("lng", String(coords.lng));
        }
        if (audioBlob && audioBlob.size > 0) {
          formData.append("audio", audioBlob, "query.webm");
        }

        const res = await fetch(`${API_URL}/agent/interact`, {
          method: "POST",
          body: formData,
        });

        if (res.status === 429 || res.status === 503) {
          backoffUntilRef.current = Date.now() + BACKOFF_MS;
          const waitMsg =
            language === "ur"
              ? "سسٹم مصروف ہے، تھوڑا انتظار کریں۔"
              : "Service busy, retrying shortly.";
          setSubtitle(waitMsg);
          return;
        }

        if (!res.ok) {
          const err = await res.json().catch(() => ({ detail: res.statusText }));
          throw new Error(err.detail || "Backend error");
        }

        const data: AgentResult & { audio_base64?: string | null } = await res.json();
        setUrgency(data.urgency);
        setSubtitle(data.spoken_text);

        if (data.urgency === "high") {
          playTone(880, 0.25, 0.28);
          if ("vibrate" in navigator) navigator.vibrate([250, 100, 250]);
        }

        const isDuplicateClear =
          !isManualQuery &&
          data.direction === "clear" &&
          data.spoken_text === lastSpokenRef.current;

        if (!isDuplicateClear) {
          lastSpokenRef.current = data.spoken_text;
          speakText(data.spoken_text, language, data.audio_base64);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Connection error";
        setSubtitle(msg);
      } finally {
        isBusyRef.current = false;
      }
    },
    [captureFrameBlob, coords, deviceId, language, playTone, speakText]
  );

  // Layer 1 on-device reflex + Layer 2 smart Gemini loop
  useEffect(() => {
    if (!navActive || !cameraReady) return;
    const interval = setInterval(() => {
      const now = Date.now();
      if (isBusyRef.current || isSpeakingRef.current || recording) return;

      const { overall, center } = computeSceneDelta();
      if (center >= 26) {
        playTone(880, 0.2, 0.28);
        if ("vibrate" in navigator) navigator.vibrate([200, 80, 200]);
      }

      if (now < backoffUntilRef.current) return;
      const elapsed = now - lastAutoCallAtRef.current;
      if (elapsed < MIN_AUTO_INTERVAL_MS) return;

      if (overall >= 6 || center >= 18 || elapsed >= 18000) {
        void sendToAgent(null, false);
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [navActive, cameraReady, recording, computeSceneDelta, playTone, sendToAgent]);

  const stopRecording = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  const toggleVoiceRecording = useCallback(async () => {
    if (recording) {
      playTone(520, 0.12, 0.22);
      if ("vibrate" in navigator) navigator.vibrate(60);
      stopRecording();
      return;
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(micStream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        micStream.getTracks().forEach((t) => t.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        void sendToAgent(audioBlob, true);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      playTone(740, 0.14, 0.22);
      if ("vibrate" in navigator) navigator.vibrate([80, 40, 80]);

      const msg = language === "ur" ? "سن رہا ہوں، بولیں..." : "Listening, speak now...";
      setSubtitle(msg);
      speakText(msg, language);

      // Auto-stop after 8s so blind users don't get stuck if they forget to double-tap again
      autoStopTimerRef.current = setTimeout(() => {
        stopRecording();
      }, 8000);
    } catch {
      const errMsg = language === "ur" ? "مائیکروفون کی اجازت درکار ہے۔" : "Microphone permission denied.";
      setSubtitle(errMsg);
      speakText(errMsg, language);
    }
  }, [language, playTone, recording, sendToAgent, speakText, stopRecording]);

  const handleLeftZoneTap = () => {
    const now = Date.now();
    if (now - lastLeftTapRef.current < DOUBLE_TAP_WINDOW_MS) {
      if (leftHintTimerRef.current) clearTimeout(leftHintTimerRef.current);
      lastLeftTapRef.current = 0;

      const nextActive = !navActive;
      setNavActive(nextActive);
      playTone(nextActive ? 660 : 420, 0.15, 0.24);
      if ("vibrate" in navigator) navigator.vibrate([80, 40, 80]);

      if (nextActive) {
        lastAutoCallAtRef.current = 0;
        backoffUntilRef.current = 0;
        const startMsg = language === "ur" ? "نیویگیشن شروع ہو گئی۔" : "Navigation started.";
        setSubtitle(startMsg);
        speakText(startMsg, language);
        setTimeout(() => void sendToAgent(null, true), 900);
      } else {
        const stopMsg = language === "ur" ? "نیویگیشن بند کر دی گئی۔" : "Navigation stopped.";
        setSubtitle(stopMsg);
        speakText(stopMsg, language);
      }
      return;
    }

    lastLeftTapRef.current = now;
    if ("vibrate" in navigator) navigator.vibrate(35);
    playTone(440, 0.06, 0.12);
    if (leftHintTimerRef.current) clearTimeout(leftHintTimerRef.current);
    leftHintTimerRef.current = setTimeout(() => {
      const hint = navActive
        ? language === "ur"
          ? "بائیں طرف: نیویگیشن بند کرنے کے لیے دو بار دبائیں۔"
          : "Left side: double tap to stop navigation."
        : language === "ur"
        ? "بائیں طرف: نیویگیشن شروع کرنے کے لیے دو بار دبائیں۔"
        : "Left side: double tap to start navigation.";
      speakText(hint, language);
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const handleRightZoneTap = () => {
    const now = Date.now();
    if (now - lastRightTapRef.current < DOUBLE_TAP_WINDOW_MS) {
      if (rightHintTimerRef.current) clearTimeout(rightHintTimerRef.current);
      lastRightTapRef.current = 0;
      void toggleVoiceRecording();
      return;
    }

    lastRightTapRef.current = now;
    if ("vibrate" in navigator) navigator.vibrate(35);
    playTone(540, 0.06, 0.12);
    if (rightHintTimerRef.current) clearTimeout(rightHintTimerRef.current);
    rightHintTimerRef.current = setTimeout(() => {
      const hint = recording
        ? language === "ur"
          ? "دائیں طرف: آواز بھیجنے کے لیے دو بار دبائیں۔"
          : "Right side: double tap to send voice."
        : language === "ur"
        ? "دائیں طرف: بولنے کے لیے دو بار دبائیں۔"
        : "Right side: double tap to take voice input.";
      speakText(hint, language);
    }, DOUBLE_TAP_WINDOW_MS);
  };

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-black select-none touch-manipulation">
      {/* Full-Screen Camera Viewfinder */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-cover"
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* Subtle dark gradient so overlays stay crisp */}
      <div className="pointer-events-none absolute inset-0 bg-black/25" />

      {/* Minimal Top Bar: Camera Status + Language Toggle */}
      <div className="relative z-20 flex items-center justify-between px-3 pt-3">
        <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-yellow-300 backdrop-blur-sm">
          {cameraReady ? (coords ? "Camera • GPS" : "Camera Active") : "Starting Camera..."}
        </span>
        <button
          type="button"
          onClick={() => {
            const nextLang: Language = language === "ur" ? "en" : "ur";
            setLanguage(nextLang);
            playTone(600, 0.08, 0.18);
            speakText(nextLang === "ur" ? "اردو منتخب ہو گئی" : "English selected", nextLang);
          }}
          aria-label="Switch language between Urdu and English"
          className="rounded-full border border-yellow-400/80 bg-black/75 px-3.5 py-1 text-xs font-bold text-yellow-300 backdrop-blur-sm active:scale-95"
        >
          {language === "ur" ? "اردو / EN" : "EN / اردو"}
        </button>
      </div>

      {/* Main Split Touch Zones + Bottom Subtitle */}
      <div className="relative z-10 flex h-[calc(100dvh-3rem)] flex-col gap-3 p-3">
        {/* Two Full-Height Split Touch Zones */}
        <div className="grid flex-1 grid-cols-2 gap-3">
          {/* Left Zone: Double-tap Start / Stop Navigation */}
          <button
            type="button"
            onClick={handleLeftZoneTap}
            aria-label={
              navActive
                ? "Left zone. Double tap to stop navigation."
                : "Left zone. Double tap to start navigation."
            }
            className={`flex h-full w-full flex-col items-center justify-center rounded-3xl border-2 px-3 text-center backdrop-blur-[2px] transition active:scale-[0.98] ${
              navActive
                ? "border-red-400 bg-red-950/55 text-white"
                : "border-white/60 bg-white/15 text-white"
            }`}
          >
            <span className="text-lg font-extrabold leading-snug drop-shadow">
              {navActive
                ? language === "ur"
                  ? "نیویگیشن جاری ہے\nبند کرنے کے لیے\nدو بار دبائیں"
                  : "Navigation Active\n\nDouble tap here\nto stop"
                : language === "ur"
                ? "نیویگیشن شروع\nکرنے کے لیے\nدو بار دبائیں"
                : "Double tap here\nto start\nnavigation"}
            </span>
          </button>

          {/* Right Zone: Double-tap Voice Input */}
          <button
            type="button"
            onClick={handleRightZoneTap}
            aria-label="Right zone. Double tap to take voice input."
            className={`flex h-full w-full flex-col items-center justify-center rounded-3xl border-2 px-3 text-center backdrop-blur-[2px] transition active:scale-[0.98] ${
              recording
                ? "border-yellow-400 bg-yellow-500/35 text-white"
                : "border-white/60 bg-white/15 text-white"
            }`}
          >
            <span className="text-lg font-extrabold leading-snug drop-shadow">
              {recording
                ? language === "ur"
                  ? "سن رہا ہوں...\nبھیجنے کے لیے\nدو بار دبائیں"
                  : "Listening...\n\nDouble tap here\nto send"
                : language === "ur"
                ? "آواز میں پوچھنے\nکے لیے یہاں\nدو بار دبائیں"
                : "Double tap here\nto take\nvoice input"}
            </span>
          </button>
        </div>

        {/* Bottom Subtitle Bar */}
        <section
          aria-live="polite"
          className={`flex min-h-[4.5rem] items-center justify-center rounded-3xl border-2 px-4 py-3 text-center shadow-lg backdrop-blur-md ${
            urgency === "high"
              ? "border-red-500 bg-red-950/90 text-white"
              : urgency === "medium"
              ? "border-yellow-400 bg-black/85 text-yellow-200"
              : "border-white/70 bg-black/80 text-white"
          }`}
        >
          <p className="text-base font-bold leading-snug whitespace-pre-line">{subtitle}</p>
        </section>
      </div>
    </main>
  );
}
