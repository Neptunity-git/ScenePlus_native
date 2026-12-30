// 箱のエフェクト専用の小窓の中（1枚だけ置く。ADR 0016 判断5）。エフェクトごとに Worker を1つ動かす。
// この中は隔離してある（sandbox・CSP）。外とは postMessage でだけ話す。
import type { FromBoxes, FromWorker, SoundHeard, Stat, ToBoxes, ToWorker, WindowsMoved } from "./messages";
import { SAMPLE, usesCamera, type Seen } from "./camera";
import { Shared, UNSEEN, usesDesktop } from "./desktop";
import type { Effect } from "./effect";
import { lookOf } from "./graph";
import type { Mended } from "./shader";
import workerCode from "./worker.ts?bundle";

type Box = { effect: Effect; worker: Worker; canvas: HTMLCanvasElement; on: boolean; askedAt: number; /** 準備が済んだ */ ready: boolean; /** 画面の絵の、何枚めまで渡したか */ given: number; /** 渡したものを、まだ受け取っていない */ full: boolean; /** 使い終えた入れ物 */ spare?: ArrayBuffer };
const boxes = new Map<string, Box>();
let front = 0;
let size = { width: 1, height: 1 };
/** 開いているウィンドウの場所。出ていないものには、叩いたときに渡す */
let windows: WindowsMoved = { t: "windows", rects: [] };
/** 鳴っている音。同じく、叩いたときに渡す */
let sound: SoundHeard = { t: "sound", sound: null };
/** カメラの、いちばん新しいコマ。同じく、叩いたときに渡す */
let camera: Seen = SAMPLE;
const tell = (m: FromBoxes, move: Transferable[] = []) => parent.postMessage(m, "*", move);
// data: の住所で作ると、Worker ごとに別の持ち主の扱いになり、互いに話せない（blob: だと話せてしまう）
const newWorker = () => new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(workerCode));

function load(effect: Effect) {
  unload(effect.id);
  const worker = newWorker(), canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none";
  canvas.width = canvas.height = 1;
  document.body.append(canvas);
  const box: Box = { effect, worker, canvas, on: false, askedAt: 0, ready: false, given: 0, full: false }, { id } = effect;
  const off = (stat?: Stat) => {
    box.on = false;
    tell({ t: "off", id, stat });
  };
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (data.t === "pong") [box.askedAt, box.ready] = [0, true];
    else if (data.t === "took") {
      [box.full, box.spare] = [false, data.data ?? undefined];
      showDesktop(box);
    } else if (data.t === "off") off(data.stat);
    else if (data.t === "problem") tell({ t: "problem", id, line: data.line, text: data.text });
  };
  worker.onerror = (e) => {
    tell({ t: "problem", id, line: 0, text: e.message });
    off();
  };
  const paper = canvas.transferControlToOffscreen();
  worker.postMessage({ t: "start", effect, canvas: paper } satisfies ToWorker, [paper]);
  worker.postMessage({ t: "size", ...size } satisfies ToWorker);
  worker.postMessage({ t: "ping" } satisfies ToWorker);
  boxes.set(id, box);
}
// ───── 画面の絵（ADR 0058）。本体が、この小窓と同じメモリに書く。大きいので、使うものにだけ、受け取り終えるのを待ってから、いちばん新しいものを写す ─────
let shared: Shared | null = null, shownAt = 0, real = false;
function showDesktop(b: Box) {
  if (!shared || !b.on || b.full || !usesDesktop(b.effect) || b.given === shared.newest || !shared.newest) return;
  const data = shared.copy(b.spare);
  [b.given, b.full, b.spare] = [shared.newest, true, undefined];
  b.worker.postMessage({ t: "desktop", live: true, width: shared.width, height: shared.height, data, at: shownAt } satisfies ToWorker, [data]);
}
type HostMessage = Event & { data: unknown; additionalData: { width: number; height: number }; getBuffer: () => ArrayBuffer };
const host = (window as { chrome?: { webview?: EventTarget & { releaseBuffer: (b: ArrayBuffer) => void } } }).chrome?.webview;
let held: ArrayBuffer | null = null;
host?.addEventListener("sharedbufferreceived", (e) => {
  const { additionalData: { width, height } } = e as HostMessage;
  held = (e as HostMessage).getBuffer();
  shared = new Shared(held, width, height);
  boxes.forEach((b) => (b.given = 0));
});
host?.addEventListener("message", (e) => {
  const say = String((e as HostMessage).data);
  if (say !== "end") {
    shownAt = Number(say.split(" ")[1]);
    return boxes.forEach(showDesktop);
  }
  shared = null;
  if (held) host.releaseBuffer(held);
  held = null;
});
function unload(id: string) {
  const b = boxes.get(id);
  if (!b) return;
  b.worker.terminate();
  b.canvas.remove();
  boxes.delete(id);
  if (b.on) tell({ t: "off", id });
}
/** 動かしたまま、変えられる値だけを入れ替える */
function tune(effect: Effect) {
  const b = boxes.get(effect.id);
  if (!b) return;
  b.effect = effect;
  b.worker.postMessage({ t: "tune", effect } satisfies ToWorker);
}
/** 5秒たっても進まなければ、固まったとみなしてあきらめる。GPU の無い PC で、遅くても進んでいる間は待つ */
function shoot(n: number, effect: Effect, size: { at: number; width: number; height: number }) {
  const worker = newWorker();
  const done = (png: ArrayBuffer | null) => {
    clearTimeout(limit);
    worker.terminate();
    tell({ t: "shot", n, png }, png ? [png] : []);
  };
  const wait = () => setTimeout(() => done(null), 5000);
  let limit = wait();
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (data.t !== "pong") return done(data.t === "shot" ? data.png : null);
    clearTimeout(limit);
    limit = wait();
  };
  worker.onerror = () => done(null);
  worker.postMessage({ t: "shot", effect, size } satisfies ToWorker);
}

/** 直せないときと、長くかかりすぎるときは、もとのコードのまま返す */
function mend(n: number, codes: string[]) {
  const worker = newWorker();
  const asIs = codes.map((code) => ({ code, troubles: [] })), done = (list: Mended[]) => {
    clearTimeout(limit);
    worker.terminate();
    tell({ t: "mended", n, list });
  };
  const limit = setTimeout(() => done(asIs), 5000);
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => done(data.t === "mended" ? data.list : asIs);
  worker.onerror = () => done(asIs);
  worker.postMessage({ t: "mend", codes } satisfies ToWorker);
}

/** 連番画像を作っている Worker。1コマごとに頼んで返事を待つので、止まったら見分けられる */
const films = new Map<number, { worker: Worker; limit: number }>();
function film(n: number, effect: Effect) {
  const worker = newWorker(), f = { worker, limit: 0 };
  films.set(n, f);
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (data.t === "problem") return endFilm(n, data.text);
    if (data.t !== "film") return;
    clearTimeout(f.limit);
    tell({ t: "film", n, part: data.part }, "png" in data.part ? [data.part.png] : []);
    if (data.part.is === "end") endFilm(n);
  };
  worker.onerror = (e) => endFilm(n, e.message);
  askFilm(n, { t: "film", effect });
}
/** 頼む。1コマに長くかかりすぎたら、止まったとみなす */
function askFilm(n: number, m: ToWorker = { t: "more" }) {
  const f = films.get(n);
  if (!f) return;
  f.limit = window.setTimeout(() => endFilm(n, FROZEN), 10000);
  f.worker.postMessage(m);
}
function endFilm(n: number, fail?: string) {
  const f = films.get(n);
  if (!f) return;
  clearTimeout(f.limit);
  f.worker.terminate();
  films.delete(n);
  if (fail !== undefined) tell({ t: "film", n, part: { is: "fail", text: fail } });
}

// ───── 作っている途中のものを、箱ごとの小さな絵にする係。作る画面を開いている間だけ動かす ─────
let lab: { worker: Worker; askedAt: number; look: string; /** カメラを使う箱がある */ sees: boolean } | null = null;
/** 固まったときの中身。同じものは、もう動かさない */
let stuck = "";
function closeLab() {
  lab?.worker.terminate();
  lab = null;
}
function toLab(m: Extract<ToBoxes, { t: "lab" }>["m"]) {
  if (m.t === "close") return closeLab();
  const look = m.t === "open" ? lookOf(m.effect) : null;
  if (look !== null && look === stuck) return;
  if (!lab && (look !== null || m.t === "tiles")) {
    const worker = newWorker();
    lab = { worker, askedAt: 0, look: "", sees: false };
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.t === "pong") { if (lab) lab.askedAt = 0; }
      else if (data.t === "lab") tell({ t: "lab", m: data.m }, "face" in data.m ? [data.m.face] : []);
    };
  }
  if (lab && look !== null) lab.look = look;
  lab?.worker.postMessage({ t: "lab", m } satisfies ToWorker);
  if (!lab || m.t !== "open") return;
  const saw = lab.sees;
  lab.sees = usesCamera(m.effect, true);
  if (lab.sees && !saw) lab.worker.postMessage({ t: "lab", m: camera } satisfies ToWorker);
}

addEventListener("message", ({ data: m, source }: MessageEvent<ToBoxes>) => {
  if (source !== parent) return;
  if (m.t === "load") return load(m.effect);
  if (m.t === "unload") return unload(m.id);
  if (m.t === "tune") return tune(m.effect);
  if (m.t === "shot") return shoot(m.n, m.effect, m.size);
  if (m.t === "mend") return mend(m.n, m.codes);
  if (m.t === "film") return film(m.n, m.effect);
  if (m.t === "more") return askFilm(m.n);
  if (m.t === "unfilm") return endFilm(m.n);
  if (m.t === "lab") return toLab(m.m);
  if (m.t === "mouse") return boxes.forEach((b) => b.on && b.worker.postMessage(m satisfies ToWorker));
  if (m.t === "windows") {
    windows = m;
    return boxes.forEach((b) => b.on && b.worker.postMessage(m satisfies ToWorker));
  }
  if (m.t === "sound") {
    sound = m;
    return boxes.forEach((b) => b.on && b.worker.postMessage(m satisfies ToWorker));
  }
  if (m.t === "camera") {
    // 1コマは大きいので、使うものにだけ、写しを配る
    camera.frame?.close();
    camera = m;
    boxes.forEach((b) => b.on && usesCamera(b.effect) && b.worker.postMessage(m satisfies ToWorker));
    if (lab?.sees) lab.worker.postMessage({ t: "lab", m } satisfies ToWorker);
    return;
  }
  if (m.t === "real") return void (real = true);
  const b = boxes.get(m.id);
  if (!b) return m.t === "press" ? tell({ t: "off", id: m.id }) : undefined;
  if (m.t === "press") {
    if (!b.on) for (const now of [windows, sound, ...(usesCamera(b.effect) ? [camera] : [])]) b.worker.postMessage(now satisfies ToWorker);
    if (real && !b.on && usesDesktop(b.effect)) {
      // 前に出たときの古い絵を見せない
      b.worker.postMessage(UNSEEN satisfies ToWorker);
      b.given = 0;
    }
    b.on = true;
    showDesktop(b);
    b.canvas.style.zIndex = String(++front); // あとから叩かれたものほど手前。1つのキーに重ねたものは、重ねた順に届く
  }
  b.worker.postMessage((m.t === "press" ? { t: "press", mouse: m.mouse, place: m.place, at: m.at } : { t: m.t }) satisfies ToWorker);
});

// 固まったもの（無限ループなど）は、呼びかけに返事が無いので見分けられる。止めて作り直す。
// シェーダーを作っている間も返事ができないので、準備が済むまでは長く待つ
const FROZEN = "動きが止まったので、いったん消しました（終わらない繰り返しがあるかもしれません）";
setInterval(() => {
  const now = performance.now();
  for (const b of [...boxes.values()]) {
    if (!b.on) {
      b.askedAt = 0;
    } else if (!b.askedAt) {
      b.askedAt = now;
      b.worker.postMessage({ t: "ping" } satisfies ToWorker);
    } else if (now - b.askedAt > (b.ready ? 2500 : 10000)) {
      tell({ t: "problem", id: b.effect.id, line: 0, text: FROZEN });
      load(b.effect);
    }
  }
  if (lab && !lab.askedAt) {
    lab.askedAt = now;
    lab.worker.postMessage({ t: "ping" } satisfies ToWorker);
  } else if (lab && now - lab.askedAt > 8000) {
    stuck = lab.look;
    closeLab();
    tell({ t: "lab", m: { t: "troubles", all: [{ box: 0, line: 0, raw: "", text: FROZEN }] } });
  }
}, 500);

// 描く面は、画面の本当の点の数にする（backlog C6）。中身が空でも、ページの高さが小窓いっぱいになるようにしてから測る
document.documentElement.style.height = "100%";
new ResizeObserver(([e]) => {
  const { inlineSize, blockSize } = e!.devicePixelContentBoxSize[0]!;
  size = { width: Math.max(inlineSize, 1), height: Math.max(blockSize, 1) };
  boxes.forEach((b) => b.worker.postMessage({ t: "size", ...size } satisfies ToWorker));
}).observe(document.documentElement, { box: "device-pixel-content-box" });
tell({ t: "ready" });
