// 1コマ前の自分の絵を受け取る箱（ADR 0049 判断3）を動かす。絵を2枚持ち、前のコマを読みながら、もう1枚に次のコマを描く。Worker の中でだけ使う。
import { logicalSize } from "./effect";
import type { Given, Gl, Program, Sheet } from "./gl";
import type { Clock } from "./net";
import { COPY } from "./shader";
import type { Touch } from "./touch";

/** 1秒に進める回数。画面の速さが違っても、同じ速さで消えるように、いつもこの刻みで進める */
export const RATE = 60;
/** 1コマで進める、いちばん多い回数。1秒15コマまでなら、本当の速さで進む。それより遅い PC では、ゆっくり進める（取り戻そうとすると、もっと遅くなる） */
const MOST = 4;
/** 縦の点の数（画面の縦の長さが 2 のとき）。大きな画面でも、覚える計算の重さは変わらない */
const TALL = 360;

/** 1回分の時計と、触った線 */
export type Lap = { clock: Clock; touch: Record<string, Given> };
/** 時計と指。1つのエフェクトの、覚える箱どうしで同じものを使う */
export class Pace {
  private ticks = 0;
  private hand: number[] | null = null;
  /** 前に進めてから今までで、いちばん強い触り方 */
  private most: Touch = 0;
  restart() {
    [this.ticks, this.hand, this.most] = [0, null, 0];
  }
  /** 触り方が変わるたびに、コマを待たずに受け取る。1コマの間に、離して触り直したり、押して離したりしても、取りこぼさない */
  feel(touch: Touch) {
    if (!touch) [this.hand, this.most] = [null, 0]; // 次に触った所を、前の場所とつながない
    else if (touch > this.most) this.most = touch;
  }
  /** 前のコマからの時間を、決まった刻みに分ける */
  laps(clock: Clock, width: number, height: number): Lap[] {
    this.feel(clock.touch);
    const to = Math.floor(clock.time * RATE + 0.001), from = Math.max(Math.min(this.ticks, to), to - MOST);
    this.ticks = to;
    if (from === to) return [];
    const { most } = this, { w, h } = logicalSize(width, height), at = [(clock.mouse[0] * 2 - 1) * (w / 720), (1 - clock.mouse[1] * 2) * (h / 720)], was = this.hand ?? at;
    this.hand = clock.touch ? at : null;
    this.most = 0;
    return Array.from({ length: to - from }, (_, i) => {
      const time = (from + i + 1) / RATE;
      return { clock: { ...clock, time, keyTime: Math.max(clock.keyTime - (clock.time - time), 0) }, touch: { touchLine: [...(i ? at : was), ...at], touchHow: [most ? 1 : 0, most === 2 ? 1 : 0] } };
    });
  }
}

export class Memory {
  /** いまの絵・次に描く絵・ほかの箱に見せる写し */
  private sheets: [Sheet, Sheet, Sheet] | null = null;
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
      const give = giver(clock), was = s[0].tex;
      this.gl.drawOn(s[1], this.program, (name) => (name === `was${this.id}` ? was : touch[name] ?? give(name)));
      [s[0], s[1]] = [s[1], s[0]];
    }
    this.gl.drawOn(s[2], copy, () => s[0].tex);
  }
  close() {
    this.sheets?.forEach((s) => this.gl.dropSheet(s));
    this.sheets = null;
  }
}
