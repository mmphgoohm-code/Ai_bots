import type { IncomingMessage, ServerResponse } from "http";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const VALID_EMOTIONS = [
  "neutral",
  "happy",
  "love",
  "curious",
  "thinking",
  "surprised",
  "sad",
  "shy",
  "playful",
  "sleepy",
  "annoyed",
] as const;

const VALID_EYE_ACTIONS = [
  "none",
  "wink_left",
  "wink_right",
  "bounce",
  "look_around",
  "tilt_left",
  "tilt_right",
  "shiver",
  "nod",
  "spin_sparkle",
  "blush",
] as const;

const VALID_EYE_SHAPES = [
  "squircle",
  "heart",
  "star",
  "circle",
  "triangle",
  "diamond",
  "spiral",
  "cross_x",
  "dollar",
  "moon",
  "lightning",
  "flame",
  "flower",
  "cat",
  "sunglasses",
  "music_note",
] as const;

const VALID_EYE_OVERLAYS = [
  "none",
  "tear",
  "sparkle",
  "blush",
  "sweat_drop",
  "anger_vein",
  "hearts",
  "zzz",
  "question",
  "exclamation",
] as const;

type RobotEmotion = (typeof VALID_EMOTIONS)[number];
type EyeAction = (typeof VALID_EYE_ACTIONS)[number];
type EyeShape = (typeof VALID_EYE_SHAPES)[number];
type EyeOverlay = (typeof VALID_EYE_OVERLAYS)[number];

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maybeReq = req as IncomingMessage & { body?: unknown };
  if (maybeReq.body && typeof maybeReq.body === "object") {
    return maybeReq.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function detectMentionedShapes(t: string): EyeShape[] {
  const found: Array<{ idx: number; shape: EyeShape }> = [];
  const patterns: Array<[RegExp, EyeShape]> = [
    [/قلوب|قلب/, "heart"],
    [/نجوم|نجمة|نجم/, "star"],
    [/نار|لهب/, "flame"],
    [/قطة|قطط|قط/, "cat"],
    [/نظارات|نظارة/, "sunglasses"],
    [/دوائر|دائرة/, "circle"],
    [/مثلث/, "triangle"],
    [/دوامة|دوامات/, "spiral"],
    [/موسيقى|موسيق|نوتة|نوتات/, "music_note"],
    [/هلال|قمر/, "moon"],
    [/برق|صاعقة/, "lightning"],
    [/ورود|وردة|ورد/, "flower"],
    [/ألماس|الماس|ألمس/, "diamond"],
    [/دولار/, "dollar"],
    [/إكس|اكس/, "cross_x"],
  ];
  for (const [re, shape] of patterns) {
    const m = re.exec(t);
    if (m) found.push({ idx: m.index, shape });
  }
  found.sort((a, b) => a.idx - b.idx);
  return found.map((f) => f.shape);
}

function fallbackRuleClassify(
  text: string,
  current: { leftShape: EyeShape; rightShape: EyeShape; overlay: EyeOverlay; colorHex: string | null }
): Record<string, unknown> {
  const t = text.toLowerCase();
  let leftShape = current.leftShape;
  let rightShape = current.rightShape;
  let overlay = current.overlay;
  let colorHex = current.colorHex ?? "";
  let emotion: RobotEmotion = "happy";
  const eyeAction: EyeAction = "bounce";

  if (/طبيعي|عادي|رجع|أصل/.test(t)) {
    leftShape = "squircle";
    rightShape = "squircle";
    overlay = "none";
    colorHex = "";
  } else {
    const shapes = detectMentionedShapes(t);
    if (shapes.length >= 2) {
      leftShape = shapes[0];
      rightShape = shapes[1];
      if (shapes.includes("heart")) emotion = "love";
    } else if (shapes.length === 1) {
      leftShape = shapes[0];
      rightShape = shapes[0];
      if (shapes[0] === "heart") emotion = "love";
      else if (shapes[0] === "flame" || shapes[0] === "cat" || shapes[0] === "sunglasses") {
        emotion = "playful";
      } else if (shapes[0] === "spiral") emotion = "surprised";
    }

    if (/دموع|دمعة|دمع|بكاء|حزين/.test(t)) {
      overlay = "tear";
      emotion = "sad";
    } else if (/لمعة|لمعان|لمع|بريق/.test(t)) {
      overlay = "sparkle";
    } else if (/خجل/.test(t)) {
      overlay = "blush";
      emotion = "shy";
    } else if (/نوم|نعس/.test(t)) {
      overlay = "zzz";
      emotion = "sleepy";
    } else if (/تعجب/.test(t)) {
      overlay = "exclamation";
    } else if (/استفهام/.test(t)) {
      overlay = "question";
    }

    if (/أصفر|اصفر/.test(t)) colorHex = "#FFD60A";
    else if (/أحمر|احمر/.test(t)) colorHex = "#FF3B30";
    else if (/وردي|زهري/.test(t)) colorHex = "#FF4D8D";
    else if (/أخضر|اخضر/.test(t)) colorHex = "#30D158";
    else if (/بنفسجي/.test(t)) colorHex = "#BF5AF2";
    else if (/أزرق|ازرق/.test(t)) colorHex = "#0EE8FF";
  }

  return { emotion, eyeAction, leftShape, rightShape, overlay, colorHex, gazeX: 0, gazeY: 0, intensity: 0.9 };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    sendJson(res, 500, {
      error: "مفتاح GEMINI_API_KEY غير مضاف في إعدادات Environment Variables.",
    });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const userText = typeof body.userText === "string" ? body.userText.trim() : "";
    const robotText = typeof body.robotText === "string" ? body.robotText.trim() : "";
    const current = (body.current && typeof body.current === "object"
      ? body.current
      : {}) as Record<string, unknown>;

    const currentLeftShape = VALID_EYE_SHAPES.includes(current.leftShape as EyeShape)
      ? (current.leftShape as EyeShape)
      : "squircle";
    const currentRightShape = VALID_EYE_SHAPES.includes(current.rightShape as EyeShape)
      ? (current.rightShape as EyeShape)
      : "squircle";
    const currentOverlay = VALID_EYE_OVERLAYS.includes(current.overlay as EyeOverlay)
      ? (current.overlay as EyeOverlay)
      : "none";
    const currentColor =
      typeof current.colorHex === "string" && /^#[0-9a-fA-F]{3,6}$/.test(current.colorHex)
        ? current.colorHex
        : null;

    if (!userText && !robotText) {
      sendJson(res, 200, {
        emotion: "happy",
        eyeAction: "bounce",
        leftShape: currentLeftShape,
        rightShape: currentRightShape,
        overlay: currentOverlay,
        colorHex: currentColor,
        gazeX: 0,
        gazeY: 0,
        intensity: 0.85,
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const prompt = `حلّل الحوار التالي لروبوت أطفال اسمه "نَبْض" يظهر كعينين على الشاشة، وأعد حالة العينين المناسبة JSON فقط.
كلام المستخدم: "${userText || "غير متوفر"}"
رد الروبوت: "${robotText || "غير متوفر"}"
الحالة الحالية: leftShape=${currentLeftShape}, rightShape=${currentRightShape}, overlay=${currentOverlay}, colorHex=${currentColor || "default"}

أمثلة مهمة:
- "حوّل عيونك لنجوم وخليهم باللون الأصفر" -> emotion="happy", eyeAction="bounce", leftShape="star", rightShape="star", overlay="none", colorHex="#FFD60A"
- "خلي عين قلب والثانية نجمة وأضف لمعة" -> emotion="love", eyeAction="bounce", leftShape="heart", rightShape="star", overlay="sparkle", colorHex=""
- "أضف دمعة حزينة" -> emotion="sad", eyeAction="shiver", overlay="tear"
- "رجع عيونك طبيعية" أو "عادي" -> emotion="happy", eyeAction="bounce", leftShape="squircle", rightShape="squircle", overlay="none", colorHex=""

الأشكال المتاحة: squircle, heart, star, circle, triangle, diamond, spiral, cross_x, dollar, moon, lightning, flame, flower, cat, sunglasses, music_note.
التأثيرات (overlay): none, tear, sparkle, blush, sweat_drop, anger_vein, hearts, zzz, question, exclamation.
إذا لم يطلب المستخدم تغيير الشكل أو اللون، حافظ على الشكل واللون الحاليين.`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        emotion: { type: Type.STRING, enum: [...VALID_EMOTIONS] },
        eyeAction: { type: Type.STRING, enum: [...VALID_EYE_ACTIONS] },
        leftShape: { type: Type.STRING, enum: [...VALID_EYE_SHAPES] },
        rightShape: { type: Type.STRING, enum: [...VALID_EYE_SHAPES] },
        overlay: { type: Type.STRING, enum: [...VALID_EYE_OVERLAYS] },
        colorHex: { type: Type.STRING },
        gazeX: { type: Type.NUMBER },
        gazeY: { type: Type.NUMBER },
        intensity: { type: Type.NUMBER },
      },
      required: ["emotion", "eyeAction", "leftShape", "rightShape", "overlay"],
    };

    const ruleHint = fallbackRuleClassify(userText + " " + robotText, {
      leftShape: currentLeftShape,
      rightShape: currentRightShape,
      overlay: currentOverlay,
      colorHex: currentColor,
    });

    let parsed: Record<string, unknown> | null = null;
    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema,
        },
      });
      parsed = JSON.parse(response.text || "{}") as Record<string, unknown>;
    } catch {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema,
          },
        });
        parsed = JSON.parse(response.text || "{}") as Record<string, unknown>;
      } catch {
        parsed = ruleHint;
      }
    }

    if (!parsed) parsed = {};

    // Guarantee explicit Arabic shape/overlay/color/reset commands are respected even if a fast fallback model misses them
    if (/طبيعي|عادي|رجع|أصل/.test(userText)) {
      parsed.leftShape = "squircle";
      parsed.rightShape = "squircle";
      parsed.overlay = "none";
      parsed.colorHex = "";
    } else {
      if (
        ruleHint.leftShape !== ruleHint.rightShape &&
        parsed.leftShape === parsed.rightShape
      ) {
        parsed.leftShape = ruleHint.leftShape;
        parsed.rightShape = ruleHint.rightShape;
      } else {
        if (parsed.leftShape === currentLeftShape && ruleHint.leftShape !== currentLeftShape) {
          parsed.leftShape = ruleHint.leftShape;
        }
        if (parsed.rightShape === currentRightShape && ruleHint.rightShape !== currentRightShape) {
          parsed.rightShape = ruleHint.rightShape;
        }
      }
      if (parsed.overlay === currentOverlay && ruleHint.overlay !== currentOverlay) {
        parsed.overlay = ruleHint.overlay;
      }
      if (!parsed.colorHex && ruleHint.colorHex) {
        parsed.colorHex = ruleHint.colorHex;
      }
    }

    const emotion = VALID_EMOTIONS.includes(parsed.emotion as RobotEmotion)
      ? (parsed.emotion as RobotEmotion)
      : "happy";
    const eyeAction = VALID_EYE_ACTIONS.includes(parsed.eyeAction as EyeAction)
      ? (parsed.eyeAction as EyeAction)
      : "bounce";
    const leftShape = VALID_EYE_SHAPES.includes(parsed.leftShape as EyeShape)
      ? (parsed.leftShape as EyeShape)
      : currentLeftShape;
    const rightShape = VALID_EYE_SHAPES.includes(parsed.rightShape as EyeShape)
      ? (parsed.rightShape as EyeShape)
      : currentRightShape;
    const overlay = VALID_EYE_OVERLAYS.includes(parsed.overlay as EyeOverlay)
      ? (parsed.overlay as EyeOverlay)
      : currentOverlay;
    const rawColor = typeof parsed.colorHex === "string" ? parsed.colorHex.trim() : "";
    const colorHex = /^#[0-9a-fA-F]{3,6}$/.test(rawColor) ? rawColor : null;

    sendJson(res, 200, {
      emotion,
      eyeAction,
      leftShape,
      rightShape,
      overlay,
      colorHex,
      gazeX: Math.max(-1, Math.min(1, Number(parsed.gazeX) || 0)),
      gazeY: Math.max(-1, Math.min(1, Number(parsed.gazeY) || 0)),
      intensity: Math.max(0.5, Math.min(1, Number(parsed.intensity) || 0.9)),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to classify emotion.";
    sendJson(res, 500, { error: msg });
  }
}
