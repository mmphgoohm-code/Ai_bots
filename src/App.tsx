import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, RotateCw } from "lucide-react";
import { RobotEyesCanvas } from "./components/RobotEyesCanvas";
import type { EyeAction, EyeOverlay, EyeShape, RobotEmotion } from "./types/robot";
import { liveVoice } from "./utils/liveVoiceClient";
import { robotAudio } from "./utils/robotAudio";

export default function App() {
  const [liveStatus, setLiveStatus] = useState<"idle" | "connecting" | "listening" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [flipDirection, setFlipDirection] = useState<1 | -1>(-1);

  const [emotion, setEmotion] = useState<RobotEmotion>("neutral");
  const [intensity, setIntensity] = useState(0.9);
  const [eyeAction, setEyeAction] = useState<EyeAction>("none");
  const [leftShape, setLeftShape] = useState<EyeShape>("squircle");
  const [rightShape, setRightShape] = useState<EyeShape>("squircle");
  const [overlay, setOverlay] = useState<EyeOverlay>("none");
  const [colorHex, setColorHex] = useState<string | null>(null);
  const [actionTriggerId, setActionTriggerId] = useState(0);
  const [gazeTarget, setGazeTarget] = useState({ x: 0, y: 0 });
  const [isSpeaking, setIsSpeaking] = useState(false);

  const idleTimerRef = useRef<number | null>(null);
  const liveStatusRef = useRef(liveStatus);
  liveStatusRef.current = liveStatus;

  const resetIdleDrift = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setEmotion((prev) => (prev === "sleepy" ? prev : "neutral"));
      setOverlay("none");
      setGazeTarget({ x: 0, y: 0 });
    }, 35000);
  }, []);

  const activateLiveVoice = useCallback(() => {
    if (liveStatusRef.current === "connecting" || liveStatusRef.current === "listening") {
      return;
    }
    robotAudio.unlock();
    setErrorMsg(null);
    setEmotion("curious");
    setEyeAction("bounce");
    setActionTriggerId((id) => id + 1);
    setGazeTarget({ x: 0, y: 0 });
    liveVoice.setEmotionHint("curious");

    void liveVoice.start({
      onStatusChange: (status, err) => {
        setLiveStatus(status);
        if (err) {
          setErrorMsg(err);
          setEmotion("sad");
          setOverlay("tear");
        } else if (status === "listening") {
          setErrorMsg(null);
          setEmotion("happy");
          setEyeAction("bounce");
          setOverlay("sparkle");
          setActionTriggerId((id) => id + 1);
          liveVoice.setEmotionHint("happy");
          robotAudio.playRobotChirp("chirp_happy", false);
          resetIdleDrift();
        }
      },
      onSpeakingChange: (speaking) => {
        setIsSpeaking(speaking);
        if (speaking) resetIdleDrift();
      },
      onExpression: (expr) => {
        setEmotion(expr.emotion);
        setEyeAction(expr.eyeAction);
        setLeftShape(expr.leftShape);
        setRightShape(expr.rightShape);
        setOverlay(expr.overlay);
        setColorHex(expr.colorHex);
        setIntensity(expr.intensity);
        setGazeTarget({ x: expr.gazeX, y: expr.gazeY });
        setActionTriggerId((id) => id + 1);
        resetIdleDrift();
      },
    });
  }, [resetIdleDrift]);

  useEffect(() => {
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      liveVoice.stop();
    };
  }, []);

  const handleTouchInteract = useCallback(
    (kind: "poke_left" | "poke_right" | "pet" | "double_tap") => {
      robotAudio.unlock();
      if (liveStatusRef.current === "idle" || liveStatusRef.current === "error") {
        activateLiveVoice();
        return;
      }

      resetIdleDrift();
      if (kind === "poke_left" || kind === "poke_right") {
        robotAudio.playTouchTap("poke", micMuted);
        setEmotion("playful");
        setEyeAction(kind === "poke_left" ? "wink_left" : "wink_right");
        setActionTriggerId((id) => id + 1);
        liveVoice.setEmotionHint("playful");
      } else if (kind === "pet") {
        robotAudio.playTouchTap("pet", micMuted);
        setEmotion("love");
        setEyeAction("bounce");
        setOverlay("hearts");
        setActionTriggerId((id) => id + 1);
        liveVoice.setEmotionHint("love");
      } else if (kind === "double_tap") {
        robotAudio.playRobotChirp("chirp_surprised", micMuted);
        setEmotion("surprised");
        setEyeAction("bounce");
        setOverlay("exclamation");
        setActionTriggerId((id) => id + 1);
        liveVoice.setEmotionHint("surprised");
      }

      liveVoice.sendTouch(kind);
    },
    [activateLiveVoice, micMuted, resetIdleDrift]
  );

  const toggleMicMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !micMuted;
    setMicMuted(next);
    liveVoice.setMuted(next);
  };

  const toggleOrientation = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFlipDirection((d) => (d === -1 ? 1 : -1));
  };

  return (
    <main className="h-[100dvh] w-screen bg-black flex items-center justify-center overflow-hidden select-none">
      {/* Vertical Phone-Sized Portrait Viewport */}
      <div
        onClick={() => {
          if (liveStatus === "idle" || liveStatus === "error") {
            activateLiveVoice();
          }
        }}
        className="relative w-full h-full md:h-[94dvh] md:max-h-[860px] md:w-auto md:aspect-[9/16] bg-black md:rounded-[44px] md:border md:border-white/[0.08] overflow-hidden"
      >
        <RobotEyesCanvas
          emotion={emotion}
          intensity={intensity}
          eyeAction={eyeAction}
          leftShape={leftShape}
          rightShape={rightShape}
          overlay={overlay}
          colorHex={colorHex}
          actionTriggerId={actionTriggerId}
          gazeTarget={gazeTarget}
          isListening={liveStatus === "listening" && !micMuted}
          isThinking={liveStatus === "connecting"}
          isSpeaking={isSpeaking}
          flipDirection={flipDirection}
          onTouchInteract={handleTouchInteract}
        />

        {/* Single-tap activation cue only before voice session begins */}
        {(liveStatus === "idle" || liveStatus === "error") && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              activateLiveVoice();
            }}
            className="absolute inset-x-6 bottom-8 mx-auto max-w-[240px] min-h-[48px] px-5 py-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-slate-200 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <Mic className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{errorMsg || "المس للتحدث"}</span>
          </button>
        )}

        {/* Discrete corner controls while always-open conversation runs */}
        <div className="absolute bottom-4 left-4 flex items-center gap-2 z-20">
          {liveStatus === "listening" && (
            <button
              type="button"
              onClick={toggleMicMute}
              aria-label={micMuted ? "فتح الميكروفون" : "كتم الميكروفون"}
              className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-opacity cursor-pointer ${
                micMuted
                  ? "bg-rose-500/20 text-rose-300 opacity-90"
                  : "bg-white/[0.04] text-slate-400 opacity-25 hover:opacity-85"
              }`}
            >
              {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={toggleOrientation}
            aria-label="عكس اتجاه العينين"
            className="min-h-[44px] min-w-[44px] rounded-full bg-white/[0.04] text-slate-400 opacity-25 hover:opacity-85 flex items-center justify-center transition-opacity cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
      </div>
    </main>
  );
}
