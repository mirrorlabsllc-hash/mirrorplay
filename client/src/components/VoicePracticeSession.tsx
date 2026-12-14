import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MysticalOrb } from "@/components/MysticalOrb";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/GlassCard";
import { Mic, Square, Keyboard, RefreshCw, ArrowRight, Loader2, Volume2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/queryClient";
import type { WheelCategory } from "@/components/SpinWheel";
import type { PracticeHandoff } from "@shared/promptBank";

interface VoicePracticeSessionProps {
  category: WheelCategory;
  prompt: PracticeHandoff;
  onComplete: (response: string, audioData?: string, duration?: number) => Promise<void>;
  onSkip: () => void;
  isProcessing?: boolean;
}

type SessionPhase = "ai-speaking" | "ready" | "recording" | "processing" | "text-input";

export function VoicePracticeSession({
  category,
  prompt,
  onComplete,
  onSkip,
  isProcessing = false,
}: VoicePracticeSessionProps) {
  const [phase, setPhase] = useState<SessionPhase>("ai-speaking");
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [textResponse, setTextResponse] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [requestingMic, setRequestingMic] = useState(false);
  const [error, setError] = useState("");

  const attemptRef = useRef(0);
  const finishRecordingRef = useRef<(() => void) | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const sessionRef = useRef<AbortController | null>(null);

  const speakPrompt = useCallback(async (signal: AbortSignal) => {
    setPhase("ai-speaking");
    setIsSpeaking(true);
    try {
      const response = await apiRequest("POST", "/api/tts", {
        text: prompt.line,
        section: "scenario",
      }, AbortSignal.any([signal, AbortSignal.timeout(15000)]));
      const { audio } = await response.json();
      if (signal.aborted) return;
      if (!audio) throw new Error("No prompt audio");

      const player = new Audio(`data:audio/mp3;base64,${audio}`);
      try {
        await new Promise<void>((resolve, reject) => {
          const playback = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
          playback.addEventListener("abort", () => reject(playback.reason), { once: true });
          player.onended = () => resolve();
          player.onerror = () => reject(new Error("Prompt playback failed"));
          player.play().catch(reject);
        });
      } finally {
        player.pause();
      }
    } catch {
      if (!signal.aborted) setError("Audio unavailable. Read the prompt above to continue.");
    } finally {
      if (!signal.aborted) {
        setIsSpeaking(false);
        setPhase("ready");
      }
    }
  }, [prompt.line]);

  const releaseMic = useCallback(() => {
    finishRecordingRef.current = null;
    if (timerRef.current !== null) clearInterval(timerRef.current);
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    analyserRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      void audioContextRef.current.close();
    }
    audioContextRef.current = null;
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    sessionRef.current = controller;
    setError("");
    setTextResponse("");
    setRequestingMic(false);
    void speakPrompt(controller.signal);
    return () => {
      controller.abort();
      attemptRef.current++;
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") recorder.stop();
        mediaRecorderRef.current = null;
      }
      releaseMic();
      sessionRef.current = null;
    };
  }, [speakPrompt, releaseMic]);

  const updateAudioLevel = useCallback(() => {
    if (!analyserRef.current) return;
    
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    analyserRef.current.getByteFrequencyData(dataArray);
    
    const average = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
    setAudioLevel(average / 255);
    
    if (mediaRecorderRef.current?.state === "recording") {
      animationFrameRef.current = requestAnimationFrame(updateAudioLevel);
    }
  }, []);

  const startRecording = async () => {
    if (requestingMic || mediaRecorderRef.current) return;
    const attempt = ++attemptRef.current;
    setRequestingMic(true);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;

      audioContextRef.current = new AudioContext();
      const source = audioContextRef.current.createMediaStreamSource(stream);
      analyserRef.current = audioContextRef.current.createAnalyser();
      analyserRef.current.fftSize = 256;
      source.connect(analyserRef.current);

      const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg', ''];
      const mimeType = mimeTypes.find(type => type === '' || MediaRecorder.isTypeSupported(type)) || '';
      
      const options: MediaRecorderOptions = mimeType ? { mimeType } : {};
      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const interrupted = () => {
        if (attempt !== attemptRef.current) return;
        attemptRef.current++;
        mediaRecorderRef.current = null;
        releaseMic();
        setError("Recording was interrupted. Try again or type your response.");
        setPhase("text-input");
      };
      recorder.onstop = interrupted;
      recorder.onerror = interrupted;

      recorder.start(100);
      const started = performance.now();
      finishRecordingRef.current = () => {
        if (recorder.state !== "recording") return;
        const duration = Math.max(1, Math.round((performance.now() - started) / 1000));
        setPhase("processing");
        // Only an explicit stop should upload the response.
        recorder.onstop = () => {
          if (attempt !== attemptRef.current) return;
          mediaRecorderRef.current = null;
          void processRecording(new Blob(chunks, { type: recorder.mimeType }), duration, attempt);
        };
        recorder.stop();
        releaseMic();
      };
      setRequestingMic(false);
      setPhase("recording");
      setRecordingTime(0);
      
      timerRef.current = window.setInterval(() => {
        setRecordingTime(Math.floor((performance.now() - started) / 1000));
      }, 1000);

      animationFrameRef.current = requestAnimationFrame(updateAudioLevel);
    } catch (err) {
      if (attempt !== attemptRef.current) return;
      mediaRecorderRef.current = null;
      releaseMic();
      setRequestingMic(false);
      setError(err instanceof DOMException && err.name === "NotAllowedError"
        ? "Allow microphone access in your browser, then try again or type your response."
        : "Microphone unavailable. Try again or type your response.");
      setPhase("text-input");
    }
  };

  const stopRecording = () => finishRecordingRef.current?.();

  const submitResponse = async (text: string, audio?: string, duration?: number) => {
    const attempt = attemptRef.current;
    setError("");
    setPhase("processing");
    try {
      await onComplete(text, audio, duration);
    } catch {
      if (attempt !== attemptRef.current) return;
      setTextResponse(text);
      setError("Your response is still here. Retry or edit it below.");
      setPhase("text-input");
    }
  };

  const processRecording = async (audioBlob: Blob, duration: number, attempt: number) => {
    try {
      if (!audioBlob.size) throw new Error("Empty recording");
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = reader.result as string;
          const base64 = result.split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(audioBlob);
      
      const audioBase64 = await base64Promise;
      if (attempt !== attemptRef.current) return;
      
      const signal = sessionRef.current?.signal;
      if (!signal || signal.aborted) return;
      const response = await apiRequest("POST", "/api/transcribe", { audioBase64 },
        AbortSignal.any([signal, AbortSignal.timeout(45000)]));
      const { text } = await response.json();
      
      if (attempt !== attemptRef.current) return;
      if (typeof text !== "string" || !text.trim()) throw new Error("Empty transcript");
      await submitResponse(text, audioBase64, duration);
    } catch {
      if (attempt !== attemptRef.current) return;
      setError("Could not transcribe that recording. Try again or type your response.");
      setPhase("text-input");
    }
  };

  const handleTextSubmit = () => {
    if (textResponse.trim()) void submitResponse(textResponse.trim());
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const CategoryIcon = category.icon;

  return (
    <div className="flex flex-col items-center gap-6 w-full max-w-lg mx-auto px-4">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex items-center gap-2"
      >
        <div 
          className="w-10 h-10 rounded-full flex items-center justify-center"
          style={{ backgroundColor: `${category.color}20` }}
        >
          <CategoryIcon className="w-5 h-5" style={{ color: category.color }} />
        </div>
        <span className="text-lg font-medium" style={{ color: category.color }}>
          {category.label}
        </span>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        className="w-full"
      >
        <GlassCard className="w-full p-6" data-testid="prompt-card">
          <p className="text-lg text-center leading-relaxed" data-testid="practice-prompt">
            {prompt.line}
          </p>
          <p className="text-sm text-center text-muted-foreground mt-2">Tap to speak.</p>
        </GlassCard>
      </motion.div>

      <motion.div 
        className="relative my-4"
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.2 }}
      >
        <MysticalOrb
          size="lg"
          isActive={phase === "recording"}
          isSpeaking={isSpeaking || (phase === "recording" && audioLevel > 0.1)}
          onClick={phase === "ready" ? startRecording : phase === "recording" ? stopRecording : undefined}
          data-testid="practice-orb"
        />
        
        {phase === "ai-speaking" && (
          <motion.div
            className="absolute -bottom-10 left-1/2 -translate-x-1/2 whitespace-nowrap"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex items-center gap-2 text-violet-400">
              <Volume2 className="w-4 h-4 animate-pulse" />
              <span className="text-sm">Mirror is speaking...</span>
            </div>
          </motion.div>
        )}
        
        {phase === "recording" && (
          <motion.div
            className="absolute -bottom-10 left-1/2 -translate-x-1/2"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
              <span className="text-sm font-mono" data-testid="recording-time">
                {formatTime(recordingTime)}
              </span>
            </div>
          </motion.div>
        )}

        {phase === "recording" && (
          <motion.div
            className="absolute inset-0 rounded-full pointer-events-none"
            animate={{ 
              boxShadow: `0 0 ${30 + audioLevel * 50}px ${10 + audioLevel * 20}px ${category.color}40`,
            }}
            transition={{ duration: 0.1 }}
          />
        )}
      </motion.div>

      {error && <p role="alert" className="text-sm text-center">{error}</p>}
      <AnimatePresence mode="wait">
        {phase === "ai-speaking" && (
          <motion.div
            key="ai-speaking"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col items-center gap-3 mt-4"
          >
            <p className="text-sm text-muted-foreground text-center">
              Listen to the scenario...
            </p>
          </motion.div>
        )}

        {phase === "ready" && (
          <motion.div
            key="ready"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.4 }}
            className="flex flex-col items-center gap-6 mt-4"
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.3, delay: 0.1 }}
            >
              <Button 
                size="lg" 
                onClick={startRecording}
                disabled={requestingMic}
                className="gap-3 px-8 py-6 text-lg"
                data-testid="button-start-recording"
              >
                <Mic className="w-6 h-6" />
                {requestingMic ? "Waiting for microphone..." : "Tap to Speak"}
              </Button>
            </motion.div>
            
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              onClick={() => {
                attemptRef.current++;
                setError("");
                setRequestingMic(false);
                setPhase("text-input");
              }}
              className="text-xs text-muted-foreground/60 hover:text-muted-foreground transition-colors flex items-center gap-1"
              data-testid="button-switch-to-text"
            >
              <Keyboard className="w-3 h-3" />
              or type instead
            </motion.button>
          </motion.div>
        )}

        {phase === "recording" && (
          <motion.div
            key="recording"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col items-center gap-4 mt-4"
          >
            <p className="text-sm text-muted-foreground">Speak your response...</p>
            <Button
              variant="outline"
              size="lg"
              onClick={stopRecording}
              className="gap-2"
              data-testid="button-stop-recording"
            >
              <Square className="w-4 h-4 fill-current" />
              Done
            </Button>
          </motion.div>
        )}

        {(phase === "processing" || isProcessing) && (
          <motion.div
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col items-center gap-3 mt-4"
          >
            <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
            <p className="text-sm text-muted-foreground">
              Analyzing your response...
            </p>
          </motion.div>
        )}

        {phase === "text-input" && !isProcessing && (
          <motion.div
            key="text-input"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.4 }}
            className="w-full space-y-4 mt-4"
          >
            <Textarea
              value={textResponse}
              onChange={(e) => setTextResponse(e.target.value)}
              placeholder="Type your response here..."
              className="min-h-[120px] resize-none"
              autoFocus
              data-testid="text-response-input"
            />
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setError(""); setPhase("ready"); }}
                className="text-muted-foreground gap-2"
                data-testid="button-switch-to-voice"
              >
                <Mic className="w-4 h-4" />
                Use voice
              </Button>
              <Button
                onClick={handleTextSubmit}
                disabled={!textResponse.trim() || isProcessing}
                className="gap-2"
                data-testid="button-submit-text"
              >
                Submit
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {(phase === "ready" || phase === "text-input") && !requestingMic && !isProcessing && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={onSkip}
            className="text-muted-foreground/60 hover:text-muted-foreground mt-2"
            data-testid="button-skip-prompt"
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Try different prompt
          </Button>
        </motion.div>
      )}
    </div>
  );
}
