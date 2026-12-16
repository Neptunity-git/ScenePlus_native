// つながった箱を動かす。JavaScript の箱は Canvas 2D で絵にしてから、シェーダーに渡す。Worker の中でだけ使う。
import { logicalSize } from "./effect";
import type { Given, Gl, Program } from "./gl";
import { boxOf, liveWires, nodeOf, toOf, typeOf, upstream, valueOf, type Graph, type Node, type Value, type Wire } from "./graph";
import { readerShader, type Trouble } from "./shader";

/** いまの時刻と、キーとマウス。mouse は、左上が 0,0、右下が 1,1 */
export type Clock = { time: number; keyTime: number; keyCount: number; keyHeld: number; endTime: number; mouse: readonly [number, number] };

type Draw = (...args: unknown[]) => void;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const hex = (c: ArrayLike<number>) => "#" + [0, 1, 2].map((i) => Math.round(Math.min(Math.max(c[i]!, 0), 1) * 255).toString(16).padStart(2, "0")).join("");

/** エラーの場所を、使う人のコードの行の番号にする（new Function が前に足す3行を引く） */
export function troubleOf(e: unknown, box: number): Trouble {
  const err = e as Error, m = String(err?.stack).match(/<anonymous>:(\d+):\d+/), raw = String(err?.message ?? e);
  return { box, line: m ? Math.max(Number(m[1]) - 3, 0) : 0, raw, text: raw };
}

/** JavaScript の箱1つを、筆（Canvas 2D）で描く */
export class JsBox {
  private draw: Draw | null = null;
  private last = 0;
  closed = false;
  constructor(public node: Node, readonly ctx: OffscreenCanvasRenderingContext2D) {}
  /** 最初からにする。コードの外がわの変数（粒の場所など）も作り直す。書き間違いがあれば、例外を投げる */
  restart() {
    this.draw = null;
    this.draw = new Function(`"use strict";\n${this.node.code}\nreturn draw;`)() as Draw;
    [this.last, this.closed] = [0, false];
  }
  /** wired：線で受け取った値 */
  paint(clock: Clock, wired: Record<string, Value> = {}) {
    const { ctx, node } = this, { width, height } = ctx.canvas, { scale, w, h } = logicalSize(width, height);
    ctx.reset();
    if (!this.draw) return;
    ctx.scale(scale, scale);
    const given: Record<string, unknown> = {
      ctx, w, h, time: clock.time, dt: Math.min(Math.max(clock.time - this.last, 0), 0.1), keyTime: clock.keyTime, keyCount: clock.keyCount, keyHeld: clock.keyHeld,
      mouse: { x: clock.mouse[0] * w, y: clock.mouse[1] * h }, endTime: clock.endTime, close: () => { this.closed = true; },
    };
    this.last = clock.time;
    this.draw(...boxOf(node).args.map((a) => (a.role === "given" ? given[a.name] : wired[a.name] ?? valueOf(node, a))));
  }
}

type Js = { box: JsBox; tex: WebGLTexture; wires: Wire[]; reader: Program | null };
/** 箱と線のまとまり1つ。どのシェーダーで描くかは、使う側が決める */
export class Net {
  private wires: Wire[];
  private js = new Map<number, Js>();
  constructor(private gl: Gl, public graph: Graph) {
    this.wires = liveWires(graph);
  }
  /** ids を描くのに要る JavaScript の箱を用意する。old があれば、同じコードの箱は、覚えているもの（粒の場所など）ごと受け取る */
  open(ids: number[], old?: Net): Trouble[] {
    const troubles: Trouble[] = [];
    for (const id of upstream(ids, this.wires)) {
      const n = nodeOf(this.graph, id)!;
      if (n.kind !== "js" || this.js.has(id)) continue;
      const before = old?.js.get(id), wires = this.wires.filter((w) => w.to === id);
      let box = before?.box;
      if (box?.node.code === n.code) box.node = n;
      else {
        box = new JsBox(n, new OffscreenCanvas(1, 1).getContext("2d")!);
        try {
          if (!boxOf(n).problem) box.restart();
        } catch (e) {
          troubles.push({ ...troubleOf(e, id), line: 0, text: "JavaScript の書き方がおかしいです（カッコや , の抜け？）" });
        }
      }
      if (before) old!.js.delete(id);
      const reader = wires.length && !this.broken(wires.map((w) => w.from)) ? this.gl.compile(readerShader(this.graph, wires)) : null;
      this.js.set(id, { box, tex: before?.tex ?? this.gl.texture(), wires, reader: reader && !Array.isArray(reader) ? reader : null });
    }
    return troubles;
  }
  /** 値だけを入れ替える */
  tune(graph: Graph) {
    this.graph = graph;
    for (const [id, j] of this.js) j.box.node = nodeOf(graph, id)!;
  }
  /** 上流に、読み取れない箱がある */
  broken(ids: number[]): boolean {
    return upstream(ids, this.wires).some((id) => boxOf(nodeOf(this.graph, id)!).problem);
  }
  /** JavaScript の箱を、最初からにする */
  restart() {
    for (const { box } of this.js.values()) {
      try { box.restart(); } catch { /* 書き間違いは、open が知らせている */ }
    }
  }
  /** JavaScript の箱が close() を呼んだ */
  get closed() {
    return [...this.js.values()].some((j) => j.box.closed);
  }
  get programs() {
    return [...this.js.values()].map((j) => j.reader);
  }

  /** JavaScript の箱を、1コマ進める。width×height は、絵の点の数 */
  step(clock: Clock, width: number, height: number): Trouble[] {
    const troubles: Trouble[] = [], give = this.giver(clock, width, height);
    for (const [id, j] of this.js) { // 上流から順に入っている
      const { canvas } = j.box.ctx;
      if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
      try {
        j.box.paint(clock, j.reader ? this.wired(j, j.reader, give) : {});
      } catch (e) {
        const t = troubleOf(e, id);
        troubles.push({ ...t, text: `動かしている途中で止まりました：${t.raw}` });
      }
      this.gl.upload(j.tex, canvas as OffscreenCanvas);
    }
    return troubles;
  }
  /** シェーダーの中の数と色を読み戻して、JavaScript に渡す形にする */
  private wired({ box, wires }: Js, reader: Program, give: (name: string) => Given) {
    const data = this.gl.read(reader, wires.length, give), out: Record<string, Value> = {};
    wires.forEach((w, i) => {
      const a = boxOf(box.node).inputs.find((x) => x.name === w.slot)!, c = data.subarray(i * 4, i * 4 + 3), from = valueOf(box.node, a);
      out[w.slot] = typeOf(this.graph, w) === "color" ? hex(c) : Number(from) + (toOf(box.node, a) - Number(from)) * c[0]!;
    });
    return out;
  }
  /** 描く。give で、シェーダーに渡すものを足せる */
  draw(program: Program, clock: Clock, width: number, height: number, more: Record<string, Given> = {}) {
    const give = this.giver(clock, width, height);
    this.gl.draw(program, width, height, (name) => more[name] ?? give(name));
  }
  /** シェーダーの uniform の名前から、入れるものを引く */
  private giver(clock: Clock, width: number, height: number): (name: string) => Given {
    const { w, h } = logicalSize(width, height);
    const { time, keyTime, keyCount, keyHeld, endTime } = clock, basic: Record<string, Given> = { time, keyTime: Math.min(keyTime, 99), keyCount, keyHeld, endTime, mouse: [clock.mouse[0], 1 - clock.mouse[1]], screenEdge: [w / 720, h / 720] };
    return (name) => {
      const own = /^(tex|p|q)(\d+)_?(.*)$/.exec(name);
      if (!own) return basic[name];
      const id = Number(own[2]);
      if (own[1] === "tex") return this.js.get(id)?.tex;
      const n = nodeOf(this.graph, id), a = n && boxOf(n).inputs.find((x) => x.name === own[3]);
      if (!n || !a) return undefined;
      const v = own[1] === "q" ? toOf(n, a) : valueOf(n, a);
      return a.type === "color" ? rgb(String(v)) : Number(v);
    };
  }
  close() {
    for (const j of this.js.values()) this.gl.drop(j.tex);
    this.js.clear();
  }
}
