// カメラに映ったものを、箱に渡す形にする（ADR 0057）。計算だけで、カメラは開かない（開くのは webcam.ts）。
import { onScreen, stripComments, type Graph } from "./graph";

/** 動いた所と、動きの大きさ。x と y は mouse と同じ数え方（左下が 0,0、右上が 1,1）、power は 0〜1 */
export type Move = [x: number, y: number, power: number];
/** カメラのいまのようす。live でなければ、本物は使わずに、見本の人影で動かす。live なのに frame が無ければ、何も映っていない。frame は、上下を逆にしてある（WebGL の向き） */
export type Seen = { t: "camera"; live: boolean; frame: ImageBitmap | null; move: Move };
export const STILL: Move = [0.5, 0.5, 0];
/** 本物のカメラは使わない */
export const SAMPLE: Seen = { t: "camera", live: false, frame: null, move: STILL };
/** 本物のカメラを使うが、まだ何も映っていない */
export const DARK: Seen = { t: "camera", live: true, frame: null, move: STILL };

/** 見本の人影の、振っている手の動き。shader.ts の cameraSample・page/camera.js と同じ計算 */
export function demoMove(time: number): Move {
  return [0.66 + 0.12 * Math.sin(time * 3), 0.62 + 0.06 * Math.cos(time * 1.7), 0.25 + 0.5 * Math.abs(Math.cos(time * 3))];
}
/** JavaScript の箱に渡す形。場所は、mouse と同じく、画面の点で数える */
export const namedMove = ([x, y, power]: Move, w: number, h: number) => ({ x: x * w, y: (1 - y) * h, power });

/** 箱のコードが、カメラを使っているか */
export const readsCamera = (code: string) => /\bcamera(Image|Before|Move)\b/.test(stripComments(code));
/** エフェクトが、カメラを使うか。all：画面につながっていない箱も数える（作る画面では、箱ごとの絵にも、本物を出すため） */
export const usesCamera = (g: Graph & { html?: unknown }, all = false) => !g.html && (all ? g.nodes : onScreen(g)).some((n) => readsCamera(n.code));

/** 1コマずつの小さな絵（RGBA の並び）から、どこが、どれだけ動いたかを出す。絵そのものは、次のコマと比べるまでしか持たない */
export class Motion {
  private was: Float32Array | null = null;
  private now: Move = STILL;
  constructor(private width: number, private height: number) {}
  /** 鏡のように見せるので、左右は逆にして数える */
  take(rgba: ArrayLike<number>): Move {
    const { width, height, was } = this, count = width * height, light = new Float32Array(count);
    for (let i = 0; i < count; i++) light[i] = (rgba[i * 4]! + rgba[i * 4 + 1]! + rgba[i * 4 + 2]!) / 765;
    this.was = light;
    if (!was) return this.now;
    // 部屋の明るさや、カメラの明るさの合わせ直しで、全体が同じだけ変わった分は、動きと見ない
    let shift = 0;
    for (let i = 0; i < count; i++) shift += light[i]! - was[i]!;
    shift /= count;
    let sum = 0, x = 0, y = 0;
    for (let i = 0; i < count; i++) {
      const d = Math.max(Math.abs(light[i]! - was[i]! - shift) - NOISE, 0);
      sum += d;
      x += d * (1 - ((i % width) + 0.5) / width);
      y += d * (1 - (Math.floor(i / width) + 0.5) / height);
    }
    // 画面の1割ほどが大きく変わったら 1。急に増え、なめらかに減る
    const power = Math.min((sum / count) * 40, 1), before = this.now, near = power > 0.02 ? 0.35 : 0;
    const ease = (a: number, b: number) => a + (b - a) * near;
    this.now = [near ? ease(before[0], x / sum) : before[0], near ? ease(before[1], y / sum) : before[1], power > before[2] ? before[2] + (power - before[2]) * 0.6 : before[2] * 0.85 + power * 0.15];
    return this.now;
  }
}
/** これより小さい明るさの違いは、カメラのざらつきとみる */
const NOISE = 0.04;
