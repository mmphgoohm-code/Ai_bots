import type { SoundEffect } from "../types/robot";

class RobotAudioEngine {
  private ctx: AudioContext | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private activeSource: MediaElementAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private micStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micFreqData: Uint8Array<ArrayBuffer> | null = null;
  private rafPlaybackLevel = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public playRobotChirp(effect: SoundEffect, muted: boolean) {
    if (muted || effect === "none") return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playTone = (
      freqStart: number,
      freqEnd: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = "sine",
      gainVal = 0.08
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now + startOffset);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + startOffset + duration);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(gainVal, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (effect) {
      case "chirp_happy":
        playTone(520, 780, 0, 0.09, "triangle", 0.09);
        playTone(780, 1120, 0.095, 0.12, "triangle", 0.09);
        break;
      case "chirp_love":
        playTone(440, 660, 0, 0.14, "sine", 0.08);
        playTone(660, 880, 0.13, 0.18, "sine", 0.08);
        playTone(880, 987, 0.28, 0.14, "sine", 0.06);
        break;
      case "chirp_curious":
        playTone(390, 690, 0, 0.14, "sine", 0.08);
        playTone(620, 820, 0.16, 0.09, "sine", 0.06);
        break;
      case "chirp_surprised":
        playTone(480, 1280, 0, 0.11, "triangle", 0.1);
        playTone(1050, 1420, 0.11, 0.08, "sine", 0.08);
        break;
      case "chirp_sad":
        playTone(540, 360, 0, 0.18, "sine", 0.07);
        playTone(360, 240, 0.19, 0.25, "sine", 0.06);
        break;
      case "chirp_playful":
        playTone(640, 920, 0, 0.07, "triangle", 0.08);
        playTone(520, 740, 0.08, 0.07, "triangle", 0.08);
        playTone(740, 1180, 0.16, 0.1, "triangle", 0.09);
        break;
      case "chirp_sleepy":
        playTone(330, 220, 0, 0.28, "sine", 0.05);
        break;
      case "chirp_annoyed":
        playTone(320, 250, 0, 0.11, "sawtooth", 0.045);
        playTone(280, 210, 0.12, 0.12, "sawtooth", 0.04);
        break;
    }
  }

  public playTouchTap(kind: "poke" | "pet" | "mic_on" | "mic_off", muted: boolean) {
    if (muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === "poke") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (kind === "pet") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.16);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (kind === "mic_on") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  }

  public stopSpeaking() {
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.src = "";
      this.activeAudio = null;
    }
    if (this.activeSource) {
      try {
        this.activeSource.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.activeSource = null;
    }
    this.analyser = null;
    this.freqData = null;
    this.rafPlaybackLevel = 0;

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  public async playWavBase64(
    base64Audio: string,
    onStart: () => void,
    onEnd: () => void
  ): Promise<void> {
    this.stopSpeaking();
    const ctx = this.ensureContext();

    const audio = new Audio(`data:audio/wav;base64,${base64Audio}`);
    audio.crossOrigin = "anonymous";
    this.activeAudio = audio;

    if (ctx) {
      try {
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        this.activeSource = source;
        this.analyser = analyser;
        this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        this.analyser = null;
      }
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.analyser = null;
        this.freqData = null;
        this.rafPlaybackLevel = 0;
        onEnd();
        resolve();
      };

      audio.onplay = () => onStart();
      audio.onended = finish;
      audio.onerror = finish;

      void audio.play().catch(() => {
        finish();
      });
    });
  }

  public speakBrowserFallback(text: string, onStart: () => void, onEnd: () => void) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onEnd();
      return;
    }
    this.stopSpeaking();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const arVoice = voices.find((v) => v.lang.startsWith("ar"));
    if (arVoice) utter.voice = arVoice;
    utter.lang = arVoice?.lang || "ar-SA";
    utter.pitch = 1.15;
    utter.rate = 1.02;

    let pulseTimer: number | null = null;
    utter.onstart = () => {
      onStart();
      pulseTimer = window.setInterval(() => {
        this.rafPlaybackLevel = 0.35 + Math.random() * 0.55;
      }, 90);
    };
    const cleanup = () => {
      if (pulseTimer !== null) window.clearInterval(pulseTimer);
      this.rafPlaybackLevel = 0;
      onEnd();
    };
    utter.onend = cleanup;
    utter.onerror = cleanup;
    window.speechSynthesis.speak(utter);
  }

  public startMicMeter(stream: MediaStream) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.micStream = stream;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.65;
      src.connect(analyser);
      this.micAnalyser = analyser;
      this.micFreqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      this.micAnalyser = null;
    }
  }

  public stopMicMeter() {
    this.micAnalyser = null;
    this.micFreqData = null;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public getOutputLevel(): number {
    if (this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      let sum = 0;
      for (let i = 0; i < this.freqData.length; i++) {
        sum += this.freqData[i];
      }
      return Math.min(1, sum / (this.freqData.length * 140));
    }
    return this.rafPlaybackLevel;
  }

  public getMicLevel(): number {
    if (this.micAnalyser && this.micFreqData) {
      this.micAnalyser.getByteFrequencyData(this.micFreqData);
      let sum = 0;
      for (let i = 0; i < this.micFreqData.length; i++) {
        sum += this.micFreqData[i];
      }
      return Math.min(1, sum / (this.micFreqData.length * 110));
    }
    return 0;
  }
}

export const robotAudio = new RobotAudioEngine();
