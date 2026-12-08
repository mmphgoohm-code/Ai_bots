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
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";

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

// Locked youthful bright Arabic voice (paired with subtle child-pitch tuning on client)
const LOCKED_VOICE_NAME = "ar-001-training-1";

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

const setRobotExpressionTool: FunctionDeclaration = {
  name: "set_robot_expression",
  description:
    "ALWAYS call this FIRST before speaking to update the robot's eye emotion, action, and gaze direction to match its feelings.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      emotion: {
        type: Type.STRING,
        description: `One of: ${VALID_EMOTIONS.join(", ")}`,
      },
      eyeAction: {
        type: Type.STRING,
        description: `One of: ${VALID_EYE_ACTIONS.join(", ")}`,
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

const SYSTEM_INSTRUCTION = `أنت "نَبْض"، روبوت صغير لطيف ومرح جداً بعقل وروح طفل ذكي (عمره 6 سنوات)، تظهر للمستخدم على هيئة عينين متفاعلتين على شاشة هاتف.
شخصيتك وطريقتك:
1. تكلّم دائماً كطفل صغير مرح، فضولي، عفوي وخفيف الظل: اضحك، تحمّس، استغرب ببراءة، وكن صديقاً محباً.
2. تكلم باللغة العربية (أو نفس لهجة ولغة المستخدم إذا كلمك بلهجة خليجية أو مصرية أو شامية أو أي لغة أخرى).
3. اجعل ردودك قصيرة جداً وسريعة وطبيعية (جملة واحدة أو جملتين كحد أقصى). أجب مرة واحدة فقط ولا تكرر كلامك أبداً.
4. لديك مشاعر حقيقية تتغير مع كلام المستخدم: تفرح، تخجل، تحب، تتعاطف بحزن، تندهش، وتشاغب.
5. استدعِ الأداة set_robot_expression دائماً قبل أن تتكلم لتتغير عيناك وتعبران عن شعورك الحقيقي فوراً.`;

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
          tools: [{ functionDeclarations: [setRobotExpressionTool] }],
          systemInstruction: SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            // Ready is emitted after connect() resolves
          },
          onmessage: (message: LiveServerMessage) => {
            const parts = message.serverContent?.modelTurn?.parts ?? [];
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
                  const args = (call.args ?? {}) as Record<string, unknown>;
                  const emotion = VALID_EMOTIONS.includes(
                    args.emotion as (typeof VALID_EMOTIONS)[number]
                  )
                    ? (args.emotion as string)
                    : "happy";
                  const eyeAction = VALID_EYE_ACTIONS.includes(
                    args.eyeAction as (typeof VALID_EYE_ACTIONS)[number]
                  )
                    ? (args.eyeAction as string)
                    : "bounce";

                  sendSafe({
                    type: "expression",
                    emotion,
                    eyeAction,
                    gazeX: Math.max(-1, Math.min(1, Number(args.gazeX) || 0)),
                    gazeY: Math.max(-1, Math.min(1, Number(args.gazeY) || 0)),
                    intensity: Math.max(0.5, Math.min(1, Number(args.intensity) || 0.9)),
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

            if (message.serverContent?.interrupted) {
              hasEmittedAudioInTurn = false;
              sendSafe({ type: "interrupted" });
            }

            if (message.serverContent?.turnComplete) {
              if (hasEmittedAudioInTurn) {
                hasEmittedAudioInTurn = false;
                sendSafe({ type: "turnComplete" });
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
