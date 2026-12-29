// 開いているウィンドウの場所を、箱に渡す形にする（ADR 0052）。受け取るのは、場所と大きさだけ。計算だけで、描かない。
import { onScreen, stripComments, type Graph } from "./graph";

/** ウィンドウ1つの、左・上・右・下。画面の左上が 0,0、右下が 1,1。手前のものから順に並べる */
export type Rect = [left: number, top: number, right: number, bottom: number];
/** 本物のウィンドウが無い所（一覧の絵・MONITOR・書き出した HTML）で使う、見本のウィンドウ */
export const DEMO: Rect[] = [[0.1, 0.5, 0.52, 0.9], [0.6, 0.3, 0.92, 0.72]];
/** 箱に渡す、上のふちの数。超えた分は使わない（奥のものから） */
export const LEDGES = 24;
/** 角の丸いところの、横の長さ（画面の高さの半分が 1） */
export const ROUND = 0.008;

/** 箱のコードが、ウィンドウの場所を使っているか */
export const readsWindows = (code: string) => /\bwindowTop\b/.test(stripComments(code));
export const usesWindows = (g: Graph & { html?: unknown }) => !g.html && onScreen(g).some((n) => readsWindows(n.code));

/** 画面の下に、はしからはしまで付いているもの（タスクバー）は、ウィンドウではなく、地面とみる */
const isGround = ([left, top, right, bottom]: Rect) => right - left > 0.9 && bottom > 0.995 && top > 0.8;
/** 地面の高さ。タスクバーがあって、ほかのウィンドウにおおわれていなければ、その上のふち。無ければ、画面の下 */
export function floorOf(rects: readonly Rect[], h: number): number {
  const i = rects.findIndex(isGround), top = rects[i]?.[1];
  if (top === undefined) return -h;
  return rects.slice(0, i).some(([l, t, r, b]) => l <= 0.01 && t < top && r >= 0.99 && b > 0.99) ? -h : (1 - top * 2) * h;
}
/** 見えている上のふちを、左はし・右はし・高さの並びにする。w・h は、画面の端の場所（screenEdge）。真ん中が 0,0 で、上が +。
 * 手前のウィンドウに隠れた所は、切り取る。空いた所は 0 のまま（左はしと右はしが同じなら、終わりの印） */
export function ledgesOf(rects: readonly Rect[], w: number, h: number): Float32Array {
  const out = new Float32Array(LEDGES * 3);
  let n = 0;
  const floor = floorOf(rects, h);
  rects.forEach((rect, i) => {
    const [left, top, right] = rect;
    if (top <= 0 || (1 - top * 2) * h <= floor || isGround(rect)) return;
    let open: [number, number][] = [[Math.max(left, 0), Math.min(right, 1)]];
    for (const [l, t, r, b] of rects.slice(0, i)) if (t < top && b > top) open = open.flatMap(([a, z]) => [[a, Math.min(z, l)], [Math.max(a, r), z]] as [number, number][]).filter(([a, z]) => z > a);
    for (const [a, z] of open) {
      const x0 = (a * 2 - 1) * w + (a === left ? ROUND : 0), x1 = (z * 2 - 1) * w - (z === right ? ROUND : 0);
      if (x1 - x0 < 0.02 || n >= LEDGES) continue;
      out.set([x0, x1, (1 - top * 2) * h], n++ * 3);
    }
  });
  return out;
}
