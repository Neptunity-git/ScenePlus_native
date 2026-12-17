// 外の画面（透明な画面・パネル）と、箱専用の小窓と、その中の Worker のやりとり
import type { Effect } from "./effect";
import type { Graph } from "./graph";
import type { Trouble } from "./shader";

/** 画面の中の場所。左上が 0,0、右下が 1,1 */
export type At = [x: number, y: number];
export type ShotSize = { at: number; width: number; height: number };

/** 作っている途中のものを、箱ごとの小さな絵にする係（lab）へ */
export type ToLab =
  | { t: "open"; effect: Effect }
  | { t: "press"; key: string; mouse: At }
  | { t: "release"; key: string }
  | { t: "mouse"; mouse: At }
  /** 道具箱の絵を作る。node は、見せる箱 */
  | { t: "tiles"; list: Tile[] }
  /** マウスを乗せている間だけ、道具箱の絵を動かす */
  | { t: "hover"; key: string | null };
export type Tile = { key: string; graph: Graph; node: number };
export type FromLab =
  | { t: "face"; id: number; face: ImageBitmap }
  | { t: "tile"; key: string; face: ImageBitmap }
  /** うまく動かないところの、全部 */
  | { t: "troubles"; all: Trouble[] };

/** Worker へ */
export type ToWorker =
  | { t: "start"; effect: Effect; canvas: OffscreenCanvas }
  | { t: "shot"; effect: Effect; size: ShotSize }
  | { t: "lab"; m: ToLab }
  | { t: "size"; width: number; height: number }
  | { t: "tune"; effect: Effect }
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
  | { t: "lab"; m: FromLab }
  | { t: "pong" };

/** 小窓へ */
export type ToBoxes =
  | { t: "load"; effect: Effect }
  | { t: "unload"; id: string }
  | { t: "tune"; effect: Effect }
  | { t: "shot"; n: number; effect: Effect; size: ShotSize }
  | { t: "lab"; m: ToLab | { t: "close" } }
  | { t: "mouse"; mouse: At }
  | { t: "press"; id: string; mouse: At; at: number }
  | { t: "release" | "hurry" | "stop"; id: string };
/** 小窓から */
export type FromBoxes =
  | { t: "ready" }
  | { t: "off"; id: string; stat?: Stat }
  | { t: "problem"; id: string; line: number; text: string }
  | { t: "lab"; m: FromLab }
  | { t: "shot"; n: number; png: ArrayBuffer | null };
