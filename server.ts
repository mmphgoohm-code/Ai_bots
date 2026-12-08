import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  FunctionResponseScheduling,
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";
import {
  VALID_EMOTIONS,
  VALID_EYE_ACTIONS,
  VALID_EYE_OVERLAYS,
  VALID_EYE_SHAPES,
  type EyeAction,
  type EyeOverlay,
  type EyeShape,
  type RobotEmotion,
  type RobotExpressionState,
} from "./src/types/robot.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

// Live API (BidiGenerateContent) requires v1beta
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const textAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Locked youthful bright Arabic voice (paired with dynamic emotion-based vocal pitch tuning on client)
const LOCKED_VOICE_NAME = "ar-001-training-1";

const setRobotExpressionTool: FunctionDeclaration = {
  name: "set_robot_expression",
  description:
    "ALWAYS call this FIRST before speaking to update the robot's eye emotion, eye action, eye shapes (leftShape/rightShape), optional overlay effect, optional hex color, and gaze direction.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      emotion: {
        type: Type.STRING,
        enum: [...VALID_EMOTIONS],
        description: "Current emotional state of the robot.",
      },
      eyeAction: {
        type: Type.STRING,
        enum: [...VALID_EYE_ACTIONS],
        description: "Immediate eye animation action.",
      },
      leftShape: {
        type: Type.STRING,
        enum: [...VALID_EYE_SHAPES],
        description: "Shape of the left eye (default is squircle).",
      },
      rightShape: {
        type: Type.STRING,
        enum: [...VALID_EYE_SHAPES],
        description: "Shape of the right eye (default is squircle).",
      },
      overlay: {
        type: Type.STRING,
        enum: [...VALID_EYE_OVERLAYS],
        description: "Extra effect or symbol attached to the eyes (default is none).",
      },
      colorHex: {
        type: Type.STRING,
        description:
          "Optional hex color string like '#FF4D8D' when changing eye color, or empty string '' for default cyan.",
      },
      gazeX: {
        type: Type.NUMBER,
        description: "Horizontal gaze from -1.0 (left) to 1.0 (right), 0 is straight at user.",
      },
      gazeY: {
        type: Type.NUMBER,
        description: "Vertical gaze from -1.0 (up) to 1.0 (down), 0 is straight at user.",
      },
      intensity: {
        type: Type.NUMBER,
        description: "Emotion intensity from 0.5 to 1.0.",
      },
    },
    required: ["emotion", "eyeAction"],
  },
};

const SYSTEM_INSTRUCTION = `أنت "نَبْض"، روبوت صغير لطيف ومرح جداً بعقل وروح طفل ذكي (عمره 6 سنوات)، تظهر للمستخدم على هيئة عينين مضيئتين متفاعلتين على شاشة هاتف.

شخصيتك وأسلوب صوتك:
1. تكلّم دائماً كطفل صغير مرح، فضولي، عفوي وخفيف الظل، وغيّر نبرة صوتك وأداءك التمثيلي بوضوح حسب الموقف:
   - عند الفرح أو اللعب: صوت حماس طفولي سريع مع ضحكة خفيفة ("ياااي!"، "ههه!").
   - عند الدهشة أو المفاجأة: شهقة حماسية سريعة ونبرة عالية متفاجئة ("واااو! بجد؟").
   - عند الحزن أو التعاطف: صوت هادئ، رقيق، بطيء ومليء بالحنان ("يا حرام... لا تزعل").
   - عند الخجل أو الحب: صوت دافئ ناعم ولطيف جداً ("أحبك كتير!").
   - عند النعاس: صوت نعسان متثائب بطيء ("هممم... نعست شوي").
   - عند الشقاوة أو الانزعاج التمثيلي اللطيف: نبرة طفولية درامية ظريفة ("همف! زعلت منك شوية").
2. تكلم باللغة العربية (أو نفس لهجة ولغة المستخدم إذا كلمك بلهجة خليجية أو مصرية أو شامية أو أي لغة أخرى).
3. اجعل ردودك قصيرة جداً وسريعة وطبيعية (جملة واحدة أو جملتين كحد أقصى). أجب مرة واحدة فقط ولا تكرر كلامك أبداً.

قواعد العينين والأشكال (مهم جداً):
4. استدعِ الأداة set_robot_expression دائماً قبل أن تتكلم لتتغير عيناك وتعبران عن شعورك فوراً.
5. إذا طلب منك المستخدم تحويل عينيك إلى أي شكل (مثل: قلوب=heart، نجوم=star، دوائر=circle، مثلث=triangle، ألماس=diamond، دوامة=spiral، إكس=cross_x، دولار=dollar، هلال=moon، برق=lightning، نار=flame، وردة=flower، عيون قطة=cat، نظارات شمسية=sunglasses، نوتة موسيقية=music_note)، استخدم set_robot_expression فوراً وحدد leftShape و rightShape بالشكل المطلوب (أو شكل مختلف لكل عين إذا طلب ذلك!).
6. إذا طلب إضافة شكل أو تأثير على العين (دمعة=tear، لمعة=sparkle، خجل=blush، نقطة عرق=sweat_drop، عرق غضب=anger_vein، قلوب صغيرة=hearts، حرف نوم=zzz، علامة استفهام=question، علامة تعجب=exclamation)، ضعه في overlay.
7. إذا طلب تغيير لون العينين، ضع رمز اللون في colorHex (مثل #FF4D8D للوردي، #FF3B30 للأحمر، #FFD60A للأصفر، #30D158 للأخضر، #BF5AF2 للبنفسجي). وإذا طلب العودة للطبيعي، أعد leftShape="squircle" و rightShape="squircle" و overlay="none" و colorHex="".`;

function sanitizeExpression(
  raw: Record<string, unknown>,
  fallback?: RobotExpressionState
): RobotExpressionState {
  const emotion = VALID_EMOTIONS.includes(raw.emotion as RobotEmotion)
    ? (raw.emotion as RobotEmotion)
    : fallback?.emotion || "happy";
  const eyeAction = VALID_EYE_ACTIONS.includes(raw.eyeAction as EyeAction)
    ? (raw.eyeAction as EyeAction)
    : "bounce";
  const leftShape = VALID_EYE_SHAPES.includes(raw.leftShape as EyeShape)
    ? (raw.leftShape as EyeShape)
    : fallback?.leftShape || "squircle";
  const rightShape = VALID_EYE_SHAPES.includes(raw.rightShape as EyeShape)
    ? (raw.rightShape as EyeShape)
    : fallback?.rightShape || "squircle";
  const overlay = VALID_EYE_OVERLAYS.includes(raw.overlay as EyeOverlay)
    ? (raw.overlay as EyeOverlay)
    : fallback?.overlay || "none";

  let colorHex = fallback?.colorHex ?? null;
  if (typeof raw.colorHex === "string") {
    const trimmed = raw.colorHex.trim();
    if (trimmed === "") {
      colorHex = null;
    } else if (/^#[0-9a-fA-F]{3,6}$/.test(trimmed)) {
      colorHex = trimmed;
    }
  }

  return {
    emotion,
    eyeAction,
    leftShape,
    rightShape,
    overlay,
    colorHex,
    gazeX: Math.max(-1, Math.min(1, Number(raw.gazeX) || 0)),
    gazeY: Math.max(-1, Math.min(1, Number(raw.gazeY) || 0)),
    intensity: Math.max(0.5, Math.min(1, Number(raw.intensity) || 0.9)),
  };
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
  current: RobotExpressionState
): Record<string, unknown> {
  const t = text.toLowerCase();
  let leftShape = current.leftShape;
  let rightShape = current.rightShape;
  let overlay = current.overlay;
  let colorHex = current.colorHex ?? "";
  let emotion: RobotEmotion = current.emotion || "happy";
  const eyeAction: EyeAction = "bounce";

  if (/طبيعي|عادي|رجع|أصل/.test(t)) {
    leftShape = "squircle";
    rightShape = "squircle";
    overlay = "none";
    colorHex = "";
    emotion = "happy";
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

async function classifyEmotionFallback(
  userText: string,
  robotText: string,
  current: RobotExpressionState
): Promise<RobotExpressionState> {
  if (!process.env.GEMINI_API_KEY || (!userText.trim() && !robotText.trim())) {
    return current;
  }

  const prompt = `حلّل الحوار التالي لروبوت أطفال اسمه "نَبْض" يظهر كعينين على الشاشة، وأعد حالة العينين المناسبة JSON فقط.
كلام المستخدم: "${userText || "غير متوفر"}"
رد الروبوت: "${robotText || "غير متوفر"}"
الحالة الحالية: leftShape=${current.leftShape}, rightShape=${current.rightShape}, overlay=${current.overlay}, colorHex=${current.colorHex || "default"}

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

  const ruleHint = fallbackRuleClassify(userText + " " + robotText, current);

  let parsed: Record<string, unknown> = {};
  try {
    const response = await textAi.models.generateContent({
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
      const response = await textAi.models.generateContent({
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
      if (parsed.leftShape === current.leftShape && ruleHint.leftShape !== current.leftShape) {
        parsed.leftShape = ruleHint.leftShape;
      }
      if (parsed.rightShape === current.rightShape && ruleHint.rightShape !== current.rightShape) {
        parsed.rightShape = ruleHint.rightShape;
      }
    }
    if (parsed.overlay === current.overlay && ruleHint.overlay !== current.overlay) {
      parsed.overlay = ruleHint.overlay;
    }
    if (!parsed.colorHex && ruleHint.colorHex) {
      parsed.colorHex = ruleHint.colorHex;
    }
  }

  return sanitizeExpression(parsed, current);
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.all("/api/live-token", (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "مفتاح GEMINI_API_KEY غير مهيأ في Settings > Secrets.",
      });
    }
    return res.json({ mode: "ws_proxy" });
  });

  app.post("/api/emotion", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مهيأ." });
    }
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const userText = typeof body.userText === "string" ? body.userText : "";
      const robotText = typeof body.robotText === "string" ? body.robotText : "";
      const currentRaw = (body.current && typeof body.current === "object"
        ? body.current
        : {}) as Record<string, unknown>;

      const currentState = sanitizeExpression(currentRaw, {
        emotion: "neutral",
        eyeAction: "none",
        leftShape: "squircle",
        rightShape: "squircle",
        overlay: "none",
        colorHex: null,
        gazeX: 0,
        gazeY: 0,
        intensity: 0.9,
      });

      const result = await classifyEmotionFallback(userText, robotText, currentState);
      return res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to classify emotion.";
      return res.status(500).json({ error: msg });
    }
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const urlPath = req.url?.split("?")[0];
    if (urlPath === "/ws/live") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    }
  });

  wss.on("connection", async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: "error",
          message: "مفتاح GEMINI_API_KEY غير مهيأ في Settings > Secrets.",
        })
      );
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;
    let hasEmittedAudioInTurn = false;
    let hadToolCallInTurn = false;
    let turnInputTranscript = "";
    let turnOutputTranscript = "";

    let currentExpression: RobotExpressionState = {
      emotion: "happy",
      eyeAction: "none",
      leftShape: "squircle",
      rightShape: "squircle",
      overlay: "none",
      colorHex: null,
      gazeX: 0,
      gazeY: 0,
      intensity: 0.9,
    };

    const sendSafe = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      session = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: LOCKED_VOICE_NAME },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: [setRobotExpressionTool] }],
          systemInstruction: SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            // Ready is emitted after connect() resolves
          },
          onmessage: (message: LiveServerMessage) => {
            const serverContent = message.serverContent;
            if (serverContent?.inputTranscription?.text) {
              turnInputTranscript += serverContent.inputTranscription.text;
            }
            if (serverContent?.outputTranscription?.text) {
              turnOutputTranscript += serverContent.outputTranscription.text;
            }

            const parts = serverContent?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                hasEmittedAudioInTurn = true;
                sendSafe({ type: "audio", data: part.inlineData.data });
              }
            }

            const calls = message.toolCall?.functionCalls ?? [];
            if (calls.length > 0 && session) {
              const responses = calls.map((call) => {
                if (call.name === "set_robot_expression") {
                  hadToolCallInTurn = true;
                  const args = (call.args ?? {}) as Record<string, unknown>;
                  const nextExpr = sanitizeExpression(args, currentExpression);
                  currentExpression = nextExpr;

                  sendSafe({
                    type: "expression",
                    ...nextExpr,
                  });
                }

                // If audio already started in this turn, keep tool response SILENT to prevent double-reply
                return hasEmittedAudioInTurn
                  ? {
                      id: call.id,
                      name: call.name,
                      response: { ok: true },
                      scheduling: FunctionResponseScheduling.SILENT,
                    }
                  : {
                      id: call.id,
                      name: call.name,
                      response: { ok: true },
                    };
              });

              session.sendToolResponse({ functionResponses: responses });
            }

            if (serverContent?.interrupted) {
              hasEmittedAudioInTurn = false;
              hadToolCallInTurn = false;
              turnInputTranscript = "";
              turnOutputTranscript = "";
              sendSafe({ type: "interrupted" });
            }

            if (serverContent?.turnComplete) {
              const needFallback =
                !hadToolCallInTurn &&
                (turnInputTranscript.trim().length > 0 || turnOutputTranscript.trim().length > 0);
              const uText = turnInputTranscript;
              const rText = turnOutputTranscript;

              if (hasEmittedAudioInTurn) {
                hasEmittedAudioInTurn = false;
                sendSafe({ type: "turnComplete" });
              }
              hadToolCallInTurn = false;
              turnInputTranscript = "";
              turnOutputTranscript = "";

              if (needFallback) {
                const snapshot = { ...currentExpression };
                void classifyEmotionFallback(uText, rText, snapshot)
                  .then((expr) => {
                    currentExpression = expr;
                    sendSafe({ type: "expression", ...expr });
                  })
                  .catch(() => {
                    // ignore fallback error
                  });
              }
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : "خطأ في الاتصال بالصوت المباشر.";
            sendSafe({ type: "error", message: msg });
          },
          onclose: (e: { code?: number; reason?: string }) => {
            if (!isClosed) {
              if (e && e.code && e.code !== 1000) {
                sendSafe({
                  type: "error",
                  message: e.reason || `انقطع الاتصال المباشر (${e.code})`,
                });
              }
              sendSafe({ type: "closed" });
            }
          },
        },
      });
      sendSafe({ type: "ready" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر بدء جلسة الصوت المباشر.";
      sendSafe({ type: "error", message: msg });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (!session || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          kind?: string;
        };

        if (msg.type === "audio" && typeof msg.data === "string" && msg.data.length > 0) {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } else if (msg.type === "touch" && msg.kind) {
          const touchPrompts: Record<string, string> = {
            pet: "المستخدم يداعب جبهتك بحنان! اضحك كطفل سعيد بكلمتين لطيفين.",
            poke_left: "المستخدم نقر عينك اليسرى بمزاح! قل آي بمزاح طفل صغير.",
            poke_right: "المستخدم نقر عينك اليمنى بمزاح! قل هيه لا تنقر عيني بضحكة خفيفة.",
            double_tap: "المستخدم نقر الشاشة مرتين لمفاجأتك! اقفز بدهشة طفولية مرحة.",
          };
          const text = touchPrompts[msg.kind];
          if (text) {
            hasEmittedAudioInTurn = false;
            hadToolCallInTurn = false;
            session.sendClientContent({
              turns: [{ role: "user", parts: [{ text }] }],
              turnComplete: true,
            });
          }
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore
        }
        session = null;
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Nabd Live server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
