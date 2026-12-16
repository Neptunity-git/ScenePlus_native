// 箱のエフェクト1つを動かす Worker（ADR 0016 判断5）。使う人のコードは、ここでだけ動く。
import { howOf, logicalSize, readArgs, type Arg, type Effect } from "./effect";
import type { At, FromWorker, Stat, ToWorker } from "./messages";
import { Turn } from "./turn";

type Draw = (...args: unknown[]) => void;
const tell = (m: FromWorker, move: Transferable[] = []) => (postMessage as (m: unknown, t: Transferable[]) => void)(m, move);

/** 1つのエフェクトの、1回の出番ぶんの絵を描く */
class Painter {
  private draw!: Draw;
  private last = 0;
  count = 0;
  closed = false;
  constructor(private effect: Effect, private args: Arg[], private ctx: OffscreenCanvasRenderingContext2D) {}
  /** 最初からにする。コードの外がわの変数（粒の場所など）も作り直す */
  restart() {
    this.draw = new Function(`"use strict";\n${this.effect.code}\nreturn draw;`)() as Draw;
    [this.last, this.count, this.closed] = [0, 0, false];
  }
  paint(clock: { time: number; keyTime: number; endTime: number; opacity: number }, held: boolean, mouse: At) {
    const { ctx, effect } = this, { width, height } = ctx.canvas, { scale, w, h } = logicalSize(width, height);
    ctx.reset();
    ctx.scale(scale, scale);
    const given: Record<string, unknown> = {
      ctx, w, h, time: clock.time, dt: Math.min(Math.max(clock.time - this.last, 0), 0.1), keyTime: clock.keyTime, keyCount: this.count,
      keyHeld: held ? 1 : 0, mouse: { x: mouse[0] * w, y: mouse[1] * h }, endTime: clock.endTime, close: () => { this.closed = true; },
    };
    this.last = clock.time;
    this.draw(...this.args.map((a) => (a.given ? given[a.name] : effect.values?.[a.name] ?? a.def)));
    if (clock.opacity < 1) {
      // 描いた絵ぜんたいを薄くする。使う人のコードが筆の設定を変えたままでも効くように、設定を戻してから塗る
      ctx.resetTransform();
      Object.assign(ctx, { globalCompositeOperation: "destination-in", globalAlpha: 1, shadowColor: "transparent", filter: "none" });
      ctx.fillStyle = `rgba(0, 0, 0, ${clock.opacity})`;
      ctx.fillRect(0, 0, width, height);
    }
  }
}

/** エラーの場所を、使う人のコードの行の番号にする（new Function が前に足す3行を引く） */
function problemOf(e: unknown): FromWorker {
  const err = e as Error, m = String(err?.stack).match(/<anonymous>:(\d+):\d+/);
  return { t: "problem", line: m ? Math.max(Number(m[1]) - 3, 0) : 0, text: String(err?.message ?? e) };
}

let painter: Painter | null = null, turn: Turn | null = null, canvas: OffscreenCanvas | null = null;
let size = { width: 1, height: 1 }, mouse: At = [0.5, 0.5], held = false, running = false;
const noStat = (): Stat => ({ width: 0, height: 0, frames: 0, seconds: 0, longFrames: 0, late: [] });
let stat = noStat(), waiting: number[] = [], drawnAt = 0;

function open(effect: Effect, ctx: OffscreenCanvasRenderingContext2D) {
  const args = readArgs(effect.code);
  if (!args) throw new Error("function draw( … ) { が見つかりません");
  return { painter: new Painter(effect, args, ctx), how: howOf(args, effect.show) };
}
/** 消す。描く面は小さく縮めて待つ（ADR 0012 判断2） */
function finish() {
  turn?.stop();
  running = false;
  if (canvas) canvas.width = canvas.height = 1;
  tell({ t: "off", stat });
}
function frame() {
  if (!running || !canvas || !painter || !turn) return;
  const now = performance.now(), clock = turn.tick(now);
  if (!clock) return finish();
  if (canvas.width !== size.width || canvas.height !== size.height) [canvas.width, canvas.height] = [size.width, size.height];
  try {
    painter.paint(clock, held, mouse);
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
  if (painter.closed) return finish();
  requestAnimationFrame(frame);
}

/** 一覧に出す小さな絵を、1枚だけ作る。乱数を決めておくので、いつも同じ絵になる */
async function shoot(effect: Effect, { at, width, height }: { at: number; width: number; height: number }) {
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const paper = new OffscreenCanvas(width, height), ctx = paper.getContext("2d")!, p = open(effect, ctx).painter;
  p.restart();
  p.count = 1;
  for (let t = 0; t <= at; t += 1 / 60) p.paint({ time: t, keyTime: t, endTime: 0, opacity: 1 }, true, [0.5, 0.5]);
  ctx.resetTransform();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#0b1626";
  ctx.fillRect(0, 0, width, height);
  const png = await (await paper.convertToBlob({ type: "image/png" })).arrayBuffer();
  tell({ t: "shot", png }, [png]);
}

function hear(m: ToWorker) {
  switch (m.t) {
    case "start": {
      canvas = m.canvas;
      const made = open(m.effect, canvas.getContext("2d")!);
      turn = new Turn(made.how);
      made.painter.restart(); // 書き間違いを、叩く前に見つける
      painter = made.painter;
      return;
    }
    case "shot":
      return void shoot(m.effect, m.size).catch((e) => tell(problemOf(e)));
    case "size":
      size = { width: m.width, height: m.height };
      return;
    case "press": {
      if (!turn || !painter) return tell({ t: "off", stat });
      mouse = m.mouse;
      held = true;
      if (turn.press(performance.now())) {
        painter.restart();
        [stat, waiting, drawnAt] = [noStat(), [], 0];
      }
      painter.count++;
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
