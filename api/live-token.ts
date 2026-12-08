import type { IncomingMessage, ServerResponse } from "http";
import { GoogleGenAI } from "@google/genai";

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST" && req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    sendJson(res, 500, {
      error: "مفتاح GEMINI_API_KEY غير مضاف في إعدادات Environment Variables على Vercel.",
    });
    return;
  }

  try {
    const alphaAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1alpha",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const token = await alphaAi.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
      },
    });

    if (!token.name) {
      sendJson(res, 502, { error: "تعذر إنشاء رمز الجلسة المؤقت." });
      return;
    }

    sendJson(res, 200, {
      mode: "ephemeral",
      token: token.name,
      wsUrl:
        "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "فشل إنشاء جلسة الصوت المباشر.";
    sendJson(res, 500, { error: msg });
  }
}
