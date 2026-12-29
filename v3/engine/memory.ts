// 1コマ前の自分の絵を受け取る箱（ADR 0049 判断3）を動かす。絵を2枚持ち、前のコマを読みながら、もう1枚に次のコマを描く。Worker の中でだけ使う。
import { logicalSize } from "./effect";
import type { Given, Gl, Program, Sheet } from "./gl";
import type { Clock } from "./net";
import { COPY, NEAR } from "./shader";
import type { Touch } from "./touch";
import { between, Drift, type Rect } from "./windows";

/** 1秒に進める回数。画面の速さが違っても、同じ速さで消えるように、いつもこの刻みで進める */
export const RATE = 60;
/** 1コマで進める、いちばん多い回数。1秒15コマまでなら、本当の速さで進む。それより遅い PC では、ゆっくり進める（取り戻そうとすると、もっと遅くなる） */
const MOST = 4;
/** 縦の点の数（画面の縦の長さが 2 のとき）。大きな画面でも、覚える計算の重さは変わらない */
const TALL = 360;

/** 触り方ごとの、[なぞった・左・右・ホイールクリック] の強さ。右ボタンは戻すためのものなので、なぞったことにしない */
const HOW: Record<Touch, number[]> = [[0, 0, 0, 0], [1, 0, 0, 0], [1, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 1]];
/** 1回分の時計と、触った線・ウィンドウの動き */
export type Lap = { clock: Clock; touch: Record<string, Given> };
/** 時計と指。1つのエフェクトの、覚える箱どうしで同じものを使う */
export class Pace {
  private ticks = 0;
  private hand: number[] | null = null;
  private rects: readonly Rect[] | null = null;
  private drift = new Drift();
  restart() {
    [this.ticks, this.hand, this.rects] = [0, null, null];
    this.drift.restart();
  }
  /** 指が離れた。1コマの間に触り直しても、次に触った所を、前の場所とつながない */
  lift() {
    this.hand = null;
  }
  /** 前のコマからの時間を、決まった刻みに分ける */
  laps(clock: Clock, width: number, height: number): Lap[] {
    if (!clock.touch) this.lift();
    const to = Math.floor(clock.time * RATE + 0.001), from = Math.max(Math.min(this.ticks, to), to - MOST);
    this.ticks = to;
    if (from === to) return [];
    const { w, h } = logicalSize(width, height), at = [(clock.mouse[0] * 2 - 1) * (w / 720), (1 - clock.mouse[1] * 2) * (h / 720)], was = this.hand ?? at;
    this.hand = clock.touch ? at : null;
    const { windows } = clock, before = this.rects ?? windows;
    this.rects = windows ?? null;
    const along = (k: number) => at.map((v, n) => was[n]! + (v - was[n]!) * k);
    return Array.from({ length: to - from }, (_, i) => {
      const time = (from + i + 1) / RATE;
      return { clock: { ...clock, time, keyTime: Math.max(clock.keyTime - (clock.time - time), 0) }, touch: { touchLine: [...along(i / (to - from)), ...along((i + 1) / (to - from))], touchHow: HOW[clock.touch], ...(windows && this.drift.step(between(before!, windows, (i + 1) / (to - from)), w / 720, h / 720)) } };
    });
  }
}

export class Memory {
  /** いまの絵・次に描く絵・ほかの箱に見せる写し */
  private sheets: [Sheet, Sheet, Sheet] | null = null;
  /** どこに何かあるかの、粗い地図（lastNear を使う箱だけ） */
  private maps: [Sheet, Sheet] | null = null;
  constructor(private gl: Gl, readonly id: number, /** 書き間違いがあれば null。その間は、何も描かない */ public program: Program | null) {}
  get tex(): WebGLTexture | undefined {
    return this.sheets?.[2].tex;
  }
  restart() {
    this.sheets?.forEach((s) => this.gl.wipe(s));
  }
  /** width×height は、画面の点の数。描く面の細かさを落としただけのときは、覚えたものを捨てない（端数で、1点ほどずれる） */
  private fit(width: number, height: number): [Sheet, Sheet, Sheet] {
    const { w, h } = logicalSize(width, height), size = [w, h].map((n) => Math.round((n / 720) * TALL)) as [number, number], [old] = this.sheets ?? [];
    if (old && Math.abs(old.width - size[0]) < 5 && Math.abs(old.height - size[1]) < 5) return this.sheets!;
    this.close();
    this.sheets = [this.gl.sheet(...size, true), this.gl.sheet(...size, true), this.gl.sheet(...size, false)];
    this.restart();
    return this.sheets;
  }
  step(laps: Lap[], width: number, height: number, giver: (clock: Clock) => (name: string) => Given) {
    const s = this.fit(width, height), copy = this.gl.compile(COPY);
    if (!this.program || !laps.length || Array.isArray(copy)) return;
    for (const { clock, touch } of laps) {
      const give = giver(clock), was = s[0].tex, near = this.program.uniforms.has("nearMap") ? this.map(s[0]) : undefined;
      this.gl.drawOn(s[1], this.program, (name) => (name === `was${this.id}` ? was : name === "nearMap" ? near : touch[name] ?? give(name)));
      [s[0], s[1]] = [s[1], s[0]];
    }
    this.gl.drawOn(s[2], copy, () => s[0].tex);
  }
  private map(now: Sheet): WebGLTexture | undefined {
    const near = this.gl.compile(NEAR), size = [Math.ceil(now.width / 10), Math.ceil(now.height / 10)] as const, m = (this.maps ??= [this.gl.sheet(...size, false), this.gl.sheet(...size, false)]);
    if (Array.isArray(near)) return undefined;
    this.gl.drawOn(m[0], near, (name) => (name === "was" ? now.tex : 0));
    this.gl.drawOn(m[1], near, (name) => (name === "was" ? m[0].tex : 1));
    return m[1].tex;
  }
  close() {
    for (const s of [...(this.sheets ?? []), ...(this.maps ?? [])]) this.gl.dropSheet(s);
    this.sheets = this.maps = null;
  }
}
