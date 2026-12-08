export type RobotEmotion =
  | "neutral"
  | "happy"
  | "love"
  | "curious"
  | "thinking"
  | "surprised"
  | "sad"
  | "shy"
  | "playful"
  | "sleepy"
  | "annoyed";

export type EyeAction =
  | "none"
  | "wink_left"
  | "wink_right"
  | "bounce"
  | "look_around"
  | "tilt_left"
  | "tilt_right"
  | "shiver"
  | "nod"
  | "spin_sparkle"
  | "blush";

export type SoundEffect =
  | "chirp_happy"
  | "chirp_curious"
  | "chirp_love"
  | "chirp_sad"
  | "chirp_surprised"
  | "chirp_playful"
  | "chirp_sleepy"
  | "chirp_annoyed"
  | "none";

export type VoicePersona = "Puck" | "Kore" | "Zephyr" | "Fenrir" | "Charon";

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  emotion?: RobotEmotion;
  timestamp: number;
}

export interface RobotResponsePayload {
  reply: string;
  emotion: RobotEmotion;
  intensity: number;
  eyeAction: EyeAction;
  gazeX: number;
  gazeY: number;
  soundEffect: SoundEffect;
  voiceStyle: string;
}

export const EMOTION_META: Record<
  RobotEmotion,
  {
    label: string;
    rgb: [number, number, number];
    hex: string;
  }
> = {
  neutral: { label: "هادئ ومنتبه", rgb: [56, 189, 248], hex: "#38BDF8" },
  happy: { label: "سعيد ومتحمس", rgb: [251, 191, 36], hex: "#FBBF24" },
  love: { label: "حنون ومُحب", rgb: [251, 113, 133], hex: "#FB7185" },
  curious: { label: "فضولي", rgb: [34, 211, 238], hex: "#22D3EE" },
  thinking: { label: "يفكّر بكلامك", rgb: [167, 139, 250], hex: "#A78BFA" },
  surprised: { label: "مندهش", rgb: [250, 204, 21], hex: "#FACC15" },
  sad: { label: "متعاطف وحزين", rgb: [96, 165, 250], hex: "#60A5FA" },
  shy: { label: "خجول", rgb: [244, 114, 182], hex: "#F472B6" },
  playful: { label: "مرح ومشاغب", rgb: [52, 211, 153], hex: "#34D399" },
  sleepy: { label: "نعسان قليلاً", rgb: [129, 140, 248], hex: "#818CF8" },
  annoyed: { label: "عاتِب بلطف", rgb: [248, 113, 113], hex: "#F87171" },
};

export const VOICE_PERSONAS: Array<{ id: VoicePersona; label: string; hint: string }> = [
  { id: "Puck", label: "نَبْض المرح", hint: "صوت حيوي وخفيف الظل" },
  { id: "Kore", label: "نَبْض الدافئ", hint: "صوت ناعم وهادئ" },
  { id: "Zephyr", label: "نَبْض الصافي", hint: "صوت متزن وودود" },
  { id: "Fenrir", label: "نَبْض العميق", hint: "صوت رزين وواثق" },
];
