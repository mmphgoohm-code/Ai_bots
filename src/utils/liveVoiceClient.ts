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
} from "../types/robot";

export type LiveExpressionEvent = RobotExpressionState;

export interface LiveVoiceCallbacks {
  onStatusChange: (status: "idle" | "connecting" | "listening" | "error", errorMsg?: string) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onExpression: (expr: LiveExpressionEvent) => void;
}

const EPHEMERAL_SYSTEM_INSTRUCTION = `أنت "نَبْض"، روبوت صغير لطيف ومرح جداً بعقل وروح طفل ذكي (عمره 6 سنوات)، تظهر للمستخدم على هيئة عينين مضيئتين متفاعلتين على شاشة هاتف.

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

const TOUCH_PROMPTS: Record<string, string> = {
  pet: "المستخدم يداعب جبهتك بحنان! اضحك كطفل سعيد بكلمتين لطيفين.",
  poke_left: "المستخدم نقر عينك اليسرى بمزاح! قل آي بمزاح طفل صغير.",
  poke_right: "المستخدم نقر عينك اليمنى بمزاح! قل هيه لا تنقر عيني بضحكة خفيفة.",
  double_tap: "المستخدم نقر الشاشة مرتين لمفاجأتك! اقفز بدهشة طفولية مرحة.",
};

function getPlaybackRateForEmotion(emotion: RobotEmotion): number {
  switch (emotion) {
    case "surprised":
      return 29200;
    case "happy":
    case "playful":
      return 28200;
    case "love":
    case "shy":
      return 26500;
    case "annoyed":
      return 25800;
    case "sad":
    case "sleepy":
      return 24400;
    case "curious":
    case "thinking":
    case "neutral":
    default:
      return 27200;
  }
}

function sanitizeExpression(
  raw: Record<string, unknown>,
  fallback: RobotExpressionState
): RobotExpressionState {
  const emotion = VALID_EMOTIONS.includes(raw.emotion as RobotEmotion)
    ? (raw.emotion as RobotEmotion)
    : fallback.emotion;
  const eyeAction = VALID_EYE_ACTIONS.includes(raw.eyeAction as EyeAction)
    ? (raw.eyeAction as EyeAction)
    : "bounce";
  const leftShape = VALID_EYE_SHAPES.includes(raw.leftShape as EyeShape)
    ? (raw.leftShape as EyeShape)
    : fallback.leftShape;
  const rightShape = VALID_EYE_SHAPES.includes(raw.rightShape as EyeShape)
    ? (raw.rightShape as EyeShape)
    : fallback.rightShape;
  const overlay = VALID_EYE_OVERLAYS.includes(raw.overlay as EyeOverlay)
    ? (raw.overlay as EyeOverlay)
    : fallback.overlay;

  let colorHex = fallback.colorHex;
  if (typeof raw.colorHex === "string") {
    const trimmed = raw.colorHex.trim();
    if (trimmed === "") {
      colorHex = null;
    } else if (/^#[0-9a-fA-F]{3,6}$/.test(trimmed)) {
      colorHex = trimmed;
    }
  } else if (raw.colorHex === null) {
    colorHex = null;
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

function downsampleBuffer(buffer: Float32Array, inputRate: number, outputRate: number): Float32Array {
  if (inputRate === outputRate) return buffer;
  const ratio = inputRate / outputRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function floatTo16BitPcmBase64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return float32;
}

async function decodeWsData(data: unknown): Promise<string> {
  if (typeof data === "string") return data;
  if (data instanceof Blob) return await data.text();
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  return "";
}

class LiveVoiceClient {
  private ws: WebSocket | null = null;
  private mode: "ws_proxy" | "ephemeral" = "ws_proxy";
  private ephemeralSetupDone = false;
  private hasEmittedAudioInTurn = false;
  private hadToolCallInTurn = false;
  private fallbackTriggeredForTurn = false;
  private turnInputTranscript = "";
  private turnOutputTranscript = "";

  private currentExpression: RobotExpressionState = {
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

  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micFreq: Uint8Array<ArrayBuffer> | null = null;

  private outputAnalyser: AnalyserNode | null = null;
  private outputFreq: Uint8Array<ArrayBuffer> | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private isSpeakingNow = false;
  private echoGuardUntil = 0;
  private isMuted = false;
  private wantActive = false;
  private reconnectTimer: number | null = null;
  private callbacks: LiveVoiceCallbacks | null = null;

  public setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  public setEmotionHint(emotion: RobotEmotion) {
    this.currentExpression = { ...this.currentExpression, emotion };
  }

  private applyExpression(expr: RobotExpressionState) {
    this.currentExpression = expr;
    this.callbacks?.onExpression(expr);
  }

  private async runEmotionFallback(
    userText: string,
    robotText: string,
    snapshot: RobotExpressionState
  ) {
    if (!userText.trim() && !robotText.trim()) return;
    try {
      const res = await fetch("/api/emotion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userText,
          robotText,
          current: snapshot,
        }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as Record<string, unknown>;
      if (!this.hadToolCallInTurn) {
        const expr = sanitizeExpression(json, this.currentExpression);
        this.applyExpression(expr);
      }
    } catch {
      // ignore fallback network errors
    }
  }

  public async start(callbacks: LiveVoiceCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.wantActive = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    callbacks.onStatusChange("connecting");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("الميكروفون غير مدعوم في هذا المتصفح.");
      }

      if (!this.micStream) {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      if (!this.inputCtx) {
        this.inputCtx = new AudioCtx({ sampleRate: 16000 });
      }
      if (this.inputCtx.state === "suspended") {
        await this.inputCtx.resume();
      }

      if (!this.outputCtx) {
        this.outputCtx = new AudioCtx({ sampleRate: 24000 });
      }
      if (this.outputCtx.state === "suspended") {
        await this.outputCtx.resume();
      }

      if (!this.outputAnalyser) {
        this.outputAnalyser = this.outputCtx.createAnalyser();
        this.outputAnalyser.fftSize = 64;
        this.outputAnalyser.smoothingTimeConstant = 0.72;
        this.outputAnalyser.connect(this.outputCtx.destination);
        this.outputFreq = new Uint8Array(new ArrayBuffer(this.outputAnalyser.frequencyBinCount));
      }

      await this.connectWebSocket();
    } catch (err) {
      this.wantActive = false;
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "اسمح بالميكروفون ليسمعك نَبْض"
          : err instanceof Error
            ? err.message
            : "تعذر بدء الصوت المباشر";
      callbacks.onStatusChange("error", msg);
      this.teardownAudio();
    }
  }

  private async connectWebSocket() {
    if (!this.wantActive) return;

    let tokenPayload: { mode?: string; token?: string; wsUrl?: string; error?: string } = {
      mode: "ws_proxy",
    };

    try {
      const res = await fetch("/api/live-token", { method: "POST" });
      const json = (await res.json()) as {
        mode?: string;
        token?: string;
        wsUrl?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "تعذر تهيئة جلسة الصوت.");
      }
      tokenPayload = json;
    } catch (err) {
      this.wantActive = false;
      this.callbacks?.onStatusChange(
        "error",
        err instanceof Error ? err.message : "تعذر الاتصال بالخادم."
      );
      this.teardownAudio();
      return;
    }

    if (!this.wantActive) return;

    if (tokenPayload.mode === "ephemeral" && tokenPayload.token && tokenPayload.wsUrl) {
      this.mode = "ephemeral";
      this.ephemeralSetupDone = false;
      this.hasEmittedAudioInTurn = false;
      this.hadToolCallInTurn = false;
      this.fallbackTriggeredForTurn = false;
      this.turnInputTranscript = "";
      this.turnOutputTranscript = "";

      const url = `${tokenPayload.wsUrl}?access_token=${encodeURIComponent(tokenPayload.token)}`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: "models/gemini-4-live",
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: "ar-001-training-1" },
                  },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [
                {
                  functionDeclarations: [
                    {
                      name: "set_robot_expression",
                      description:
                        "ALWAYS call this FIRST before speaking to update the robot's eye emotion, eye action, eye shapes (leftShape/rightShape), optional overlay effect, optional hex color, and gaze direction.",
                      parameters: {
                        type: "OBJECT",
                        properties: {
                          emotion: {
                            type: "STRING",
                            enum: [...VALID_EMOTIONS],
                            description: "Current emotional state of the robot.",
                          },
                          eyeAction: {
                            type: "STRING",
                            enum: [...VALID_EYE_ACTIONS],
                            description: "Immediate eye animation action.",
                          },
                          leftShape: {
                            type: "STRING",
                            enum: [...VALID_EYE_SHAPES],
                            description: "Shape of the left eye (default squircle).",
                          },
                          rightShape: {
                            type: "STRING",
                            enum: [...VALID_EYE_SHAPES],
                            description: "Shape of the right eye (default squircle).",
                          },
                          overlay: {
                            type: "STRING",
                            enum: [...VALID_EYE_OVERLAYS],
                            description: "Extra symbol or effect attached to the eyes (default none).",
                          },
                          colorHex: {
                            type: "STRING",
                            description: "Optional hex color like '#FF4D8D' or '' for default cyan.",
                          },
                          gazeX: { type: "NUMBER" },
                          gazeY: { type: "NUMBER" },
                          intensity: { type: "NUMBER" },
                        },
                        required: ["emotion", "eyeAction"],
                      },
                    },
                  ],
                },
              ],
              systemInstruction: {
                parts: [{ text: EPHEMERAL_SYSTEM_INSTRUCTION }],
              },
            },
          })
        );
      };

      ws.onmessage = async (event) => {
        try {
          const rawText = await decodeWsData(event.data);
          if (!rawText) return;
          const m = JSON.parse(rawText) as {
            setupComplete?: unknown;
            toolCall?: {
              functionCalls?: Array<{ id: string; name: string; args?: Record<string, unknown> }>;
            };
            serverContent?: {
              inputTranscription?: { text?: string };
              outputTranscription?: { text?: string };
              modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
              interrupted?: boolean;
              turnComplete?: boolean;
            };
          };

          if (m.setupComplete && !this.ephemeralSetupDone) {
            this.ephemeralSetupDone = true;
            this.startMicCapture();
            this.callbacks?.onStatusChange("listening");
            return;
          }

          if (m.serverContent?.inputTranscription?.text) {
            this.turnInputTranscript += m.serverContent.inputTranscription.text;
          }
          if (m.serverContent?.outputTranscription?.text) {
            this.turnOutputTranscript += m.serverContent.outputTranscription.text;
          }

          const parts = m.serverContent?.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              const firstChunk = !this.hasEmittedAudioInTurn;
              this.hasEmittedAudioInTurn = true;
              if (
                firstChunk &&
                !this.hadToolCallInTurn &&
                !this.fallbackTriggeredForTurn &&
                this.turnInputTranscript.trim().length > 0
              ) {
                this.fallbackTriggeredForTurn = true;
                void this.runEmotionFallback(this.turnInputTranscript, "", {
                  ...this.currentExpression,
                });
              }
              this.schedulePcm24k(part.inlineData.data);
            }
          }

          const calls = m.toolCall?.functionCalls ?? [];
          if (calls.length > 0 && ws.readyState === WebSocket.OPEN) {
            const responses = calls.map((call) => {
              if (call.name === "set_robot_expression") {
                this.hadToolCallInTurn = true;
                const args = call.args ?? {};
                const nextExpr = sanitizeExpression(args, this.currentExpression);
                this.applyExpression(nextExpr);
              }

              return this.hasEmittedAudioInTurn
                ? {
                    id: call.id,
                    name: call.name,
                    response: { ok: true },
                    scheduling: "SILENT",
                  }
                : {
                    id: call.id,
                    name: call.name,
                    response: { ok: true },
                  };
            });

            ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
          }

          if (m.serverContent?.interrupted) {
            this.hasEmittedAudioInTurn = false;
            this.hadToolCallInTurn = false;
            this.fallbackTriggeredForTurn = false;
            this.turnInputTranscript = "";
            this.turnOutputTranscript = "";
            this.clearPlaybackQueue();
          }

          if (m.serverContent?.turnComplete) {
            const needFallback =
              !this.hadToolCallInTurn &&
              !this.fallbackTriggeredForTurn &&
              (this.turnInputTranscript.trim().length > 0 ||
                this.turnOutputTranscript.trim().length > 0);
            const uText = this.turnInputTranscript;
            const rText = this.turnOutputTranscript;

            this.hasEmittedAudioInTurn = false;
            this.hadToolCallInTurn = false;
            this.fallbackTriggeredForTurn = false;
            this.turnInputTranscript = "";
            this.turnOutputTranscript = "";

            if (needFallback) {
              void this.runEmotionFallback(uText, rText, { ...this.currentExpression });
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        this.ws = null;
        this.clearPlaybackQueue();
        if (this.wantActive) {
          this.callbacks?.onStatusChange("connecting");
          if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(() => {
            if (this.wantActive) void this.connectWebSocket();
          }, 1200);
        } else {
          this.callbacks?.onStatusChange("idle");
        }
      };

      ws.onerror = () => {
        // handled by onclose
      };
      return;
    }

    // Standard local Node/Express WebSocket proxy mode
    this.mode = "ws_proxy";
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${location.host}/ws/live`);
    this.ws = ws;

    ws.onopen = () => {
      this.startMicCapture();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as Record<string, unknown>;
        const type = msg.type as string | undefined;

        if (type === "ready") {
          this.callbacks?.onStatusChange("listening");
        } else if (type === "audio" && typeof msg.data === "string") {
          this.schedulePcm24k(msg.data);
        } else if (type === "interrupted") {
          this.clearPlaybackQueue();
        } else if (type === "expression" && msg.emotion) {
          const nextExpr = sanitizeExpression(msg, this.currentExpression);
          this.applyExpression(nextExpr);
        } else if (type === "error") {
          this.callbacks?.onStatusChange(
            "error",
            typeof msg.message === "string" ? msg.message : "خطأ في الاتصال"
          );
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.clearPlaybackQueue();
      if (this.wantActive) {
        this.callbacks?.onStatusChange("connecting");
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          if (this.wantActive) void this.connectWebSocket();
        }, 1200);
      } else {
        this.callbacks?.onStatusChange("idle");
      }
    };

    ws.onerror = () => {
      // handled by onclose
    };
  }

  private startMicCapture() {
    if (!this.inputCtx || !this.micStream) return;
    if (this.processor) return;

    const source = this.inputCtx.createMediaStreamSource(this.micStream);
    const analyser = this.inputCtx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.65;

    const processor = this.inputCtx.createScriptProcessor(2048, 1, 1);
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(analyser);
    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);

    this.micSource = source;
    this.micAnalyser = analyser;
    this.micFreq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.processor = processor;

    const inputRate = this.inputCtx.sampleRate;

    processor.onaudioprocess = (e) => {
      if (
        this.isMuted ||
        this.isSpeakingNow ||
        Date.now() < this.echoGuardUntil ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      if (this.mode === "ephemeral" && !this.ephemeralSetupDone) {
        return;
      }

      const channel = e.inputBuffer.getChannelData(0);
      const downsampled = downsampleBuffer(channel, inputRate, 16000);
      const base64 = floatTo16BitPcmBase64(downsampled);

      if (this.mode === "ephemeral") {
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                data: base64,
                mimeType: "audio/pcm;rate=16000",
              },
            },
          })
        );
      } else {
        this.ws.send(JSON.stringify({ type: "audio", data: base64 }));
      }
    };
  }

  private schedulePcm24k(base64: string) {
    if (!this.outputCtx || !this.outputAnalyser) return;
    if (this.outputCtx.state === "suspended") {
      void this.outputCtx.resume();
    }

    const float32 = base64Pcm16ToFloat32(base64);
    if (float32.length === 0) return;

    // Emotion-adaptive child vocal pitch/cadence while preserving ar-001-training-1 voice identity
    const targetRate = getPlaybackRateForEmotion(this.currentExpression.emotion);
    const buffer = this.outputCtx.createBuffer(1, float32.length, targetRate);
    buffer.getChannelData(0).set(float32);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputAnalyser);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.02;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    this.activeSources.add(source);
    if (!this.isSpeakingNow) {
      this.isSpeakingNow = true;
      this.callbacks?.onSpeakingChange(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.isSpeakingNow) {
        this.isSpeakingNow = false;
        this.echoGuardUntil = Date.now() + 450;
        this.callbacks?.onSpeakingChange(false);
      }
    };
  }

  private clearPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
    if (this.isSpeakingNow) {
      this.isSpeakingNow = false;
      this.callbacks?.onSpeakingChange(false);
    }
  }

  public sendTouch(kind: "pet" | "poke_left" | "poke_right" | "double_tap") {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    if (this.mode === "ephemeral") {
      if (!this.ephemeralSetupDone) return;
      const text = TOUCH_PROMPTS[kind];
      if (text) {
        this.hasEmittedAudioInTurn = false;
        this.hadToolCallInTurn = false;
        this.fallbackTriggeredForTurn = false;
        this.turnInputTranscript = "";
        this.turnOutputTranscript = "";
        this.ws.send(
          JSON.stringify({
            clientContent: {
              turns: [{ role: "user", parts: [{ text }] }],
              turnComplete: true,
            },
          })
        );
      }
    } else {
      this.ws.send(JSON.stringify({ type: "touch", kind }));
    }
  }

  public getMicLevel(): number {
    if (this.isMuted || !this.micAnalyser || !this.micFreq) return 0;
    this.micAnalyser.getByteFrequencyData(this.micFreq);
    let sum = 0;
    for (let i = 0; i < this.micFreq.length; i++) sum += this.micFreq[i];
    return Math.min(1, sum / (this.micFreq.length * 100));
  }

  public getOutputLevel(): number {
    if (!this.isSpeakingNow || !this.outputAnalyser || !this.outputFreq) return 0;
    this.outputAnalyser.getByteFrequencyData(this.outputFreq);
    let sum = 0;
    for (let i = 0; i < this.outputFreq.length; i++) sum += this.outputFreq[i];
    return Math.min(1, sum / (this.outputFreq.length * 120));
  }

  private teardownAudio() {
    this.clearPlaybackQueue();
    if (this.processor) {
      try {
        this.processor.disconnect();
        this.processor.onaudioprocess = null;
      } catch {
        // ignore
      }
      this.processor = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    this.micAnalyser = null;
    this.micFreq = null;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public stop() {
    this.wantActive = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.teardownAudio();
    this.callbacks?.onStatusChange("idle");
  }
}

export const liveVoice = new LiveVoiceClient();
