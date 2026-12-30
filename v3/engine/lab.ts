// 作っている途中のものを、箱ごとの小さな絵にする係。作る画面を開いている間だけ、専用の Worker の中で動く。
// 使う人のコードを、パネルの側で動かさないために、絵にしてから渡す（ADR 0016 判断5）。
import { demoMove, type Move, type Seen } from "./camera";
import { howOf, onlyValuesDiffer, type Effect } from "./effect";
import { Gl, type Program } from "./gl";
import { boxOf, liveWires, lookOf, mainType, nodeOf, type Node } from "./graph";
import { MIDDLE, placeOf } from "./keyplace";
import type { At, FromLab, Tile, ToLab } from "./messages";
import { Net, type Clock } from "./net";
import { faceShader, PAST_SECONDS, screenShader, SOUND_POINTS, type Trouble } from "./shader";
import { demoSound, type Sound } from "./sound";
import { guide, Mouse, TURNS } from "./touch";
import { Turn } from "./turn";
import { DEMO } from "./windows";

type Tell = (m: FromLab, move: Transferable[]) => void;
/** 見本1つ。warming：止まっている絵の時刻まで、動かしている途中 */
type Show = { key: string; net: Net; program: Program | null; node: Node; warming: Generator<void> | null; /** 使う人の画像を読み終わった */ ready: boolean; shot?: number };
type Press = { key: string; at: number; until: number };
const W = 352, H = 416, WIDE = [320, 180] as const;
/** 1コマに描く、箱の絵の数 */
const PER_FRAME = 3;
/** 1コマのうち、見本を初めから動かしておくのに使う時間（ミリ秒）。触る素材は200回ほど計算するので、一気にすると、遅い PC ではほかの絵が止まる */
const WARM_MS = 8;

/** 箱の絵の大きさ（点の数）。画面での大きさの2倍（studio/editor/layout.ts の faceHeight と合わせる） */
const faceSize = (n: Node): readonly [number, number] =>
  mainType(n) === "image" ? WIDE : [W, mainType(n) === "color" ? 68 : Math.min(52 * boxOf(n).outputs.length, H)];

class Lab {
  private gl = new Gl(new OffscreenCanvas(W, H));
  private effect: Effect | null = null;
  private net: Net | null = null;
  private turn: Turn | null = null;
  private faces = new Map<number, { program: Program | null; dirty: boolean }>();
  private presses: Press[] = [];
  private count = 0;
  private place: At = MIDDLE;
  private hand = new Mouse();
  /** 本物の音。null なら、見本の拍子 */
  private sound: Sound | null = null;
  /** 本物のカメラ。null なら、見本の人影 */
  private camera: Seen | null = null;
  /** グラフに出すための、これまでの本物の音と、カメラの動き。あとから計算し直せないので、覚えておく。見本で動かしているほうは null */
  private heard: { at: number; sound: Sound | null; move: Move | null }[] = [];
  private startAt = performance.now();
  private next = 0;
  private odd = false;
  private tiles: Tile[] = [];
  private tile: Show | null = null;
  /** from：見せ始めた時刻 */
  private hover: (Show & { from: number }) | null = null;
  /** うまく動かないところ。run（動かしている途中のもの）は、キーを押している間だけ起きることもあるので、箱ごとに初めの1つを、コードが変わるまで覚えておく */
  private troubles = { build: new Map<number, Trouble[]>(), run: new Map<number, Trouble>(), open: new Map<number, Trouble>(), told: "" };
  /** コードのほか（値やつなぎ方）が変わった。それで直ったかもしれないので、次に叩いたときに、run を確かめ直す */
  private recheck = false;
  constructor(private tell: Tell) {
    this.frame();
  }

  hear(m: ToLab) {
    const now = performance.now();
    if (m.t === "open") this.open(m.effect);
    else if (m.t === "mouse") {
      this.hand.hear(m, now);
      if (!m.touch) this.net?.lift();
    }
    else if (m.t === "sound") {
      if (!m.sound || !this.sound) this.heard = [];
      this.sound = m.sound;
    } else if (m.t === "camera") {
      this.camera?.frame?.close();
      if (m.live !== !!this.camera) this.heard = [];
      this.camera = m.live ? m : null;
    } else if (m.t === "press") {
      this.hand.move(m.mouse);
      if (this.recheck) this.troubles.run.clear();
      this.recheck = false;
      const how = this.turn?.press(now);
      if (how === "end") return;
      if (how === "start") {
        this.hand.restart(m.mouse, now);
        this.restart(now);
      }
      this.presses = [{ key: m.key, at: now, until: Infinity }, ...this.presses].slice(0, 8);
      this.count++;
      this.place = placeOf(m.key, m.mouse);
    } else if (m.t === "release") {
      for (const p of this.presses) if (p.key === m.key && p.until === Infinity) p.until = now;
      if (!this.held) this.turn?.release(now);
    } else if (m.t === "tiles") this.tiles.unshift(...m.list); // あとから頼まれたもの（いま見ている種類）を、先に作る
    else {
      this.hover?.net.close();
      const show = m.tile && this.look(m.tile);
      if (show && !show.program) show.net.close();
      this.hover = show?.program ? Object.assign(show, { from: 0 }) : null;
    }
  }
  private get held() {
    return this.presses.some((p) => p.until === Infinity);
  }
  private restart(now: number) {
    [this.startAt, this.presses, this.count] = [now, [], 0];
    this.net?.restart();
  }

  private open(effect: Effect) {
    const old = this.effect;
    this.effect = effect;
    if (old && lookOf(old) !== lookOf(effect)) this.recheck = true;
    if (old && this.net && onlyValuesDiffer(old, effect)) return this.net.tune(effect);
    const net = new Net(this.gl, effect, true), before = this.net;
    // 同じコードの箱は作り直さないので、まちがいも、前に見つけたものを残す
    for (const known of [this.troubles.open, this.troubles.run]) {
      for (const id of known.keys()) if (nodeOf(effect, id)?.code !== nodeOf(old!, id)?.code) known.delete(id);
    }
    for (const t of net.open(effect.nodes.map((n) => n.id), before ?? undefined)) this.troubles.open.set(t.box, t);
    before?.close();
    this.net = net;
    this.turn = new Turn(howOf(effect, effect.show));
    // 作り直すまでは、前の絵のまま動かす
    const faces = this.faces;
    this.faces = new Map(effect.nodes.map((n) => [n.id, { program: faces.get(n.id)?.program ?? null, dirty: true }]));
    this.troubles.build = new Map([...this.troubles.build].filter(([id]) => this.faces.has(id)));
  }
  /** 箱1つの絵のシェーダーを作り直す */
  private build(id: number) {
    const face = this.faces.get(id)!, g = this.effect!, n = nodeOf(g, id)!, { problem } = boxOf(n);
    face.dirty = false;
    this.troubles.build.delete(id);
    if (problem) return void this.troubles.build.set(id, [{ box: id, line: 0, text: problem, raw: "" }]);
    if (this.net!.broken([id])) return;
    const wire = liveWires(g).find((w) => w.to === id);
    if (n.kind === "screen" && !wire) return void (face.program = null);
    const made = this.gl.compile(n.kind === "screen" ? screenShader(g, wire!) : faceShader(g, n));
    if (!Array.isArray(made)) face.program = made;
    else if (n.kind !== "screen") {
      // 上流の箱の間違いは、その箱のところで知らせる
      const own = made.filter((t) => t.box === id || (t.box === 0 && !made.some((x) => x.box)));
      if (own.length) this.troubles.build.set(id, own.map((t) => ({ ...t, box: id })));
    }
    this.gl.sweep(new Set([...[...this.faces.values()].map((f) => f.program), ...this.net!.programs, this.hover?.program]));
  }

  private frame = () => {
    requestAnimationFrame(this.frame);
    this.odd = !this.odd;
    if (this.odd) return; // 小さな絵なので、1秒に30回で足りる
    const now = performance.now(), todo = [...this.faces].find(([, f]) => f.dirty);
    if (todo) this.build(todo[0]);
    else if (this.tile || this.tiles.length) this.paintTile((this.tile ??= this.look(this.tiles.shift()!)));
    if (this.net) this.run(now);
    if (this.hover && this.warmed(this.hover)) {
      const { key, net, program, node, shot } = this.hover, clock = tileClock(net, shot, (now - (this.hover.from ||= now)) / 1000); // 止まっている絵の続きから動く
      net.step(clock, ...WIDE);
      this.paint(net, program, node, clock, (face) => this.tell({ t: "tile", key, face }, [face]));
    }
  };
  private run(now: number) {
    const net = this.net!, last = this.presses[0], at = this.turn!.tick(now);
    const clock: Clock = { time: (now - this.startAt) / 1000, keyTime: last ? (now - last.at) / 1000 : 99, keyCount: this.count, keyHeld: this.held ? 1 : 0, keyPlace: this.place, endTime: at?.endTime ?? 0, windows: DEMO, sound: this.sound ?? demoSound((now - this.startAt) / 1000), move: this.camera?.move ?? demoMove((now - this.startAt) / 1000), camera: this.camera ?? undefined, ...this.hand.at(now) };
    if (this.sound || this.camera) {
      this.heard.push({ at: now, sound: this.sound, move: this.camera?.move ?? null });
      while (this.heard.length > 2 && this.heard[1]!.at < now - PAST_SECONDS * 1000) this.heard.shift();
    }
    for (const t of [...net.step(clock, ...WIDE), ...net.wrongs]) if (!this.troubles.run.has(t.box)) this.troubles.run.set(t.box, t);
    if (net.closed) net.restart(); // 作っている間は、終わっても最初からくり返す
    const { open, run, build } = this.troubles, all = [...open.values(), ...run.values(), ...[...build.values()].flat()], sign = JSON.stringify(all);
    if (sign !== this.troubles.told) {
      this.troubles.told = sign;
      this.tell({ t: "troubles", all }, []);
    }
    const list = [...this.faces];
    for (let i = 0; i < Math.min(PER_FRAME, list.length); i++) {
      const [id, { program }] = list[this.next++ % list.length]!, n = nodeOf(this.effect!, id);
      if (n) this.paint(net, program, n, clock, (face) => this.tell({ t: "face", id, face }, [face]), now);
    }
  }
  /** 描いて、絵として取り出す。program が無ければ、何も無い絵 */
  private paint(net: Net, program: Program | null, n: Node, clock: Clock, done: (face: ImageBitmap) => void, now?: number) {
    const [w, h] = faceSize(n);
    if (!program) return done(new OffscreenCanvas(w, h).getContext("2d")!.canvas.transferToImageBitmap());
    const ages = new Float32Array(8).fill(1e6), helds = new Float32Array(8);
    if (now === undefined) ages.forEach((_, i) => { ages[i] = clock.keyTime + i * BEAT; helds[i] = 0.35; });
    else this.presses.forEach((p, i) => { ages[i] = (now - p.at) / 1000; helds[i] = p.until === Infinity ? 1e6 : (p.until - p.at) / 1000; });
    net.draw(program, clock, w, h, { opacity: 1, now: clock.time, countNow: clock.keyCount, "pressAge[0]": ages, "heldFor[0]": helds, ...this.past(clock.time, now) });
    void createImageBitmap(this.gl.canvas, 0, H - h, w, h).then(done);
  }

  /** これまでの音とカメラの動きを、左はしが PAST_SECONDS 秒前、右はしがいまの、同じ間隔の点にする */
  private past(time: number, now?: number) {
    const pc = new Float32Array(SOUND_POINTS * 4), mic = new Float32Array(SOUND_POINTS * 4), moves = new Float32Array(SOUND_POINTS * 4), live = now !== undefined && this.heard.length ? this.heard : null;
    for (let i = 0, k = 0; i < SOUND_POINTS; i++) {
      const ago = PAST_SECONDS * (1 - i / (SOUND_POINTS - 1));
      if (live) while (k < live.length - 1 && live[k + 1]!.at <= now! - ago * 1000) k++;
      const then = Math.max(time - ago, 0), s = live?.[k]!.sound ?? demoSound(then);
      pc.set(s.pc, i * 4);
      mic.set(s.mic, i * 4);
      moves.set(live?.[k]!.move ?? demoMove(then), i * 4);
    }
    return { "soundPcPast[0]": { four: pc }, "soundMicPast[0]": { four: mic }, "cameraMovePast[0]": { four: moves } };
  }

  private look({ key, graph, node, shot }: Tile): Show {
    const net = new Net(this.gl, graph, true), n = nodeOf(graph, node)!;
    net.open([node]);
    const made = this.gl.compile(faceShader(graph, n));
    const show: Show = { key, net, program: Array.isArray(made) ? null : made, node: n, warming: warm(net, shot), ready: false, shot };
    void net.ready().then(() => { show.ready = true; });
    return show;
  }
  /** 見本を、決めた時間だけ動かす。止まっている絵の時刻まで済んだか */
  private warmed(s: Show): boolean {
    if (!s.ready) return false;
    for (const until = performance.now() + WARM_MS; s.warming && performance.now() < until; ) {
      if (s.warming.next().done) s.warming = null;
      else if (s.net.touchable) this.gl.settle(); // 頼んだだけでは時間が分からないので、描き終えるのを待つ
    }
    return !s.warming;
  }
  private paintTile(s: Show) {
    if (!this.warmed(s)) return;
    const { key, net } = s, clock = tileClock(net, s.shot, 0);
    net.step(clock, ...WIDE);
    this.paint(net, s.program, s.node, clock, (face) => this.tell({ t: "tile", key, face }, [face]));
    net.close();
    this.tile = null;
  }
}
/** 見本用の時計で、キーを叩く間隔（秒）と、止まっている絵にする時刻 */
const BEAT = 1.1, STILL = 3.45;
/** 見本用の時計が、順番に叩くキー。止まっている絵（4つめ）でも、場所が変わると分かるように、端のほうのキーにする */
const HITS = ["KeyG", "KeyP", "KeyZ", "KeyW", "Slash"];
/** 見本用：決まった間隔でキーを叩き、マウスとホイールを回し、4.4秒ごとに終わりかけたことにする */
function demoClock(time: number): Clock {
  const count = Math.floor(time / BEAT), keyTime = time - count * BEAT;
  return { time, keyTime, keyCount: count, keyHeld: keyTime < 0.35 ? 1 : 0, keyPlace: placeOf(HITS[count % HITS.length]!, MIDDLE), endTime: Math.max((time % 4.4) - 3.3, 0), windows: DEMO, sound: demoSound(time), move: demoMove(time), mouse: [0.5 + 0.45 * Math.sin(time * 2), 0.5 - 0.45 * Math.cos(time * 1.3)], touch: 1, wheel: TURNS * Math.sin(time * 1.6) };
}
/** 道具箱の絵の時計。past は、マウスを乗せてからの秒。素材は、4.4秒で消えるのと同じ間隔で、叩き直す。触った所を覚える箱がついていれば、お手本の指でなぞる */
function tileClock(net: Net, shot: number | undefined, past: number): Clock {
  if (shot === undefined) return demoClock(STILL + past);
  const time = (shot + past) % 4.4;
  return { time, keyTime: time, keyCount: 1 + Math.floor((shot + past) / 4.4), keyHeld: 0, keyPlace: MIDDLE, endTime: 0, windows: DEMO, sound: demoSound(time), move: demoMove(time), ...(net.guided ? guide(time) : { mouse: [0.5, 0.5], touch: 0, wheel: 0 }) };
}
/** 見本用：覚えておく箱を、初めから、止まっている絵の時刻まで動かして、いまの絵や値とグラフを作る */
function* warm(net: Net, shot?: number): Generator<void> {
  if (net.remembers) for (let t = 0; t < (shot ?? STILL); t += 1 / 30) yield void net.step(shot === undefined ? demoClock(t) : tileClock(net, 0, t), ...WIDE);
}

let lab: Lab | null = null;
export function hearLab(m: ToLab, tell: Tell) {
  lab ??= new Lab(tell);
  lab.hear(m);
}
