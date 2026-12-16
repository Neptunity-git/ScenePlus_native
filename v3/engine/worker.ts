// エフェクト1つを動かす Worker（ADR 0016 判断5）。使う人のコードは、ここでだけ動く。
import { howOf, type Effect } from "./effect";
import { Gl, type Program } from "./gl";
import { boxOf, liveWires, nodeOf, screenOf, soloOf, type Node } from "./graph";
import { hearLab } from "./lab";
import type { At, FromWorker, ShotSize, Stat, ToWorker } from "./messages";
import { JsBox, Net, troubleOf, type Clock } from "./net";
import { screenShader, type Trouble } from "./shader";
import { Turn } from "./turn";

const tell = (m: FromWorker, move: Transferable[] = []) => (postMessage as (m: unknown, t: Transferable[]) => void)(m, move);

/** 使う人に見せる形のエラー */
class Stuck extends Error {
  constructor(readonly line: number, text: string) {
    super(text);
  }
}
/** 1つのエフェクトの絵を描くもの */
interface Picture {
  /** 最初からにする */
  restart(): void;
  tune(effect: Effect): void;
  paint(clock: Clock, opacity: number): void;
  /** コードが close() を呼んだ */
  readonly closed: boolean;
}

/** JavaScript の箱1つだけのもの。シェーダーを通さずに、そのまま画面に描く */
class Solo implements Picture {
  private box: JsBox;
  constructor(node: Node, private ctx: OffscreenCanvasRenderingContext2D) {
    this.box = new JsBox(node, ctx);
  }
  get closed() {
    return this.box.closed;
  }
  private safely(f: () => void) {
    try {
      f();
    } catch (e) {
      const t = troubleOf(e, 0);
      throw new Stuck(t.line, t.text);
    }
  }
  restart() {
    this.safely(() => this.box.restart());
  }
  tune(effect: Effect) {
    this.box.node = nodeOf(effect, this.box.node.id)!;
  }
  paint(clock: Clock, opacity: number) {
    const { ctx } = this;
    this.safely(() => this.box.paint(clock));
    if (opacity === 1) return;
    // 描いた絵ぜんたいを薄くする。使う人のコードが筆の設定を変えたままでも効くように、設定を戻してから塗る
    ctx.resetTransform();
    Object.assign(ctx, { globalCompositeOperation: "destination-in", globalAlpha: 1, shadowColor: "transparent", filter: "none" });
    ctx.fillStyle = `rgba(0, 0, 0, ${opacity})`;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
}

/** 箱をつないだもの。シェーダーで描く */
class Mixed implements Picture {
  private net: Net;
  private program: Program;
  constructor(effect: Effect, from: ReturnType<typeof liveWires>[number], private canvas: OffscreenCanvas) {
    const gl = new Gl(canvas);
    this.net = new Net(gl, effect);
    this.check(this.net.open([from.from]));
    const made = gl.compile(screenShader(effect, from));
    if (Array.isArray(made)) {
      this.check(made);
      throw new Stuck(0, "うまく動きません");
    }
    this.program = made;
  }
  private check([t]: Trouble[]) {
    const n = t && nodeOf(this.net.graph, t.box);
    if (t) throw new Stuck(t.line, n ? `箱「${n.name}」：${t.text}` : t.text);
  }
  get closed() {
    return this.net.closed;
  }
  restart() {
    this.net.restart();
  }
  tune(effect: Effect) {
    this.net.tune(effect);
  }
  paint(clock: Clock, opacity: number) {
    const { width, height } = this.canvas;
    this.check(this.net.step(clock, width, height));
    this.net.draw(this.program, clock, width, height, { opacity });
  }
}
/** 画面に何もつながっていないもの */
const NOTHING: Picture = { restart() {}, tune() {}, paint() {}, closed: false };

function open(effect: Effect, canvas: OffscreenCanvas): Picture {
  const screen = screenOf(effect), wire = screen && liveWires(effect).find((w) => w.to === screen.id), solo = soloOf(effect);
  for (const n of effect.nodes) {
    const { problem } = boxOf(n);
    if (problem && wire) throw new Stuck(0, `箱「${n.name}」：${problem}`);
  }
  return solo ? new Solo(solo, canvas.getContext("2d")!) : wire ? new Mixed(effect, wire, canvas) : NOTHING;
}
const problemOf = (e: unknown): FromWorker => ({ t: "problem", line: e instanceof Stuck ? e.line : 0, text: String((e as Error)?.message ?? e) });

let picture: Picture | null = null, turn: Turn | null = null, canvas: OffscreenCanvas | null = null;
let size = { width: 1, height: 1 }, mouse: At = [0.5, 0.5], held = false, count = 0, running = false;
const noStat = (): Stat => ({ width: 0, height: 0, frames: 0, seconds: 0, longFrames: 0, late: [] });
let stat = noStat(), waiting: number[] = [], drawnAt = 0;

/** 消す。描く面は小さく縮めて待つ（ADR 0012 判断2） */
function finish() {
  turn?.stop();
  running = false;
  if (canvas) canvas.width = canvas.height = 1;
  tell({ t: "off", stat });
}
function frame() {
  if (!running || !canvas || !picture || !turn) return;
  const now = performance.now(), at = turn.tick(now);
  if (!at) return finish();
  if (canvas.width !== size.width || canvas.height !== size.height) [canvas.width, canvas.height] = [size.width, size.height];
  try {
    picture.paint({ ...at, keyCount: count, keyHeld: held ? 1 : 0, mouse }, at.opacity);
  } catch (e) {
    tell(problemOf(e));
    return finish();
  }
  if (drawnAt) {
    stat.frames++;
    [stat.width, stat.height] = [canvas.width, canvas.height];
    stat.seconds += (now - drawnAt) / 1000;
    if (now - drawnAt > 25) stat.longFrames++;
  }
  drawnAt = now;
  for (const at of waiting.splice(0)) stat.late.push(performance.timeOrigin + performance.now() - at);
  if (picture.closed) return finish();
  requestAnimationFrame(frame);
}

/** 一覧に出す小さな絵を、1枚だけ作る。背景は透明。乱数を決めておくので、いつも同じ絵になる */
async function shoot(effect: Effect, { at, width, height }: ShotSize) {
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const paper = new OffscreenCanvas(width, height), p = open(effect, paper);
  if (p === NOTHING) paper.getContext("2d");
  p.restart();
  for (let t = 0; t <= at; t += 1 / 60) p.paint({ time: t, keyTime: t, keyCount: 1, keyHeld: 1, endTime: 0, mouse: [0.5, 0.5] }, 1);
  const png = await (await paper.convertToBlob({ type: "image/png" })).arrayBuffer();
  tell({ t: "shot", png }, [png]);
}

function hear(m: ToWorker) {
  switch (m.t) {
    case "start":
      canvas = m.canvas;
      turn = new Turn(howOf(m.effect, m.effect.show));
      picture = open(m.effect, canvas);
      picture.restart(); // 書き間違いを、叩く前に見つける
      return;
    case "shot":
      return void shoot(m.effect, m.size).catch((e) => tell(problemOf(e)));
    case "lab":
      return hearLab(m.m, (m, move) => tell({ t: "lab", m }, move));
    case "size":
      size = { width: m.width, height: m.height };
      return;
    case "tune":
      return picture?.tune(m.effect);
    case "press": {
      if (!turn || !picture) return tell({ t: "off", stat });
      mouse = m.mouse;
      held = true;
      if (turn.press(performance.now())) {
        picture.restart();
        [stat, waiting, drawnAt, count] = [noStat(), [], 0, 0];
      }
      count++;
      waiting.push(m.at);
      if (!running) {
        running = true;
        requestAnimationFrame(frame);
      }
      return;
    }
    case "release":
      held = false;
      return turn?.release(performance.now());
    case "mouse":
      mouse = m.mouse;
      return;
    case "hurry":
      return turn?.hurry(performance.now());
    case "stop":
      if (running) finish();
      return;
    case "ping":
      return tell({ t: "pong" });
  }
}
onmessage = ({ data }: MessageEvent<ToWorker>) => {
  try {
    hear(data);
  } catch (e) {
    tell(problemOf(e));
  }
};
