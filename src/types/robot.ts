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

export type EyeShape =
  | "squircle"
  | "heart"
  | "star"
  | "circle"
  | "triangle"
  | "diamond"
  | "spiral"
  | "cross_x"
  | "dollar"
  | "moon"
  | "lightning"
  | "flame"
  | "flower"
  | "cat"
  | "sunglasses"
  | "music_note";

export type EyeOverlay =
  | "none"
  | "tear"
  | "sparkle"
  | "blush"
  | "sweat_drop"
  | "anger_vein"
  | "hearts"
  | "zzz"
  | "question"
  | "exclamation";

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

export interface RobotExpressionState {
  emotion: RobotEmotion;
  eyeAction: EyeAction;
  leftShape: EyeShape;
  rightShape: EyeShape;
  overlay: EyeOverlay;
  colorHex: string | null;
  gazeX: number;
  gazeY: number;
  intensity: number;
}

export const VALID_EMOTIONS: RobotEmotion[] = [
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
];

export const VALID_EYE_ACTIONS: EyeAction[] = [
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
];

export const VALID_EYE_SHAPES: EyeShape[] = [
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
];

export const VALID_EYE_OVERLAYS: EyeOverlay[] = [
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
];
