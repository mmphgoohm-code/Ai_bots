import type { EyeAction, RobotEmotion } from "../types/robot";

export interface LiveExpressionEvent {
  emotion: RobotEmotion;
  eyeAction: EyeAction;
  gazeX: number;
  gazeY: number;
  intensity: number;
}

export interface LiveVoiceCallbacks {
  onStatusChange: (status: "idle" | "connecting" | "listening" | "error", errorMsg?: string) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onExpression: (expr: LiveExpressionEvent) => void;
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

class LiveVoiceClient {
  private ws: WebSocket | null = null;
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

      this.connectWebSocket();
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

  private connectWebSocket() {
    if (!this.wantActive) return;

    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${location.host}/ws/live`);
    this.ws = ws;

    ws.onopen = () => {
      this.startMicCapture();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          data?: string;
          message?: string;
          emotion?: RobotEmotion;
          eyeAction?: EyeAction;
          gazeX?: number;
          gazeY?: number;
          intensity?: number;
        };

        if (msg.type === "ready") {
          this.callbacks?.onStatusChange("listening");
        } else if (msg.type === "audio" && msg.data) {
          this.schedulePcm24k(msg.data);
        } else if (msg.type === "interrupted") {
          this.clearPlaybackQueue();
        } else if (msg.type === "expression" && msg.emotion) {
          this.callbacks?.onExpression({
            emotion: msg.emotion,
            eyeAction: msg.eyeAction || "none",
            gazeX: msg.gazeX ?? 0,
            gazeY: msg.gazeY ?? 0,
            intensity: msg.intensity ?? 0.85,
          });
        } else if (msg.type === "error") {
          this.callbacks?.onStatusChange("error", msg.message || "خطأ في الاتصال");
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
          if (this.wantActive) this.connectWebSocket();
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
      const channel = e.inputBuffer.getChannelData(0);
      const downsampled = downsampleBuffer(channel, inputRate, 16000);
      const base64 = floatTo16BitPcmBase64(downsampled);
      this.ws.send(JSON.stringify({ type: "audio", data: base64 }));
    };
  }

  private schedulePcm24k(base64: string) {
    if (!this.outputCtx || !this.outputAnalyser) return;
    if (this.outputCtx.state === "suspended") {
      void this.outputCtx.resume();
    }

    const float32 = base64Pcm16ToFloat32(base64);
    if (float32.length === 0) return;

    // 27200Hz (~+13.3% higher pitch) gives ar-001-training-1 a natural cute young child timbre
    const buffer = this.outputCtx.createBuffer(1, float32.length, 27200);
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
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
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
