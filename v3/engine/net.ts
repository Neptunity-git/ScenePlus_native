// つながった箱を動かす。JavaScript の箱は、Canvas 2D で描いた絵と、return で返した数・色を、シェーダーに渡す。前のコマを覚える箱は、描いておいた絵を渡す。Worker の中でだけ使う。
import { DARK, namedMove, STILL, type Move, type Seen } from "./camera";
import { UNSEEN, type Desktop } from "./desktop";
import { logicalSize } from "./effect";
import type { Given, Gl, Program } from "./gl";
import { boxOf, keeps, liveWires, nodeOf, photoOf, returnsOf, takesPhoto, toOf, typeOf, upstream, valueOf, type Graph, type Node, type Out, type Value, type Wire } from "./graph";
import { Memory, Pace } from "./memory";
import type { At } from "./messages";
import { SAMPLE_PHOTO } from "./photo";
import { pictureOf } from "./picture";
import { memoryShader, PAST_POINTS, PAST_SECONDS, readerShader, type Trouble } from "./shader";
import { named, QUIET, type Sound } from "./sound";
import type { Hand } from "./touch";
import { floorOf, footing, ledgesOf, readsWindows, usesWindows, type Rect } from "./windows";

/** いまの時刻と、キーとマウス。mouse は、左上が 0,0、右下が 1,1。touch は、触った所を覚える箱だけが使う */
/** keyPlace：最後に叩いたキーの場所（keyplace.ts） */
export type Clock = { time: number; keyTime: number; keyCount: number; keyHeld: number; keyPlace: At; endTime: number; /** 開いているウィンドウ（windows.ts）。手前から順。無ければ、画面の下だけ */ windows?: readonly Rect[]; /** 鳴っている音（sound.ts）。無ければ、何も鳴っていない */ sound?: Sound; /** カメラの前の動き（camera.ts）。無ければ、動いていない */ move?: Move; /** カメラの絵。無ければ、見本の人影 */ camera?: Seen; /** 画面の絵。無ければ、見本の画面 */ desktop?: Desktop } & Hand;

type Draw = (...args: unknown[]) => unknown;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const hex = (c: ArrayLike<number>) => "#" + [0, 1, 2].map((i) => Math.round(Math.min(Math.max(c[i]!, 0), 1) * 255).toString(16).padStart(2, "0")).join("");

/** エラーの場所を、使う人のコードの行の番号にする（new Function が前に足す3行を引く） */
export function troubleOf(e: unknown, box: number): Trouble {
  const err = e as Error, m = String(err?.stack).match(/<anonymous>:(\d+):\d+/), raw = String(err?.message ?? e);
  return { box, line: m ? Math.max(Number(m[1]) - 3, 0) : 0, raw, text: raw };
}

let pen: OffscreenCanvasRenderingContext2D | null = null;
/** "#f80"・"hsl(20 100% 50%)" のような、Web の色の書き方を読む。読めなければ null */
function colorOf(v: unknown): number[] | null {
  if (typeof v !== "string") return null;
  if (/^#[0-9a-f]{6}$/i.test(v)) return rgb(v);
  pen ??= new OffscreenCanvas(1, 1).getContext("2d")!;
  const read = (first: string) => {
    pen!.fillStyle = first;
    pen!.fillStyle = v;
    return pen!.fillStyle as string;
  };
  const c = read("#000000"); // 読めない書き方なら、前の色のまま残る
  if (c !== read("#ffffff")) return null;
  return c.startsWith("#") ? rgb(c) : (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => Number(x) / 255);
}
/** 返したものが、数や色になっていないときの、直し方 */
const wrongValue = (o: Out, v: unknown) =>
  o.type === "color" ? `出口「${o.label}」が、色になっていません（"#ff9d3c" のような色を返してください）`
  : colorOf(v) ? `出口「${o.label}」は、色を返しているのに、数の出口になっています（コメントを「// ${o.label} = ${v}：説明」のようにすると、色の出口になります）`
  : `出口「${o.label}」が、数になっていません（0 で割った、名前を打ち間違えた、など）`;

/** JavaScript の箱1つを動かす。絵は筆（Canvas 2D）で描き、数と色は return で受け取る */
export class JsBox {
  private draw: Draw | null = null;
  private last = 0;
  /** 前のコマの、ウィンドウの場所 */
  private rects: readonly Rect[] | null = null;
  closed = false;
  /** 最後に返した数と色。色は [赤, 緑, 青] */
  values: Record<string, number | number[]> = {};
  /** 最後に返したもののうち、数や色になっていないところ。その間は、前の値を使う */
  wrong: string | null = null;
  /** グラフに出すための、これまでの値。覚えておく数は、あとから計算し直せない。作る画面でだけ使う */
  past: { at: number; values: JsBox["values"] }[] | null = null;
  /** ctx：絵を出さない箱には無い */
  constructor(public node: Node, readonly ctx: OffscreenCanvasRenderingContext2D | null) {
    this.clear();
  }
  private clear() {
    this.values = Object.fromEntries(returnsOf(this.node).map((o) => [o.name, o.type === "color" ? rgb(String(o.first)) : Number(o.first)]));
    this.wrong = null;
    if (this.past) this.past = [];
  }
  /** 最初からにする。コードの外がわの変数（粒の場所など）も作り直す。書き間違いがあれば、例外を投げる */
  restart() {
    this.draw = null;
    this.clear();
    this.draw = new Function(`"use strict";\n${this.node.code}\nreturn draw;`)() as Draw;
    [this.last, this.closed, this.rects] = [0, false, null];
  }
  /** wired：線で受け取った値 / size：画面の点の数 */
  paint(clock: Clock, wired: Record<string, Value> = {}, size: { width: number; height: number } = this.ctx!.canvas) {
    const { ctx, node } = this, { scale, w, h } = logicalSize(size.width, size.height);
    ctx?.reset();
    // 書き出した HTML（lang="ja"）と、同じ字体にする。決めないと、日本語版でない Windows では、漢字やかなの形が変わる
    if (ctx) (ctx as { lang?: string }).lang = "ja";
    const photo = pictureOf(node);
    if (!this.draw || photo?.image === null) return;
    ctx?.scale(scale, scale);
    if (ctx && photo) ctx.imageSmoothingQuality = "high"; // 大きな画像を小さく描いても、ざらつかないように
    const rects = clock.windows ?? [], ground = readsWindows(node.code) ? footing(this.rects ?? rects, rects, w, h) : {};
    this.rects = rects;
    const given: Record<string, unknown> = {
      ctx, w, h, time: clock.time, dt: Math.min(Math.max(clock.time - this.last, 0), 0.1), keyTime: clock.keyTime, keyCount: clock.keyCount, keyHeld: clock.keyHeld,
      mouse: { x: clock.mouse[0] * w, y: clock.mouse[1] * h }, mouseWheel: clock.wheel, soundPc: named((clock.sound ?? QUIET).pc), soundMic: named((clock.sound ?? QUIET).mic), cameraMove: namedMove(clock.move ?? STILL, w, h), keyPlace: { x: clock.keyPlace[0] * w, y: clock.keyPlace[1] * h }, endTime: clock.endTime, close: () => { this.closed = true; }, ...ground,
    };
    this.last = clock.time;
    this.take(this.draw(...boxOf(node).args.map((a) => (a.role === "given" ? given[a.name] : a.role === "photo" ? photo?.image : wired[a.name] ?? valueOf(node, a)))));
    if (!this.past) return;
    this.past.push({ at: clock.time, values: { ...this.values } });
    while (this.past.length > 2 && this.past[1]!.at < clock.time - PAST_SECONDS) this.past.shift();
  }
  /** 返したものを受け取る。途中で return したコマと、書いていない出口は、前の値のまま */
  private take(got: unknown) {
    const outs = returnsOf(this.node);
    this.wrong = null;
    if (!outs.length || typeof got !== "object" || got === null) return;
    for (const o of outs) {
      if (!(o.name in got)) continue;
      const v = (got as Record<string, unknown>)[o.name], n = typeof v === "boolean" ? Number(v) : v;
      const read = o.type === "color" ? colorOf(v) : typeof n === "number" && Number.isFinite(n) ? n : null;
      if (read === null) this.wrong ??= wrongValue(o, v);
      else this.values[o.name] = read;
    }
  }
  /** これまでの値を、左はしが PAST_SECONDS 秒前、右はしが now の、同じ間隔の点にする。出口ごとに PAST_POINTS 点ずつ並べる */
  pastRow(now: number): Float32Array {
    const outs = returnsOf(this.node), list = this.past?.length ? this.past : [{ at: now, values: this.values }], row = new Float32Array(outs.length * PAST_POINTS * 4);
    for (let x = 0, i = 0; x < PAST_POINTS; x++) {
      const at = now - PAST_SECONDS * (1 - x / (PAST_POINTS - 1));
      while (i < list.length - 1 && list[i + 1]!.at <= at) i++;
      outs.forEach((o, k) => row.set([list[i]!.values[o.name]!].flat(), (k * PAST_POINTS + x) * 4));
    }
    return row;
  }
}

/** tex：描いた絵（絵を出さない箱には無い） / wires：つながっている線 / read：そのうち、シェーダーから読み戻すもの / past：これまでの値 */
type Js = { box: JsBox; tex: WebGLTexture | null; wires: Wire[]; read: Wire[]; reader: Program | null; past: WebGLTexture | null };
/** 箱と線のまとまり1つ。どのシェーダーで描くかは、使う側が決める */
export class Net {
  private wires: Wire[];
  private js = new Map<number, Js>();
  private memories = new Map<number, Memory>();
  /** 動かす順（上流から）。JavaScript の箱と、前のコマを覚える箱 */
  private order: number[] = [];
  private pace = new Pace();
  /** keepPast：グラフのために、JavaScript の箱が返した数と色を、記録しておく */
  constructor(private gl: Gl, public graph: Graph, private keepPast = false) {
    this.wires = liveWires(graph);
  }
  /** ids を描くのに要る、JavaScript の箱と、前のコマを覚える箱を用意する。old があれば、同じコードの箱は、覚えているもの（粒の場所・触った跡など）ごと受け取る */
  open(ids: number[], old?: Net): Trouble[] {
    const troubles: Trouble[] = [];
    if (old) this.pace = old.pace;
    for (const id of upstream(ids, this.wires)) {
      const n = nodeOf(this.graph, id)!;
      if (keeps(n) && !this.memories.has(id)) {
        const made = this.broken([id]) ? null : this.gl.compile(memoryShader(this.graph, n)), memory = old?.memories.get(id) ?? new Memory(this.gl, id, null);
        if (nodeOf(old?.graph ?? this.graph, id)?.code !== n.code) memory.restart();
        memory.program = Array.isArray(made) ? null : made;
        // 上流の箱のまちがいは、その箱のところで知らせる
        if (Array.isArray(made)) troubles.push(...made.filter((t) => t.box === id || (t.box === 0 && !made.some((x) => x.box))).map((t) => ({ ...t, box: id })));
        old?.memories.delete(id);
        this.memories.set(id, memory);
        this.order.push(id);
      }
      if (n.kind !== "js" || this.js.has(id)) continue;
      this.order.push(id);
      const before = old?.js.get(id), wires = this.wires.filter((w) => w.to === id), read = wires.filter((w) => nodeOf(this.graph, w.from)!.kind !== "js");
      const paints = boxOf(n).outputs.some((o) => o.type === "image");
      let box = before?.box;
      if (box?.node.code === n.code) box.node = n;
      else {
        box = new JsBox(n, paints ? new OffscreenCanvas(1, 1).getContext("2d")! : null);
        try {
          if (!boxOf(n).problem) box.restart();
        } catch (e) {
          troubles.push({ ...troubleOf(e, id), line: 0, text: "JavaScript の書き方がおかしいです（カッコや , の抜け？）" });
        }
      }
      if (this.keepPast) box.past ??= [];
      if (before) old!.js.delete(id);
      if (before?.tex && !paints) this.gl.drop(before.tex);
      const reader = read.length && !this.broken(read.map((w) => w.from)) ? this.gl.compile(readerShader(this.graph, read)) : null;
      this.js.set(id, { box, tex: paints ? before?.tex ?? this.gl.texture() : null, wires, read, reader: reader && !Array.isArray(reader) ? reader : null, past: before?.past ?? null });
    }
    return troubles;
  }
  /** 使う人の画像を、全部読み終わるまで待つ */
  async ready() {
    await Promise.all(this.graph.nodes.filter(takesPhoto).map((n) => (pictureOf(n) ?? this.photo(n)).ready));
  }
  private photo(n: Node) {
    return this.gl.photo(photoOf(n) ?? SAMPLE_PHOTO);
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
  /** 覚えているものを捨てて、最初からにする */
  restart() {
    this.pace.restart();
    for (const m of this.memories.values()) m.restart();
    for (const { box } of this.js.values()) {
      try { box.restart(); } catch { /* 書き間違いは、open が知らせている */ }
    }
  }
  /** 指が離れた */
  lift() {
    this.pace.lift();
  }
  /** JavaScript の箱が close() を呼んだ */
  get closed() {
    return [...this.js.values()].some((j) => j.box.closed);
  }
  /** 返した数や色がおかしいところ。前の値で動き続けるので、作る画面でだけ知らせる */
  get wrongs(): Trouble[] {
    return [...this.js].flatMap(([id, { box }]) => (box.wrong ? [{ box: id, line: 0, text: box.wrong, raw: "" }] : []));
  }
  /** 触った所などの、前のコマを覚える箱がある */
  get touchable() {
    return this.memories.size > 0;
  }
  /** 触る人がいない所で、お手本の指がなぞって見せる。ウィンドウに積もるものは、積もったところを見せたいので、なぞらない */
  get guided() {
    return this.touchable && !usesWindows(this.graph);
  }
  /** 初めから動かさないと、いまの絵や値が決まらない（前のコマを覚える箱か、数や色を返す JavaScript の箱がある） */
  get remembers() {
    return this.touchable || [...this.js.values()].some((j) => returnsOf(j.box.node).length);
  }
  get programs() {
    return [...[...this.js.values()].map((j) => j.reader), ...[...this.memories.values()].map((m) => m.program)];
  }

  /** JavaScript の箱と、前のコマを覚える箱を、1コマ進める。width×height は、絵の点の数 */
  step(clock: Clock, width: number, height: number): Trouble[] {
    const troubles: Trouble[] = [], give = this.giver(clock, width, height), laps = this.touchable ? this.pace.laps(clock, width, height) : [];
    for (const id of this.order) {
      this.memories.get(id)?.step(laps, width, height, (c) => this.giver(c, width, height));
      const j = this.js.get(id);
      if (!j) continue;
      const canvas = j.box.ctx?.canvas;
      if (canvas && (canvas.width !== width || canvas.height !== height)) [canvas.width, canvas.height] = [width, height];
      try {
        j.box.paint(clock, this.wired(j, give), { width, height });
      } catch (e) {
        const t = troubleOf(e, id);
        troubles.push({ ...t, text: `動かしている途中で止まりました：${t.raw}` });
      }
      if (j.tex && canvas) this.gl.upload(j.tex, canvas as OffscreenCanvas);
    }
    return troubles;
  }
  /** つながっている数と色を、JavaScript に渡す形にする。HLSL の箱のものは、シェーダーの中から読み戻す */
  private wired({ box, wires, read, reader }: Js, give: (name: string) => Given) {
    const data = reader && this.gl.read(reader, read.length, give), out: Record<string, Value> = {};
    for (const w of wires) {
      const i = read.indexOf(w), c = i < 0 ? [this.js.get(w.from)?.box.values[w.out] ?? 0].flat() : data?.subarray(i * 4, i * 4 + 3);
      if (!c) continue; // 上流がまちがっていて読めない。初めの値を使う
      const a = boxOf(box.node).inputs.find((x) => x.name === w.slot)!, from = Number(valueOf(box.node, a));
      out[w.slot] = typeOf(this.graph, w) === "color" ? hex(c) : from + (toOf(box.node, a) - from) * c[0]!;
    }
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
    const { time, keyTime, keyCount, keyHeld, endTime } = clock, basic: Record<string, Given> = { time, keyTime: Math.min(keyTime, 99), keyCount, keyHeld, endTime, mouse: [clock.mouse[0], 1 - clock.mouse[1]], keyPlace: [clock.keyPlace[0], 1 - clock.keyPlace[1]], mouseWheel: clock.wheel, soundPc: (clock.sound ?? QUIET).pc, soundMic: (clock.sound ?? QUIET).mic, cameraMove: clock.move ?? STILL, cameraLive: clock.camera?.live ? 1 : 0, desktopLive: clock.desktop?.live ? 1 : 0, screenEdge: [w / 720, h / 720] };
    return (name) => {
      if (name === "windowLedge[0]") return { four: ledgesOf(clock.windows ?? [], w / 720, h / 720) };
      if (name === "windowFloor") return floorOf(clock.windows ?? [], h / 720);
      const camera = /^camera(Now|Old|Wide)$/.exec(name);
      if (camera) return this.gl.camera(clock.camera?.live ? clock.camera : DARK)[camera[1]!.toLowerCase() as "now" | "old" | "wide"];
      if (name === "desktopNow") return this.gl.desktop(clock.desktop ?? UNSEEN);
      const photo = /^(photo|wide)(\d+)$/.exec(name);
      if (photo) return this.photo(nodeOf(this.graph, Number(photo[2]))!)[photo[1] === "wide" ? "wide" : "tex"];
      const own = /^(tex|past|p|q|v)(\d+)_?(.*)$/.exec(name);
      if (!own) return basic[name];
      const id = Number(own[2]), j = this.js.get(id);
      if (own[1] === "tex") return j?.tex ?? this.memories.get(id)?.tex;
      if (own[1] === "v") return j?.box.values[own[3]!];
      if (own[1] === "past") return j && (j.past = this.gl.uploadRow(j.past, j.box.pastRow(time)));
      const n = nodeOf(this.graph, id), a = n && boxOf(n).inputs.find((x) => x.name === own[3]);
      if (!n || !a) return undefined;
      const v = own[1] === "q" ? toOf(n, a) : valueOf(n, a);
      return a.type === "color" ? rgb(String(v)) : Number(v);
    };
  }
  close() {
    for (const { tex, past } of this.js.values()) for (const t of [tex, past]) if (t) this.gl.drop(t);
    for (const m of this.memories.values()) m.close();
    this.js.clear();
    this.memories.clear();
    this.order = [];
  }
}
