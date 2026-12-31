// エフェクト1つを動かす Worker（ADR 0016 判断5）。使う人のコードは、ここでだけ動く。
import { demoMove, type Seen } from "./camera";
import type { Desktop } from "./desktop";
import { howOf, type Effect } from "./effect";
import { cellOf, FILM, gridOf, LONGEST, planOf, SHEET, Thinner } from "./film";
import { Gl, type Program } from "./gl";
import { boxOf, liveWires, nodeOf, screenOf, single, soloOf, type Node } from "./graph";
import { MIDDLE } from "./keyplace";
import { hearLab } from "./lab";
import type { At, FromWorker, ShotSize, Stat, ToWorker } from "./messages";
import { JsBox, Net, troubleOf, type Clock } from "./net";
import { pictureOf } from "./picture";
import { screenShader, skyShader, tryShader, type Trouble } from "./shader";
import { demoSound, type Sound } from "./sound";
import { guide, Mouse, type Hand } from "./touch";
import { Turn } from "./turn";
import { DEMO, type Rect } from "./windows";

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
  /** 覚えているものだけを1コマ進めて、画面には描かない。途中のコマを見せないときに使う（素材を毎コマ描くと、GPU の無い PC では間に合わない） */
  skip(clock: Clock): void;
  /** 頼んだ分を、GPU が描き終えるまで待つ */
  settle(): void;
  /** 指が離れた */
  lift(): void;
  /** 使う人の画像を、読み終わるまで待つ */
  ready(): Promise<void>;
  /** コードが close() を呼んだ */
  readonly closed: boolean;
  /** シェーダーで、画面の点を1つずつ計算する。重いときは、細かさを落とせる */
  readonly heavy: boolean;
  /** 前のコマに頼らない。好きな時刻の絵を、いきなり描ける */
  readonly free: boolean;
  /** 触る人がいない所では、お手本の指がなぞる */
  readonly guided: boolean;
}

/** JavaScript の箱1つだけのもの。シェーダーを通さずに、そのまま画面に描く */
class Solo implements Picture {
  readonly heavy = false;
  readonly free = false;
  readonly guided = false;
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
  /** 絵を描くコードが、覚えているものも進めるので、描くしかない */
  skip(clock: Clock) {
    this.paint(clock, 1);
  }
  settle() {}
  lift() {}
  async ready() {
    await pictureOf(this.box.node)?.ready;
  }
}

/** 箱をつないだもの。シェーダーで描く */
class Mixed implements Picture {
  readonly heavy = true;
  private net: Net;
  private program: Program;
  private gl: Gl;
  constructor(effect: Effect, from: ReturnType<typeof liveWires>[number], private canvas: OffscreenCanvas) {
    const gl = (this.gl = new Gl(canvas));
    this.net = new Net(gl, effect);
    this.check(this.net.open([from.from]));
    const made = gl.compile(effect.sky ? skyShader(effect, from, effect.sky) : screenShader(effect, from));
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
  get free() {
    return !this.net.programs.length;
  }
  get guided() {
    return this.net.guided;
  }
  restart() {
    this.net.restart();
  }
  tune(effect: Effect) {
    this.net.tune(effect);
  }
  settle() {
    this.gl.settle();
  }
  lift() {
    this.net.lift();
  }
  ready() {
    return this.net.ready();
  }
  skip(clock: Clock) {
    this.check(this.net.step(clock, this.canvas.width, this.canvas.height));
  }
  paint(clock: Clock, opacity: number) {
    const { width, height } = this.canvas;
    this.skip(clock);
    this.net.draw(this.program, clock, width, height, { opacity });
  }
}
/** 画面に何もつながっていないもの */
const NOTHING: Picture = { restart() {}, tune() {}, paint() {}, skip() {}, settle() {}, lift() {}, async ready() {}, closed: false, heavy: false, free: true, guided: false };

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
let size = { width: 1, height: 1 }, held = false, count = 0, place: At = MIDDLE, running = false, windows: Rect[] = [], sound: Sound | null = null, camera: Seen | null = null, desktop: Desktop | null = null, usedDesk = 0;
const hand = new Mouse();
const noStat = (): Stat => ({ width: 0, height: 0, frames: 0, seconds: 0, longFrames: 0, late: [], old: [] });
let stat = noStat(), waiting: number[] = [], drawnAt = 0;

/** 描く面の細かさ。1 なら画面のまま。重い PC では落として、なめらかさを守る。消えるまでは上げない（出ている間に、くっきり・ぼんやりをくり返さないように） */
let fine = 1, slow = 0, watched = 0;
const COARSEST = 0.35;
function watch(gap: number) {
  slow += (Math.min(gap, 100) - slow) * 0.1;
  if (++watched < 20) return;
  watched = 0;
  if (slow > 24) fine = Math.max(fine * 0.8, COARSEST);
}
/** 出るたびに、前がなめらかだったら、少しだけ細かく戻してみる */
function rewatch() {
  if (slow && slow < 18) fine = Math.min(fine * 1.12, 1);
  [slow, watched] = [16, 0];
}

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
  const [width, height] = [size.width, size.height].map((n) => Math.max(Math.round(n * fine), 1)) as [number, number];
  if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
  try {
    picture.paint({ ...at, keyCount: count, keyHeld: held ? 1 : 0, keyPlace: place, windows, sound: sound ?? demoSound(at.time), move: camera?.live ? camera.move : demoMove(at.time), camera: camera ?? undefined, desktop: desktop ?? undefined, ...hand.at(now) }, at.opacity);
  } catch (e) {
    tell(problemOf(e));
    return finish();
  }
  if (drawnAt) {
    if (picture.heavy) watch(now - drawnAt);
    stat.frames++;
    [stat.width, stat.height] = [canvas.width, canvas.height];
    stat.seconds += (now - drawnAt) / 1000;
    if (now - drawnAt > 25) stat.longFrames++;
  }
  drawnAt = now;
  for (const at of waiting.splice(0)) stat.late.push(performance.timeOrigin + performance.now() - at);
  if (desktop?.at && desktop.at !== usedDesk) stat.old.push(performance.timeOrigin + performance.now() - (usedDesk = desktop.at));
  if (picture.closed) return finish();
  requestAnimationFrame(frame);
}

/** 乱数を決めておく。いつも同じ絵になる */
function fixRandom() {
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 触る人がいない所での、マウスの場所 */
const handOf = (p: Picture, time: number): Hand => (p.guided ? guide(time) : { mouse: [0.5, 0.5], touch: 0, wheel: 0 });
/** 小さな絵を作っている途中で、進んでいることを知らせる間（コマ） */
const SIGN = 20;
/** 一覧に出す小さな絵を、1枚だけ作る。背景は透明 */
async function shoot(effect: Effect, { at, width, height }: ShotSize) {
  fixRandom();
  const paper = new OffscreenCanvas(width, height), p = open(effect, paper);
  if (p === NOTHING) paper.getContext("2d");
  await p.ready();
  p.restart();
  for (let t = 0, i = 1; t <= at; t += 1 / 60, i++) {
    const clock: Clock = { time: t, keyTime: t, keyCount: 1, keyHeld: 1, keyPlace: MIDDLE, endTime: 0, windows: DEMO, sound: demoSound(t), move: demoMove(t), ...handOf(p, t) };
    if (t + 1 / 60 > at) p.paint(clock, 1);
    else if (!p.free) p.skip(clock);
    if (p.free || i % SIGN) continue;
    p.settle();
    tell({ t: "pong" });
  }
  const png = await (await paper.convertToBlob({ type: "image/png" })).arrayBuffer();
  tell({ t: "shot", png }, [png]);
}

/** 1つずつ、箱だけで組み立ててみて、だめなら直す */
function mend(codes: string[]) {
  const gl = new Gl(new OffscreenCanvas(1, 1));
  const srcOf = (code: string) => { const g = single("", code, "", "hlsl"); return tryShader(g, g.nodes[0]!); };
  tell({ t: "mended", list: codes.map((code) => (boxOf({ kind: "hlsl", code }).problem ? { code, troubles: [] } : gl.mended(code, srcOf))) });
}

/** 受け取った側が、次のコマを頼むまで待つ（置き終える前に、作りすぎないように） */
let more: (() => void) | null = null;
const asked = () => new Promise<void>((ok) => (more = ok));
/** 1回叩いた分を、決まった時刻で描いて、透明な背景の連番画像とコマ割り画像にする（ADR 0028・0032） */
async function film(effect: Effect) {
  fixRandom();
  const { width, height, fps, steps } = FILM, how = howOf(effect, effect.show), plan = planOf(how), cell = cellOf(width, height);
  const paper = new OffscreenCanvas(width, height), p = open(effect, paper), turn = new Turn(how);
  const cells = new Thinner<ImageBitmap>(SHEET.most, (b) => b.close());
  if (p === NOTHING) paper.getContext("2d");
  await p.ready();
  p.restart();
  turn.press(0);
  let n = 0, count = 1, held = true, again = plan.again, cut = true;
  for (let s = 0; s <= LONGEST * steps; s++) {
    const now = (s * 1000) / steps, t = s / steps;
    if (held && t >= plan.release) {
      held = false;
      turn.release(now);
    }
    if (again !== null && t >= again) {
      again = null;
      if (turn.press(now) !== "end") count++;
    }
    const at = turn.tick(now), kept = s % (steps / fps) === 0;
    // 描くのは、残すコマだけ。前のコマに頼る絵は、間のコマも進めておく
    if (at) {
      const clock: Clock = { ...at, keyCount: count, keyHeld: held ? 1 : 0, keyPlace: MIDDLE, sound: demoSound(at.time), move: demoMove(at.time), ...handOf(p, t) };
      if (kept) p.paint(clock, at.opacity);
      else if (!p.free) p.skip(clock);
    }
    if (!at || p.closed) {
      cut = false;
      break;
    }
    if (!kept) continue;
    // 描いたすぐあとに写す。待っている間に、描いた面が消えることがある
    const png = paper.convertToBlob({ type: "image/png" });
    const small = cells.wants(n) ? createImageBitmap(paper, { resizeWidth: cell.width, resizeHeight: cell.height, resizeQuality: "high" }) : null;
    const data = await (await png).arrayBuffer();
    if (small) cells.put(n, await small);
    n++;
    tell({ t: "film", part: { is: "frame", n, png: data } }, [data]);
    await asked();
  }
  const { cols, rows, picks } = gridOf(cells.list.length);
  if (picks.length) {
    const sheet = new OffscreenCanvas(cols * cell.width, rows * cell.height), pen = sheet.getContext("2d")!;
    picks.forEach((k, i) => pen.drawImage(cells.list[k]!.v, (i % cols) * cell.width, Math.floor(i / cols) * cell.height));
    const data = await (await sheet.convertToBlob({ type: "image/png" })).arrayBuffer();
    tell({ t: "film", part: { is: "sheet", cols, rows, count: picks.length, png: data } }, [data]);
    await asked();
  }
  tell({ t: "film", part: { is: "end", frames: n, cut } });
}

function hear(m: ToWorker) {
  switch (m.t) {
    case "start":
      canvas = m.canvas;
      turn = new Turn(howOf(m.effect, m.effect.show));
      picture = open(m.effect, canvas);
      picture.restart(); // 書き間違いを、叩く前に見つける
      return void picture.ready(); // 画像は、叩く前に読んでおく
    case "shot":
      return void shoot(m.effect, m.size).catch((e) => tell(problemOf(e)));
    case "mend":
      return mend(m.codes);
    case "film":
      return void film(m.effect).catch((e) => tell(problemOf(e)));
    case "more":
      return more?.();
    case "lab":
      return hearLab(m.m, (m, move) => tell({ t: "lab", m }, move));
    case "size":
      size = { width: m.width, height: m.height };
      return;
    case "tune":
      picture?.tune(m.effect);
      return void picture?.ready();
    case "press": {
      if (!turn || !picture) return tell({ t: "off", stat });
      hand.move(m.mouse);
      const how = turn.press(performance.now());
      if (how === "end") return;
      [held, place] = [true, m.place];
      if (how === "start") {
        picture.restart();
        rewatch();
        hand.restart(m.mouse, performance.now());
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
      hand.hear(m, performance.now());
      if (!m.touch) picture?.lift();
      return;
    case "windows":
      windows = m.rects;
      return;
    case "sound":
      sound = m.sound;
      return;
    case "camera":
      camera?.frame?.close();
      camera = m;
      return;
    case "desktop": {
      const old = desktop?.data ?? null;
      desktop = m;
      return tell({ t: "took", data: old }, old ? [old] : []);
    }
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
