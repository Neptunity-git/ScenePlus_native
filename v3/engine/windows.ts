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
export const readsWindows = (code: string) => /\bwindow(Top|TopWas|Move)\b/.test(stripComments(code));
export const usesWindows = (g: Graph & { html?: unknown }) => !g.html && onScreen(g).some((n) => readsWindows(n.code));

/** ウィンドウの上に積もるもの（箱「積もる」のように、動く前のふちも調べるもの） */
export const pilesUp = (g: Graph & { html?: unknown }) => !g.html && onScreen(g).some((n) => /\bwindowTopWas\b/.test(stripComments(n.code)));

/** 画面の下に、はしからはしまで付いているもの（タスクバー）は、ウィンドウではなく、地面とみる */
const isGround = ([left, top, right, bottom]: Rect) => right - left > 0.9 && bottom > 0.995 && top > 0.8;
/** 地面の高さ。タスクバーがあって、ほかのウィンドウにおおわれていなければ、その上のふち。無ければ、画面の下 */
export function floorOf(rects: readonly Rect[], h: number): number {
  const i = rects.findIndex(isGround), top = rects[i]?.[1];
  if (top === undefined) return -h;
  return rects.slice(0, i).some(([l, t, r, b]) => l <= 0.01 && t < top && r >= 0.99 && b > 0.99) ? -h : (1 - top * 2) * h;
}
/** 見えている上のふちを、左はし・右はし・高さ・何番目のウィンドウか、の4つずつの並びにする。w・h は、画面の端の場所（screenEdge）。真ん中が 0,0 で、上が +。
 * 手前のウィンドウに隠れた所は、切り取る。空いた所は 0 のまま（左はしと右はしが同じなら、終わりの印） */
export function ledgesOf(rects: readonly Rect[], w: number, h: number): Float32Array {
  const out = new Float32Array(LEDGES * 4);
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
      out.set([x0, x1, (1 - top * 2) * h, i], n++ * 4);
    }
  });
  return out;
}

/** 覚える絵の、縦の点の数の半分（memory.ts の TALL の半分）。動いた分は、この点の数にそろえる。そろえないと、乗っているものが、動くたびにぼける */
const DOTS = 180;
const NONE = [0, 0, 0, 0];
/** 速さをならす強さ。場所の知らせは、コマごとに多かったり少なかったりする。そのむらを、急に動いたことにしないように、2回ならす（小さいほど、なめらか） */
const SMOOTH = 0.35;
/** raw：1回ならした速さ。speed：もう1回ならした速さ */
type Going = { rect: Rect; raw: [number, number]; speed: [number, number] };
/** 今のウィンドウが、前のどれだったか。from：前の並びの何番目か / whole：大きさが同じ（動いただけ）。前に無ければ null。
 * 同じ大きさで、いちばん近いもの。大きさを変えている途中なら、左上か右上が同じもの */
export function pairs(was: readonly Rect[], now: readonly Rect[]): ({ from: number; whole: boolean } | null)[] {
  const size = (r: Rect, k: 0 | 1) => r[k + 2]! - r[k]!, off = (a: Rect, b: Rect) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const like = (a: Rect, b: Rect) => Math.abs(size(a, 0) - size(b, 0)) < 0.002 && Math.abs(size(a, 1) - size(b, 1)) < 0.004;
  const rest = was.map((rect, from) => ({ rect, from }));
  return now.map((rect) => {
    const near = rest.filter((o) => like(o.rect, rect)).sort((a, b) => off(a.rect, rect) - off(b.rect, rect))[0];
    const hit = near ?? rest.filter((o) => Math.min(Math.abs(o.rect[0] - rect[0]), Math.abs(o.rect[2] - rect[2])) < 0.002 && Math.abs(o.rect[1] - rect[1]) < 0.1)[0];
    if (!hit) return null;
    rest.splice(rest.indexOf(hit), 1);
    return { from: hit.from, whole: !!near };
  });
}
/** ウィンドウの動きを、1/60 秒ごとに追う。乗っているものを一緒に運び、急に動いたときに振り落とすのに使う */
export class Drift {
  private last: Going[] | null = null;
  restart() {
    this.last = null;
  }
  /** 1回分進める。ふちごとに、動いた分（ride の xy。画面の点にそろえてある）と、前の速さ・速さの変わり方（speed の xy と zw。1回に動く点の数）を出す */
  step(rects: readonly Rect[], w: number, h: number): Record<"windowLedge[0]" | "windowRide[0]" | "windowSpeed[0]", { four: Float32Array }> & { windowFloor: number } {
    const ledge = ledgesOf(rects, w, h), ride = new Float32Array(LEDGES * 4), speed = new Float32Array(LEDGES * 4), last = this.last ?? [], found = pairs(last.map((o) => o.rect), rects);
    const x = (r: Rect) => Math.round(r[0] * 2 * w * DOTS), y = (r: Rect) => Math.ceil((1 - r[1]) * 2 * h * DOTS - 0.5);
    const moves = rects.map((rect, i) => {
      const pair = found[i], was = pair && last[pair.from], near = pair?.whole;
      if (!was) return { rect, raw: [0, 0] as [number, number], speed: [0, 0] as [number, number], ride: NONE, change: NONE };
      const go = [near ? (rect[0] - was.rect[0]) * 2 * w * DOTS : 0, (was.rect[1] - rect[1]) * 2 * h * DOTS];
      const ease = (from: number[], to: number[]) => from.map((v, k) => v + (to[k]! - v) * SMOOTH) as [number, number];
      const raw = ease(was.raw, go), now = ease(was.speed, raw);
      return { rect, raw, speed: now, ride: [near ? (x(rect) - x(was.rect)) / DOTS : 0, (y(rect) - y(was.rect)) / DOTS, 0, 0], change: [...was.speed, now[0] - was.speed[0], now[1] - was.speed[1]] };
    });
    for (let i = 0; i < LEDGES && ledge[i * 4 + 1]! > ledge[i * 4]!; i++) {
      const m = moves[ledge[i * 4 + 3]!]!;
      ride.set(m.ride, i * 4);
      speed.set(m.change, i * 4);
    }
    this.last = moves;
    return { "windowLedge[0]": { four: ledge }, "windowRide[0]": { four: ride }, "windowSpeed[0]": { four: speed }, windowFloor: floorOf(rects, h) };
  }
}
/** 前のコマと今のコマの間を、k（0〜1）の所で分ける。数が違うときは、今のまま */
export const between = (was: readonly Rect[], now: readonly Rect[], k: number): readonly Rect[] =>
  k >= 1 || was.length !== now.length ? now : now.map((r, i) => r.map((v, n) => was[i]![n]! + (v - was[i]![n]!) * k) as Rect);

/** 立っているとみる、ふちとのずれ（JavaScript の箱の、画面の点）。小数の端数で、落ちてしまわないように */
const NEARLY = 2;
/** JavaScript の箱に渡す、ウィンドウの場所の道具（ADR 0052 判断8）。x・y・返す数は、ctx で描く場所と同じ数え方。
 * windowTop：真下にある、いちばん近い上のふち（無ければ、画面の下かタスクバー）まで、あと何点か。地面より下では、とても大きい数
 * windowMove：その点がふちに立っているとき、そのウィンドウが前のコマから動いた分。立っていなければ 0 */
export function footing(was: readonly Rect[], now: readonly Rect[], w: number, h: number) {
  const px = (rects: readonly Rect[]) => {
    const all = ledgesOf(rects, w / 720, h / 720), list: { left: number; right: number; y: number; which: number }[] = [];
    for (let i = 0; i < LEDGES && all[i * 4 + 1]! > all[i * 4]!; i++) list.push({ left: w / 2 + all[i * 4]! * 360, right: w / 2 + all[i * 4 + 1]! * 360, y: h / 2 - all[i * 4 + 2]! * 360, which: all[i * 4 + 3]! });
    return list;
  };
  const ledges = px(now), floor = h / 2 - floorOf(now, h / 720) * 360, before = was === now ? [] : px(was), found = before.length ? pairs(was, now) : [];
  return {
    windowTop: (x: number, y: number) => Math.min(...[...ledges.filter((l) => x > l.left && x < l.right).map((l) => l.y), floor].map((top) => (top - y >= -NEARLY ? top - y : 99 * 360))),
    windowMove(x: number, y: number) {
      const on = before.find((l) => x > l.left && x < l.right && Math.abs(l.y - y) <= NEARLY), i = on ? found.findIndex((p) => p?.from === on.which) : -1;
      if (!on || i < 0) return { x: 0, y: 0 };
      const [a, b] = [was[on.which]!, now[i]!];
      return { x: found[i]!.whole ? (b[0] - a[0]) * w : 0, y: (b[1] - a[1]) * h };
    },
  };
}
