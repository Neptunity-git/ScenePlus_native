// HTML をまるごとエフェクトにしたとき（ADR 0012 判断3・4）の、外の画面と、そのページとのやりとり。
// ページは隔離してあり、何を送ってくるか分からない。受け取る側（pages.ts）で、形を確かめる。
import type { At } from "./messages";

/** ページで起きたこと。error：コードのまちがい / missing：読めなかったファイル / blocked：外と通信しようとした */
export type PageNote = { is: "error" | "missing" | "blocked"; text: string; line: number };

export type ToPage =
  | { t: "down" | "up"; code: string; mouse: At }
  | { t: "mouse"; mouse: At }
  | { t: "ping" }
  /** ページの中の canvas を、小さな絵にする */
  | { t: "shoot"; n: number; width: number; height: number };
export type FromPage =
  | { t: "ready" }
  | { t: "close" }
  | { t: "pong" }
  | { t: "note"; note: PageNote }
  | { t: "shot"; n: number; png: ArrayBuffer | null };
