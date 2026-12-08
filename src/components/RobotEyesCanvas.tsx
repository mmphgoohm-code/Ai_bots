import React, { useEffect, useRef } from "react";
import type { EyeAction, RobotEmotion } from "../types/robot";
import { liveVoice } from "../utils/liveVoiceClient";

interface RobotEyesCanvasProps {
  emotion: RobotEmotion;
  intensity: number;
  eyeAction: EyeAction;
  actionTriggerId: number;
  gazeTarget: { x: number; y: number };
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  flipDirection?: 1 | -1; // -1 = top of eyes points right (default phone landscape-clockwise), 1 = points left
  onTouchInteract?: (kind: "poke_left" | "poke_right" | "pet" | "double_tap") => void;
}

interface SpringVal {
  val: number;
  vel: number;
}

function stepSpring(s: SpringVal, target: number, stiffness: number, damping: number, dt: number) {
  const force = (target - s.val) * stiffness;
  s.vel = (s.vel + force * dt) * Math.exp(-damping * dt);
  s.val += s.vel * dt;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  const topCurveHeight = size * 0.3;
  ctx.moveTo(cx, cy + topCurveHeight);
  ctx.bezierCurveTo(cx, cy, cx - size / 2, cy, cx - size / 2, cy + topCurveHeight);
  ctx.bezierCurveTo(
    cx - size / 2,
    cy + (size + topCurveHeight) / 2,
    cx,
    cy + (size + topCurveHeight) / 1.15,
    cx,
    cy + size
  );
  ctx.bezierCurveTo(
    cx,
    cy + (size + topCurveHeight) / 1.15,
    cx + size / 2,
    cy + (size + topCurveHeight) / 2,
    cx + size / 2,
    cy + topCurveHeight
  );
  ctx.bezierCurveTo(cx + size / 2, cy, cx, cy, cx, cy + topCurveHeight);
  ctx.closePath();
}

// Cozmo / Vector / Emo pure OLED color palette
const EYE_PALETTE: Record<RobotEmotion, [number, number, number]> = {
  neutral: [14, 232, 255],   // Iconic Vector/Cozmo Cyan (#0EE8FF)
  happy: [18, 240, 255],     // Bright joyful cyan
  love: [255, 92, 148],      // Warm affectionate rose-pink
  curious: [24, 238, 255],   // Crisp bright cyan
  thinking: [120, 210, 255], // Soft cool ice-cyan
  surprised: [80, 245, 255], // High-energy electric cyan
  sad: [64, 168, 255],       // Muted gentle blue-cyan
  shy: [255, 130, 185],      // Soft bashful pink
  playful: [20, 245, 215],   // Playful mint-cyan
  sleepy: [55, 175, 225],    // Dimmed calm cyan
  annoyed: [255, 95, 95],    // Cute grumpy coral-red
};

export const RobotEyesCanvas: React.FC<RobotEyesCanvasProps> = ({
  emotion,
  intensity,
  eyeAction,
  actionTriggerId,
  gazeTarget,
  isListening,
  isThinking,
  isSpeaking,
  flipDirection = -1,
  onTouchInteract,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    emotion,
    intensity,
    eyeAction,
    actionTriggerId,
    gazeTarget,
    isListening,
    isThinking,
    isSpeaking,
    flipDirection,
  });
  const onTouchRef = useRef(onTouchInteract);
  onTouchRef.current = onTouchInteract;

  useEffect(() => {
    propsRef.current = {
      emotion,
      intensity,
      eyeAction,
      actionTriggerId,
      gazeTarget,
      isListening,
      isThinking,
      isSpeaking,
      flipDirection,
    };
  }, [
    emotion,
    intensity,
    eyeAction,
    actionTriggerId,
    gazeTarget,
    isListening,
    isThinking,
    isSpeaking,
    flipDirection,
  ]);

  const pointerRef = useRef<{
    active: boolean;
    x: number;
    y: number;
    lastActiveAt: number;
    rubDistance: number;
    lastX: number;
    lastY: number;
    petCooldownUntil: number;
    localWinkSide: "left" | "right" | null;
    localWinkUntil: number;
    lastTapAt: number;
  }>({
    active: false,
    x: 0,
    y: 0,
    lastActiveAt: 0,
    rubDistance: 0,
    lastX: 0,
    lastY: 0,
    petCooldownUntil: 0,
    localWinkSide: null,
    localWinkUntil: 0,
    lastTapAt: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = canvas.clientWidth || 360;
    let height = canvas.clientHeight || 760;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      if (!canvas) return;
      width = canvas.clientWidth || 360;
      height = canvas.clientHeight || 760;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const springs = {
      gazeX: { val: 0, vel: 0 },
      gazeY: { val: 0, vel: 0 },
      scaleX: { val: 1, vel: 0 },
      scaleY: { val: 1, vel: 0 },
      tilt: { val: 0, vel: 0 },
      leftScale: { val: 1, vel: 0 },
      rightScale: { val: 1, vel: 0 },
      topLidL: { val: 0, vel: 0 },
      topLidR: { val: 0, vel: 0 },
      botLidL: { val: 0, vel: 0 },
      botLidR: { val: 0, vel: 0 },
      browL: { val: 0, vel: 0 },
      browR: { val: 0, vel: 0 },
      happyCurve: { val: 0, vel: 0 },
      heartMix: { val: 0, vel: 0 },
      winkL: { val: 0, vel: 0 },
      winkR: { val: 0, vel: 0 },
      colorR: { val: 14, vel: 0 },
      colorG: { val: 232, vel: 0 },
      colorB: { val: 255, vel: 0 },
      voiceLevel: { val: 0, vel: 0 },
      micLevel: { val: 0, vel: 0 },
    };

    let lastTime = performance.now();
    let elapsed = 0;
    let nextBlinkAt = 2.0;
    let blinkProgress = 0;
    let isBlinking = false;
    let doubleBlinkQueued = false;

    let idleTargetX = 0;
    let idleTargetY = 0;
    let nextSaccadeAt = 1.4;

    let lastHandledTriggerId = -1;
    let actionStartedAt = -10;
    let currentAction: EyeAction = "none";
    let rafId = 0;

    const tick = (now: number) => {
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (cw > 0 && ch > 0 && (cw !== width || ch !== height)) {
        width = cw;
        height = ch;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      elapsed += dt;

      const p = propsRef.current;
      const ptr = pointerRef.current;

      if (p.actionTriggerId !== lastHandledTriggerId) {
        lastHandledTriggerId = p.actionTriggerId;
        actionStartedAt = elapsed;
        currentAction = p.eyeAction;
        if (currentAction === "bounce" || currentAction === "spin_sparkle") {
          springs.scaleY.vel += 4.5;
          springs.scaleX.vel -= 2.4;
        } else if (currentAction === "nod") {
          springs.gazeY.vel += 6.0;
        }
      }

      const activeEmotion: RobotEmotion = p.isThinking ? "thinking" : p.emotion;
      const targetRgb = EYE_PALETTE[activeEmotion] || EYE_PALETTE.neutral;

      // Natural curious eye saccades
      if (elapsed >= nextSaccadeAt) {
        nextSaccadeAt = elapsed + 1.2 + Math.random() * 2.4;
        if (Math.random() < 0.35) {
          idleTargetX = 0;
          idleTargetY = 0;
        } else {
          idleTargetX = (Math.random() - 0.5) * 0.72;
          idleTargetY = (Math.random() - 0.5) * 0.42;
        }
      }

      // Natural blinking
      if (!isBlinking && elapsed >= nextBlinkAt) {
        isBlinking = true;
        blinkProgress = 0;
        doubleBlinkQueued = Math.random() < 0.24;
      }
      if (isBlinking) {
        const blinkSpeed = activeEmotion === "sleepy" ? 4.2 : 9.2;
        blinkProgress += dt * blinkSpeed;
        if (blinkProgress >= 1) {
          isBlinking = false;
          blinkProgress = 0;
          if (doubleBlinkQueued) {
            doubleBlinkQueued = false;
            nextBlinkAt = elapsed + 0.12;
          } else {
            nextBlinkAt =
              activeEmotion === "sleepy"
                ? elapsed + 1.6 + Math.random() * 1.6
                : elapsed + 2.0 + Math.random() * 3.4;
          }
        }
      }

      const blinkAmount = isBlinking ? Math.sin(blinkProgress * Math.PI) : 0;

      // Target facial expression parameters
      let tGazeX = p.gazeTarget.x;
      let tGazeY = p.gazeTarget.y;
      let tScaleX = 1;
      let tScaleY = 1;
      let tTilt = 0;
      let tLeftScale = 1;
      let tRightScale = 1;
      let tTopLidL = 0;
      let tTopLidR = 0;
      let tBotLidL = 0;
      let tBotLidR = 0;
      let tBrowL = 0;
      let tBrowR = 0;
      let tHappyCurve = 0;
      let tHeartMix = 0;
      let tWinkL = 0;
      let tWinkR = 0;

      const pointerFresh = ptr.active || elapsed - ptr.lastActiveAt < 1.8;
      if (pointerFresh && !p.isThinking) {
        tGazeX = ptr.x;
        tGazeY = ptr.y;
      } else if (
        (activeEmotion === "neutral" || activeEmotion === "curious") &&
        p.gazeTarget.x === 0 &&
        p.gazeTarget.y === 0
      ) {
        tGazeX = idleTargetX;
        tGazeY = idleTargetY;
      }

      switch (activeEmotion) {
        case "neutral":
          break;
        case "happy":
          tHappyCurve = 1;
          tScaleX = 1.08;
          tScaleY = 0.94;
          break;
        case "love":
          tHeartMix = 1;
          tScaleX = 1.06;
          tScaleY = 1.04;
          break;
        case "curious":
          tLeftScale = 1.15;
          tRightScale = 0.86;
          tTilt = -0.09;
          break;
        case "thinking":
          tGazeX = 0.45 + Math.sin(elapsed * 2.2) * 0.16;
          tGazeY = -0.32;
          tTopLidL = 0.24;
          tTopLidR = 0.34;
          tTilt = 0.06;
          break;
        case "surprised":
          tScaleX = 1.12;
          tScaleY = 1.24;
          break;
        case "sad":
          tTopLidL = 0.34;
          tTopLidR = 0.34;
          tBrowL = 0.95;
          tBrowR = 0.95;
          tGazeY = 0.28;
          tScaleY = 0.86;
          break;
        case "shy":
          tHappyCurve = 0.35;
          tTopLidL = 0.28;
          tTopLidR = 0.28;
          tGazeX = tGazeX === 0 ? -0.45 : tGazeX;
          tGazeY = 0.32;
          tScaleX = 0.92;
          tScaleY = 0.88;
          break;
        case "playful":
          tWinkL = 1;
          tRightScale = 1.1;
          tTilt = 0.09;
          break;
        case "sleepy":
          tTopLidL = 0.68;
          tTopLidR = 0.68;
          tBotLidL = 0.14;
          tBotLidR = 0.14;
          tGazeY = 0.18;
          tTilt = Math.sin(elapsed * 0.9) * 0.05;
          break;
        case "annoyed":
          tTopLidL = 0.36;
          tTopLidR = 0.36;
          tBotLidL = 0.12;
          tBotLidR = 0.12;
          tBrowL = -1.0;
          tBrowR = -1.0;
          tScaleY = 0.84;
          break;
      }

      const actionAge = elapsed - actionStartedAt;
      if (actionAge >= 0 && actionAge < 1.35) {
        const decay = 1 - actionAge / 1.35;
        if (currentAction === "wink_left") {
          tWinkL = Math.max(tWinkL, 1);
          tTilt = -0.09 * decay;
        } else if (currentAction === "wink_right") {
          tWinkR = Math.max(tWinkR, 1);
          tTilt = 0.09 * decay;
        } else if (currentAction === "tilt_left") {
          tTilt = -0.14 * decay;
        } else if (currentAction === "tilt_right") {
          tTilt = 0.14 * decay;
        } else if (currentAction === "look_around") {
          tGazeX = Math.sin(actionAge * 6.5) * 0.78 * decay;
          tGazeY = Math.cos(actionAge * 4.2) * 0.26 * decay;
        } else if (currentAction === "shiver") {
          tGazeX += Math.sin(actionAge * 42) * 0.16 * decay;
        }
      }

      if (ptr.localWinkSide && elapsed < ptr.localWinkUntil) {
        if (ptr.localWinkSide === "left") {
          tWinkL = 1;
          tTilt = -0.1;
        } else {
          tWinkR = 1;
          tTilt = 0.1;
        }
      }

      const rawOut = p.isSpeaking ? liveVoice.getOutputLevel() : 0;
      const rawMic = p.isListening ? liveVoice.getMicLevel() : 0;
      stepSpring(springs.voiceLevel, rawOut, 240, 18, dt);
      stepSpring(springs.micLevel, rawMic, 240, 18, dt);

      if (p.isListening) {
        tScaleX += springs.micLevel.val * 0.07;
        tScaleY += springs.micLevel.val * 0.09;
      }
      if (p.isSpeaking) {
        tScaleY += springs.voiceLevel.val * 0.11;
        tScaleX -= springs.voiceLevel.val * 0.03;
      }

      const breathY = Math.sin(elapsed * 2.0) * 0.035;
      const breathScale = 1 + Math.sin(elapsed * 2.0 + 0.5) * 0.016;

      stepSpring(springs.gazeX, tGazeX, 140, 14, dt);
      stepSpring(springs.gazeY, tGazeY + breathY, 140, 14, dt);
      stepSpring(springs.scaleX, tScaleX * breathScale, 160, 14, dt);
      stepSpring(springs.scaleY, tScaleY * breathScale, 160, 14, dt);
      stepSpring(springs.tilt, tTilt, 120, 13, dt);
      stepSpring(springs.leftScale, tLeftScale, 150, 14, dt);
      stepSpring(springs.rightScale, tRightScale, 150, 14, dt);
      stepSpring(springs.topLidL, Math.min(1, tTopLidL + blinkAmount), 280, 21, dt);
      stepSpring(springs.topLidR, Math.min(1, tTopLidR + blinkAmount), 280, 21, dt);
      stepSpring(springs.botLidL, tBotLidL, 190, 16, dt);
      stepSpring(springs.botLidR, tBotLidR, 190, 16, dt);
      stepSpring(springs.browL, tBrowL, 150, 15, dt);
      stepSpring(springs.browR, tBrowR, 150, 15, dt);
      stepSpring(springs.happyCurve, tHappyCurve, 140, 14, dt);
      stepSpring(springs.heartMix, tHeartMix, 120, 13, dt);
      stepSpring(springs.winkL, tWinkL, 220, 18, dt);
      stepSpring(springs.winkR, tWinkR, 220, 18, dt);

      stepSpring(springs.colorR, targetRgb[0], 70, 11, dt);
      stepSpring(springs.colorG, targetRgb[1], 70, 11, dt);
      stepSpring(springs.colorB, targetRgb[2], 70, 11, dt);

      // --- RENDER ---
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      const rCol = Math.round(Math.max(0, Math.min(255, springs.colorR.val)));
      const gCol = Math.round(Math.max(0, Math.min(255, springs.colorG.val)));
      const bCol = Math.round(Math.max(0, Math.min(255, springs.colorB.val)));
      const mainColor = `rgb(${rCol}, ${gCol}, ${bCol})`;
      const brightCore = `rgb(${Math.min(255, rCol + 60)}, ${Math.min(255, gCol + 35)}, ${Math.min(255, bCol + 25)})`;
      const edgeRim = `rgb(${Math.max(0, rCol - 18)}, ${Math.max(0, gCol - 35)}, ${Math.max(0, bCol - 25)})`;

      const activeSignal = p.isSpeaking
        ? springs.voiceLevel.val
        : p.isListening
          ? springs.micLevel.val
          : 0;

      // Rotate 90deg along phone's vertical length when portrait (height > width)
      const isPortrait = height > width;
      const faceWidth = isPortrait ? height : width;
      const faceHeight = isPortrait ? width : height;

      ctx.save();
      ctx.translate(width / 2, height / 2);
      if (isPortrait) {
        ctx.rotate((Math.PI / 2) * p.flipDirection);
      }

      // Scale Cozmo/Vector eyes boldly to fill the long vertical span of the phone
      const unit = Math.min(faceWidth * 0.24, faceHeight * 0.44, 168);
      const eyeW = unit * 1.05;
      const eyeH = unit * 1.0;
      const eyeGap = unit * 0.56;
      const maxGazeX = unit * 0.42;
      const maxGazeY = unit * 0.28;

      ctx.translate(
        springs.gazeX.val * maxGazeX * 0.45,
        springs.gazeY.val * maxGazeY * 0.45
      );
      ctx.rotate(springs.tilt.val);

      const eyes = [
        {
          side: -1,
          scale: springs.leftScale.val,
          topLid: springs.topLidL.val,
          botLid: springs.botLidL.val,
          brow: springs.browL.val,
          wink: springs.winkL.val,
        },
        {
          side: 1,
          scale: springs.rightScale.val,
          topLid: springs.topLidR.val,
          botLid: springs.botLidR.val,
          brow: springs.browR.val,
          wink: springs.winkR.val,
        },
      ];

      for (const eye of eyes) {
        const ex = eye.side * (eyeW * 0.5 + eyeGap * 0.5) + springs.gazeX.val * maxGazeX * 0.55;
        const ey = springs.gazeY.val * maxGazeY * 0.55;
        const w = eyeW * springs.scaleX.val * eye.scale;
        // Blink squeezes eye height down cleanly like Vector/Cozmo!
        const blinkSquash = Math.max(0.06, 1 - eye.topLid * 0.94);
        const h = eyeH * springs.scaleY.val * eye.scale * (eye.wink > 0.4 ? 1 : blinkSquash);

        ctx.save();
        ctx.translate(ex, ey);

        ctx.shadowColor = `rgba(${rCol}, ${gCol}, ${bCol}, ${0.7 + activeSignal * 0.28})`;
        ctx.shadowBlur = 28 + activeSignal * 22;

        if (eye.wink > 0.45) {
          // Crisp cheeky Cozmo chevron wink (> or <)
          ctx.strokeStyle = mainColor;
          ctx.lineWidth = Math.max(12, unit * 0.14);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          const dir = eye.side === -1 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(-w * 0.28 * dir, -eyeH * 0.24);
          ctx.lineTo(w * 0.22 * dir, 0);
          ctx.lineTo(-w * 0.28 * dir, eyeH * 0.24);
          ctx.stroke();
        } else if (springs.heartMix.val > 0.55) {
          const heartSize = Math.min(w, eyeH) * 0.98;
          ctx.fillStyle = mainColor;
          drawHeart(ctx, 0, -heartSize * 0.52, heartSize);
          ctx.fill();
        } else {
          // Pure Cozmo / Vector glowing cyan squircle eye
          const cornerR = Math.min(w, h) * 0.3;
          drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, cornerR);

          const grad = ctx.createRadialGradient(0, 0, w * 0.12, 0, 0, Math.max(w, h) * 0.65);
          grad.addColorStop(0, brightCore);
          grad.addColorStop(0.68, mainColor);
          grad.addColorStop(1, edgeRim);
          ctx.fillStyle = grad;
          ctx.fill();

          // Clip inner eye for clean geometric emotion contours
          ctx.save();
          drawRoundedRectPath(ctx, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, cornerR);
          ctx.clip();
          ctx.shadowBlur = 0;

          // Happy upward crescent arc (Cozmo joyful smile eye)
          if (springs.happyCurve.val > 0.05) {
            const lift = h * 0.58 * springs.happyCurve.val;
            ctx.fillStyle = "#000000";
            ctx.beginPath();
            ctx.moveTo(-w * 0.65, h * 0.65);
            ctx.lineTo(-w * 0.65, h * 0.45 - lift * 0.35);
            ctx.quadraticCurveTo(0, h * 0.05 - lift, w * 0.65, h * 0.45 - lift * 0.35);
            ctx.lineTo(w * 0.65, h * 0.65);
            ctx.closePath();
            ctx.fill();
          }

          // Slanted expressive brow bevel (sad / annoyed)
          if (Math.abs(eye.brow) > 0.04) {
            const slant = eye.brow * h * 0.28 * eye.side;
            const cutY = -h * 0.18;
            ctx.fillStyle = "#000000";
            ctx.beginPath();
            ctx.moveTo(-w * 0.65, -h * 0.7);
            ctx.lineTo(w * 0.65, -h * 0.7);
            ctx.lineTo(w * 0.65, cutY + slant);
            ctx.lineTo(-w * 0.65, cutY - slant);
            ctx.closePath();
            ctx.fill();
          }

          // Bottom lid mask for squint
          if (eye.botLid > 0.02 && springs.happyCurve.val < 0.2) {
            const lidY = h / 2 - eye.botLid * h * 0.65;
            ctx.fillStyle = "#000000";
            ctx.fillRect(-w * 0.65, lidY, w * 1.3, h);
          }

          ctx.restore();
        }

        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Transform pointer coordinates into the rotated eye coordinate space
  const updatePointerCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0, ny: 0 };
    const rect = canvas.getBoundingClientRect();
    const rx = ((clientX - rect.left) / rect.width - 0.5) * 2;
    const ry = ((clientY - rect.top) / rect.height - 0.5) * 2;
    const isPortrait = rect.height > rect.width;
    if (!isPortrait) {
      return {
        nx: Math.max(-1, Math.min(1, rx)),
        ny: Math.max(-1, Math.min(1, ry)),
      };
    }
    const dir = propsRef.current.flipDirection;
    // Inverse rotation of (Math.PI / 2 * dir)
    const nx = dir === -1 ? -ry : ry;
    const ny = dir === -1 ? rx : -rx;
    return {
      nx: Math.max(-1, Math.min(1, nx)),
      ny: Math.max(-1, Math.min(1, ny)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { nx, ny } = updatePointerCoords(e.clientX, e.clientY);
    const ptr = pointerRef.current;
    ptr.active = true;
    ptr.x = nx;
    ptr.y = ny;
    ptr.lastX = nx;
    ptr.lastY = ny;
    ptr.rubDistance = 0;
    ptr.lastActiveAt = performance.now() / 1000;

    const nowMs = Date.now();
    if (nowMs - ptr.lastTapAt < 300) {
      ptr.lastTapAt = 0;
      onTouchRef.current?.("double_tap");
      return;
    }
    ptr.lastTapAt = nowMs;

    if (Math.abs(ny) < 0.55 && Math.abs(nx) > 0.08 && Math.abs(nx) < 0.85) {
      const side = nx < 0 ? "left" : "right";
      ptr.localWinkSide = side;
      ptr.localWinkUntil = performance.now() / 1000 + 0.65;
      onTouchRef.current?.(side === "left" ? "poke_left" : "poke_right");
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { nx, ny } = updatePointerCoords(e.clientX, e.clientY);
    const ptr = pointerRef.current;
    ptr.x = nx;
    ptr.y = ny;
    ptr.lastActiveAt = performance.now() / 1000;

    if (ptr.active) {
      const dist = Math.hypot(nx - ptr.lastX, ny - ptr.lastY);
      ptr.rubDistance += dist;
      ptr.lastX = nx;
      ptr.lastY = ny;

      const nowSec = performance.now() / 1000;
      if (ptr.rubDistance > 0.75 && nowSec > ptr.petCooldownUntil) {
        ptr.rubDistance = 0;
        ptr.petCooldownUntil = nowSec + 3.5;
        onTouchRef.current?.("pet");
      }
    }
  };

  const handlePointerUp = () => {
    pointerRef.current.active = false;
    pointerRef.current.lastActiveAt = performance.now() / 1000;
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="w-full h-full block touch-none select-none cursor-pointer"
      aria-label="عيون الروبوت المتفاعلة"
    />
  );
};
