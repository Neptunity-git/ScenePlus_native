// 透明な背景の連番画像と、コマ割り画像の段取り（ADR 0028・0032）。描くのは worker.ts、ここは決まりごとだけ。
import type { How } from "./effect";
import { FADE } from "./turn";

/** 連番画像の大きさと、1秒のコマ数。描くのは、アプリと同じ 1秒60回 */
export const FILM = { width: 1920, height: 1080, fps: 30, steps: 60 } as const;
/** これより長いものは、ここで切る（秒） */
export const LONGEST = 10;
/** 叩いてから離すまで（秒）。「押している間」のものだけは、選んだ秒だけ押す */
const TAP = 0.1;
/** コマ割り画像に入れる、いちばん多いコマの数と、1マスの幅。8×8 なら 4096×2304 */
export const SHEET = { most: 64, cell: 512 } as const;

/** 叩き方。いつ離すか、もう一度叩くか（秒） */
export function planOf(how: How): { release: number; again: number | null } {
  if (how.mode === "hold") return { release: how.seconds, again: null };
  if (how.mode === "toggle") return { release: TAP, again: how.seconds };
  return { release: TAP, again: null };
}
/** だいたい何秒になるか。進み具合を見せるためだけに使う */
export function lengthOf(how: How): number {
  if (how.mode === "self") return LONGEST;
  return Math.min(how.seconds + (how.usesEnd ? how.outSeconds : 0) + FADE, LONGEST);
}

/** 部品の一覧 */
export type FilmPart =
  | { is: "frame"; n: number; png: ArrayBuffer }
  | { is: "sheet"; cols: number; rows: number; count: number; png: ArrayBuffer }
  /** 終わった。cut：長すぎて切った */
  | { is: "end"; frames: number; cut: boolean };

/** コマ割り画像に入れるコマを、等しい間隔で残していく。多すぎたら1つおきに減らし、間隔を倍にする */
export class Thinner<T> {
  list: { n: number; v: T }[] = [];
  private every = 1;
  constructor(private most: number, private drop: (v: T) => void = () => {}) {}
  /** n 番目のコマを入れるか。入れるなら put を呼ぶ */
  wants(n: number) {
    return n % this.every === 0;
  }
  put(n: number, v: T) {
    this.list.push({ n, v });
    if (this.list.length <= this.most) return;
    this.list = this.list.filter((x, i) => i % 2 === 0 || (this.drop(x.v), false));
    this.every *= 2;
  }
}
/** 格子の形。空いたマスが残らないように、入れるコマを選び直す（Unity は空いたマスも再生してしまう） */
export function gridOf(count: number): { cols: number; rows: number; picks: number[] } {
  if (count <= 0) return { cols: 0, rows: 0, picks: [] };
  const cols = Math.ceil(Math.sqrt(count)), rows = Math.max(Math.floor(count / cols), 1), m = Math.min(cols * rows, count);
  const picks = m === 1 ? [0] : Array.from({ length: m }, (_, i) => Math.round((i * (count - 1)) / (m - 1)));
  return { cols: Math.min(cols, m), rows, picks };
}
/** 1マスの大きさ。縦横の比は元のまま */
export const cellOf = (width: number, height: number) => ({ width: SHEET.cell, height: Math.max(Math.round((SHEET.cell * height) / width), 1) });
