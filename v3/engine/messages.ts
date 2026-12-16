// 外の画面（透明な画面・パネル）と、箱専用の小窓と、その中の Worker のやりとり
import type { Effect, Value } from "./effect";

/** 画面の中の場所。左上が 0,0、右下が 1,1 */
export type At = [x: number, y: number];
export type ShotSize = { at: number; width: number; height: number };

/** Worker へ */
export type ToWorker =
  | { t: "start"; effect: Effect; canvas: OffscreenCanvas }
  | { t: "shot"; effect: Effect; size: ShotSize }
  | { t: "size"; width: number; height: number }
  | { t: "tune"; values: Record<string, Value> }
  | { t: "press"; mouse: At; /** キーが押された時刻（1970年からのミリ秒）。速さを測るときだけ使う */ at: number }
  | { t: "release" }
  | { t: "mouse"; mouse: At }
  | { t: "hurry" }
  | { t: "stop" }
  | { t: "ping" };
/** 1回の出番の、描いた面の大きさと速さ。late は、キーが押されてから描き終えるまで */
export type Stat = { width: number; height: number; frames: number; seconds: number; longFrames: number; late: number[] };
/** Worker から */
export type FromWorker =
  | { t: "off"; stat: Stat }
  | { t: "problem"; line: number; text: string }
  | { t: "shot"; png: ArrayBuffer }
  | { t: "pong" };

/** 小窓へ */
export type ToBoxes =
  | { t: "load"; effect: Effect }
  | { t: "unload"; id: string }
  | { t: "tune"; effect: Effect }
  | { t: "shot"; n: number; effect: Effect; size: ShotSize }
  | { t: "mouse"; mouse: At }
  | { t: "press"; id: string; mouse: At; at: number }
  | { t: "release" | "hurry" | "stop"; id: string };
/** 小窓から */
export type FromBoxes =
  | { t: "ready" }
  | { t: "off"; id: string; stat?: Stat }
  | { t: "problem"; id: string; line: number; text: string }
  | { t: "shot"; n: number; png: ArrayBuffer | null };
