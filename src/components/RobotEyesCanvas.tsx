import React, { useEffect, useRef } from "react";
import type { EyeAction, EyeOverlay, EyeShape, RobotEmotion } from "../types/robot";
import { liveVoice } from "../utils/liveVoiceClient";

interface RobotEyesCanvasProps {
  emotion: RobotEmotion;
  intensity: number;
  eyeAction: EyeAction;
  leftShape: EyeShape;
  rightShape: EyeShape;
  overlay: EyeOverlay;
  colorHex: string | null;
  actionTriggerId: number;
  gazeTarget: { x: number; y: number };
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  flipDirection?: 1 | -1;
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

function parseHexToRgb(hex: string | null): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return null;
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

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawFourSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const x1 = cx + Math.cos(angle) * size;
    const y1 = cy + Math.sin(angle) * size;
    const midAngle = angle + Math.PI / 4;
    const x2 = cx + Math.cos(midAngle) * (size * 0.28);
    const y2 = cy + Math.sin(midAngle) * (size * 0.28);
    if (i === 0) ctx.moveTo(x1, y1);
    else ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.closePath();
}

function drawSpecialShape(
  ctx: CanvasRenderingContext2D,
  shape: EyeShape,
  w: number,
  h: number,
  mainColor: string,
  brightCore: string,
  edgeRim: string,
  elapsed: number,
  side: number
) {
  const size = Math.min(w, h);
  ctx.fillStyle = mainColor;
  ctx.strokeStyle = mainColor;

  switch (shape) {
    case "heart": {
      const hs = size * 1.02;
      drawHeart(ctx, 0, -hs * 0.52, hs);
      ctx.fill();
      return;
    }
    case "star": {
      ctx.save();
      ctx.rotate(Math.sin(elapsed * 2.2) * 0.08);
      drawStar(ctx, 0, 0, size * 0.56, size * 0.25, 5);
      ctx.fill();
      ctx.restore();
      return;
    }
    case "circle": {
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case "triangle": {
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.5);
      ctx.lineTo(w * 0.52, h * 0.45);
      ctx.lineTo(-w * 0.52, h * 0.45);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = size * 0.1;
      ctx.stroke();
      ctx.fill();
      return;
    }
    case "diamond": {
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.54);
      ctx.lineTo(w * 0.48, 0);
      ctx.lineTo(0, h * 0.54);
      ctx.lineTo(-w * 0.48, 0);
      ctx.closePath();
      ctx.fill();
      return;
    }
    case "spiral": {
      ctx.save();
      ctx.rotate(elapsed * 5.2 * side);
      ctx.lineWidth = Math.max(7, size * 0.095);
      ctx.lineCap = "round";
      ctx.beginPath();
      const maxR = size * 0.48;
      const turns = 2.6;
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = t * Math.PI * 2 * turns;
        const r = t * maxR;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    case "cross_x": {
      ctx.lineWidth = Math.max(12, size * 0.16);
      ctx.lineCap = "round";
      const d = size * 0.36;
      ctx.beginPath();
      ctx.moveTo(-d, -d);
      ctx.lineTo(d, d);
      ctx.moveTo(d, -d);
      ctx.lineTo(-d, d);
      ctx.stroke();
      return;
    }
    case "dollar": {
      ctx.font = `800 ${Math.round(size * 0.95)}px Cairo, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$", 0, size * 0.04);
      return;
    }
    case "moon": {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(size * 0.22, -size * 0.1, size * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    case "lightning": {
      ctx.beginPath();
      ctx.moveTo(w * 0.12, -h * 0.54);
      ctx.lineTo(-w * 0.32, h * 0.04);
      ctx.lineTo(w * 0.02, h * 0.04);
      ctx.lineTo(-w * 0.16, h * 0.54);
      ctx.lineTo(w * 0.34, -h * 0.06);
      ctx.lineTo(w * 0.02, -h * 0.06);
      ctx.closePath();
      ctx.fill();
      return;
    }
    case "flame": {
      const flicker = 1 + Math.sin(elapsed * 14 + side) * 0.06;
      ctx.save();
      ctx.scale(1, flicker);
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.56);
      ctx.bezierCurveTo(w * 0.45, -h * 0.15, w * 0.52, h * 0.42, 0, h * 0.5);
      ctx.bezierCurveTo(-w * 0.52, h * 0.42, -w * 0.45, -h * 0.15, 0, -h * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = brightCore;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.12);
      ctx.bezierCurveTo(w * 0.22, h * 0.1, w * 0.24, h * 0.38, 0, h * 0.44);
      ctx.bezierCurveTo(-w * 0.24, h * 0.38, -w * 0.22, h * 0.1, 0, -h * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    case "flower": {
      ctx.save();
      ctx.rotate(elapsed * 0.9 * side);
      const petals = 6;
      const pr = size * 0.21;
      const dist = size * 0.28;
      for (let i = 0; i < petals; i++) {
        const a = (i * Math.PI * 2) / petals;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = brightCore;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    case "cat": {
      const cornerR = Math.min(w, h) * 0.34;
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, cornerR);
      const grad = ctx.createRadialGradient(0, 0, w * 0.12, 0, 0, Math.max(w, h) * 0.65);
      grad.addColorStop(0, brightCore);
      grad.addColorStop(0.68, mainColor);
      grad.addColorStop(1, edgeRim);
      ctx.fillStyle = grad;
      ctx.fill();
      // Vertical feline slit pupil
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.13, h * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case "sunglasses": {
      ctx.beginPath();
      ctx.moveTo(-w * 0.56, -h * 0.36);
      ctx.lineTo(w * 0.56, -h * 0.36);
      ctx.lineTo(w * 0.44, h * 0.36);
      ctx.quadraticCurveTo(0, h * 0.48, -w * 0.44, h * 0.36);
      ctx.closePath();
      ctx.fill();
      // Cool diagonal reflection stripe
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.beginPath();
      ctx.moveTo(-w * 0.25, -h * 0.3);
      ctx.lineTo(-w * 0.08, -h * 0.3);
      ctx.lineTo(-w * 0.28, h * 0.28);
      ctx.lineTo(-w * 0.42, h * 0.28);
      ctx.closePath();
      ctx.fill();
      return;
    }
    case "music_note": {
      ctx.lineWidth = Math.max(10, size * 0.13);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(-w * 0.16, h * 0.24, w * 0.22, h * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.02, h * 0.2);
      ctx.lineTo(w * 0.02, -h * 0.42);
      ctx.quadraticCurveTo(w * 0.38, -h * 0.34, w * 0.32, -h * 0.08);
      ctx.stroke();
      return;
    }
    default:
      break;
  }
}

// Cozmo / Vector / Emo pure OLED color palette
const EYE_PALETTE: Record<RobotEmotion, [number, number, number]> = {
  neutral: [14, 232, 255],
  happy: [18, 240, 255],
  love: [255, 92, 148],
  curious: [24, 238, 255],
  thinking: [120, 210, 255],
  surprised: [80, 245, 255],
  sad: [64, 168, 255],
  shy: [255, 130, 185],
  playful: [20, 245, 215],
  sleepy: [55, 175, 225],
  annoyed: [255, 95, 95],
};

export const RobotEyesCanvas: React.FC<RobotEyesCanvasProps> = ({
  emotion,
  intensity,
  eyeAction,
  leftShape,
  rightShape,
  overlay,
  colorHex,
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
    leftShape,
    rightShape,
    overlay,
    colorHex,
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
      leftShape,
      rightShape,
      overlay,
      colorHex,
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
    leftShape,
    rightShape,
    overlay,
    colorHex,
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
          springs.scaleY.vel += 4.6;
          springs.scaleX.vel -= 2.5;
        } else if (currentAction === "nod") {
          springs.gazeY.vel += 6.2;
        }
      }

      const activeEmotion: RobotEmotion = p.isThinking ? "thinking" : p.emotion;
      const customRgb = parseHexToRgb(p.colorHex);
      const targetRgb = customRgb || EYE_PALETTE[activeEmotion] || EYE_PALETTE.neutral;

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

      const hasCustomShape = p.leftShape !== "squircle" || p.rightShape !== "squircle";

      switch (activeEmotion) {
        case "neutral":
          break;
        case "happy":
          if (!hasCustomShape) tHappyCurve = 1;
          tScaleX = 1.08;
          tScaleY = 0.94;
          break;
        case "love":
          if (!hasCustomShape) tHeartMix = 1;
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
          tScaleX = 1.14;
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
          if (!hasCustomShape) tHappyCurve = 0.35;
          tTopLidL = 0.28;
          tTopLidR = 0.28;
          tGazeX = tGazeX === 0 ? -0.45 : tGazeX;
          tGazeY = 0.32;
          tScaleX = 0.92;
          tScaleY = 0.88;
          break;
        case "playful":
          if (!hasCustomShape) tWinkL = 1;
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
        tScaleY += springs.voiceLevel.val * 0.12;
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

      // Sunglasses bridge if sunglasses shape is active
      if (p.leftShape === "sunglasses" && p.rightShape === "sunglasses") {
        ctx.strokeStyle = mainColor;
        ctx.lineWidth = Math.max(8, unit * 0.08);
        ctx.beginPath();
        ctx.moveTo(-eyeGap * 0.65, -eyeH * 0.22);
        ctx.lineTo(eyeGap * 0.65, -eyeH * 0.22);
        ctx.stroke();
      }

      const eyes = [
        {
          side: -1,
          shape: p.leftShape,
          scale: springs.leftScale.val,
          topLid: springs.topLidL.val,
          botLid: springs.botLidL.val,
          brow: springs.browL.val,
          wink: springs.winkL.val,
        },
        {
          side: 1,
          shape: p.rightShape,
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
        const blinkSquash = Math.max(0.06, 1 - eye.topLid * 0.94);
        const h = eyeH * springs.scaleY.val * eye.scale * (eye.wink > 0.4 ? 1 : blinkSquash);

        ctx.save();
        ctx.translate(ex, ey);

        ctx.shadowColor = `rgba(${rCol}, ${gCol}, ${bCol}, ${0.7 + activeSignal * 0.28})`;
        ctx.shadowBlur = 28 + activeSignal * 22;

        if (eye.wink > 0.45) {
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
        } else if (eye.shape !== "squircle") {
          drawSpecialShape(ctx, eye.shape, w, h, mainColor, brightCore, edgeRim, elapsed, eye.side);
        } else if (springs.heartMix.val > 0.55) {
          const heartSize = Math.min(w, eyeH) * 0.98;
          ctx.fillStyle = mainColor;
          drawHeart(ctx, 0, -heartSize * 0.52, heartSize);
          ctx.fill();
        } else {
          const cornerR = Math.min(w, h) * 0.3;
          drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, cornerR);

          const grad = ctx.createRadialGradient(0, 0, w * 0.12, 0, 0, Math.max(w, h) * 0.65);
          grad.addColorStop(0, brightCore);
          grad.addColorStop(0.68, mainColor);
          grad.addColorStop(1, edgeRim);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          drawRoundedRectPath(ctx, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, cornerR);
          ctx.clip();
          ctx.shadowBlur = 0;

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

          if (eye.botLid > 0.02 && springs.happyCurve.val < 0.2) {
            const lidY = h / 2 - eye.botLid * h * 0.65;
            ctx.fillStyle = "#000000";
            ctx.fillRect(-w * 0.65, lidY, w * 1.3, h);
          }

          ctx.restore();
        }

        ctx.restore();
      }

      // --- EXPRESSIVE OVERLAYS (addable shapes onto eyes) ---
      const activeOverlay: EyeOverlay =
        p.overlay !== "none"
          ? p.overlay
          : activeEmotion === "shy" || activeEmotion === "love"
            ? "blush"
            : "none";

      if (activeOverlay !== "none") {
        ctx.save();
        const rightEyeX = eyeW * 0.5 + eyeGap * 0.5 + springs.gazeX.val * maxGazeX * 0.55;
        const leftEyeX = -(eyeW * 0.5 + eyeGap * 0.5) + springs.gazeX.val * maxGazeX * 0.55;
        const eyeBaseY = springs.gazeY.val * maxGazeY * 0.55;

        if (activeOverlay === "blush") {
          ctx.fillStyle = "rgba(255, 96, 150, 0.55)";
          for (const bx of [leftEyeX, rightEyeX]) {
            ctx.beginPath();
            ctx.ellipse(bx, eyeBaseY + eyeH * 0.68, unit * 0.32, unit * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (activeOverlay === "tear") {
          const dropOffset = (elapsed * 36) % (unit * 0.55);
          ctx.fillStyle = "rgba(120, 220, 255, 0.92)";
          ctx.shadowColor = "rgba(120, 220, 255, 0.8)";
          ctx.shadowBlur = 14;
          const tx = leftEyeX - eyeW * 0.34;
          const ty = eyeBaseY + eyeH * 0.42 + dropOffset;
          ctx.beginPath();
          ctx.moveTo(tx, ty - unit * 0.14);
          ctx.quadraticCurveTo(tx + unit * 0.12, ty + unit * 0.06, tx, ty + unit * 0.14);
          ctx.quadraticCurveTo(tx - unit * 0.12, ty + unit * 0.06, tx, ty - unit * 0.14);
          ctx.closePath();
          ctx.fill();
        } else if (activeOverlay === "sparkle") {
          ctx.fillStyle = "#FFFFFF";
          ctx.shadowColor = mainColor;
          ctx.shadowBlur = 16;
          const s1 = unit * (0.16 + Math.sin(elapsed * 6) * 0.04);
          const s2 = unit * (0.12 + Math.cos(elapsed * 6) * 0.03);
          drawFourSparkle(ctx, leftEyeX - eyeW * 0.48, eyeBaseY - eyeH * 0.48, s1);
          ctx.fill();
          drawFourSparkle(ctx, rightEyeX + eyeW * 0.5, eyeBaseY - eyeH * 0.42, s2);
          ctx.fill();
        } else if (activeOverlay === "sweat_drop") {
          ctx.fillStyle = "rgba(140, 235, 255, 0.95)";
          const sx = rightEyeX + eyeW * 0.55;
          const sy = eyeBaseY - eyeH * 0.38 + Math.sin(elapsed * 4) * 5;
          ctx.beginPath();
          ctx.moveTo(sx, sy - unit * 0.18);
          ctx.quadraticCurveTo(sx + unit * 0.15, sy + unit * 0.08, sx, sy + unit * 0.18);
          ctx.quadraticCurveTo(sx - unit * 0.15, sy + unit * 0.08, sx, sy - unit * 0.18);
          ctx.closePath();
          ctx.fill();
        } else if (activeOverlay === "anger_vein") {
          ctx.strokeStyle = "#FF5A6E";
          ctx.lineWidth = Math.max(4, unit * 0.045);
          ctx.lineCap = "round";
          const ax = rightEyeX + eyeW * 0.46;
          const ay = eyeBaseY - eyeH * 0.5;
          const sz = unit * 0.16;
          for (let q = 0; q < 4; q++) {
            const ang = (q * Math.PI) / 2 + Math.PI / 4;
            ctx.beginPath();
            ctx.arc(
              ax + Math.cos(ang) * sz,
              ay + Math.sin(ang) * sz,
              sz * 0.62,
              ang + Math.PI * 0.72,
              ang + Math.PI * 1.28
            );
            ctx.stroke();
          }
        } else if (activeOverlay === "hearts") {
          ctx.fillStyle = "#FF6B9E";
          const drift = (elapsed * 30) % (unit * 0.5);
          drawHeart(ctx, rightEyeX + eyeW * 0.48, eyeBaseY - eyeH * 0.55 - drift, unit * 0.22);
          ctx.fill();
          drawHeart(ctx, leftEyeX - eyeW * 0.44, eyeBaseY - eyeH * 0.35 - drift * 0.7, unit * 0.16);
          ctx.fill();
        } else if (activeOverlay === "zzz") {
          ctx.fillStyle = mainColor;
          ctx.font = `700 ${Math.round(unit * 0.28)}px Cairo, sans-serif`;
          const drift = (elapsed * 22) % (unit * 0.45);
          ctx.fillText("Z", rightEyeX + eyeW * 0.5, eyeBaseY - eyeH * 0.45 - drift);
        } else if (activeOverlay === "question") {
          ctx.fillStyle = mainColor;
          ctx.font = `800 ${Math.round(unit * 0.44)}px Cairo, sans-serif`;
          ctx.fillText("؟", rightEyeX + eyeW * 0.55, eyeBaseY - eyeH * 0.45 + Math.sin(elapsed * 4) * 4);
        } else if (activeOverlay === "exclamation") {
          ctx.fillStyle = "#FACC15";
          ctx.font = `800 ${Math.round(unit * 0.46)}px Cairo, sans-serif`;
          ctx.fillText("!", rightEyeX + eyeW * 0.54, eyeBaseY - eyeH * 0.45 + Math.sin(elapsed * 12) * 3);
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
