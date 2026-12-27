// HTML をまるごとエフェクトにするとき、そのページの前に1つだけ足す、橋渡しのコード（ADR 0012 判断3）。貼った HTML は、1文字も直さない。
// 叩くと keydown、離すと keyup、マウスの場所は mousemove として届き、ページが close() を呼ぶと消える。どれも、Web にもとからある言葉。
import type { FromPage, PageNote, ToPage } from "./page-messages";

const outside = parent, send = (m: FromPage, move: Transferable[] = []) => outside.postMessage(m, "*", move);
const KEYS: Record<string, [key: string, keyCode: number]> = {
  Space: [" ", 32], ArrowLeft: ["ArrowLeft", 37], ArrowUp: ["ArrowUp", 38], ArrowRight: ["ArrowRight", 39], ArrowDown: ["ArrowDown", 40], Enter: ["Enter", 13],
  Minus: ["-", 189], Equal: ["=", 187], BracketLeft: ["[", 219], BracketRight: ["]", 221], Semicolon: [";", 186], Quote: ["'", 222], Backslash: ["\\", 220], Comma: [",", 188], Period: [".", 190], Slash: ["/", 191],
};
/** キーの番号（KeyA など）から、ページが受け取る形にする。パネルのボタンで試したときなど、キーでないものは、スペースにする */
function keyOf(code: string): KeyboardEventInit {
  const letter = /^Key([A-Z])$/.exec(code)?.[1], digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
  if (!letter && !digit && !KEYS[code]) code = "Space";
  const [key, keyCode] = letter ? [letter.toLowerCase(), letter.charCodeAt(0)] : digit ? [digit, 48 + Number(digit)] : KEYS[code]!;
  return { code, key, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit;
}
const body = () => document.body ?? document.documentElement;
let point = { clientX: innerWidth / 2, clientY: innerHeight / 2 };
function move([x, y]: [number, number]) {
  const to = { clientX: x * innerWidth, clientY: y * innerHeight }, how = { ...to, screenX: to.clientX, screenY: to.clientY, movementX: to.clientX - point.clientX, movementY: to.clientY - point.clientY, bubbles: true, cancelable: true, composed: true };
  point = to;
  const on = document.elementFromPoint(to.clientX, to.clientY) ?? body();
  on.dispatchEvent(new PointerEvent("pointermove", { ...how, pointerType: "mouse", isPrimary: true }));
  on.dispatchEvent(new MouseEvent("mousemove", how));
}

/** 画面に見えている canvas を、重なりの順に写す。描き終わった直後でないと、WebGL の絵は消えている */
function shoot(n: number, width: number, height: number) {
  requestAnimationFrame(() => {
    const paper = new OffscreenCanvas(width, height), ctx = paper.getContext("2d")!, sx = width / innerWidth, sy = height / innerHeight;
    const all = [...document.querySelectorAll("canvas")].filter((c) => c.width > 1 && c.height > 1);
    const fail = () => send({ t: "shot", n, png: null });
    if (!all.length) return fail();
    try {
      for (const e of [document.documentElement, body()]) { ctx.fillStyle = getComputedStyle(e).backgroundColor; ctx.fillRect(0, 0, width, height); }
      for (const c of all) { const r = c.getBoundingClientRect(); ctx.drawImage(c, r.x * sx, r.y * sy, r.width * sx, r.height * sy); }
      paper.convertToBlob({ type: "image/png" }).then((b) => b.arrayBuffer()).then((png) => send({ t: "shot", n, png }, [png]), fail);
    } catch { fail(); } // よそから読んだ絵が混ざっていると、写せない
  });
}

addEventListener("message", ({ source, data: m }: MessageEvent<ToPage>) => {
  if (source !== outside || !m) return;
  if (m.t === "ping") send({ t: "pong" });
  else if (m.t === "shoot") shoot(m.n, m.width, m.height);
  else if (m.t === "mouse") move(m.mouse);
  else if (m.t === "down" || m.t === "up") {
    move(m.mouse);
    (document.activeElement ?? body()).dispatchEvent(new KeyboardEvent(m.t === "down" ? "keydown" : "keyup", keyOf(m.code)));
  }
});
window.close = () => send({ t: "close" });

// ───── 見えない所で小さな絵を作るときは、音を出さない ─────
if (window.name === "shot") {
  const { connect } = AudioNode.prototype, { play } = HTMLMediaElement.prototype;
  AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode | AudioParam, ...more: number[]) {
    return to instanceof AudioDestinationNode ? to : (connect as (...a: unknown[]) => AudioNode).call(this, to, ...more);
  } as typeof connect;
  HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
  addEventListener("play", (e) => { (e.target as HTMLMediaElement).muted = true; }, true);
  speechSynthesis.speak = () => {};
}
window.name = "";

// ───── 起きたことを、作っている人に知らせる ─────
let notes = 0;
const note = (is: PageNote["is"], text: unknown, line = 0) => { if (notes++ < 30) send({ t: "note", note: { is, text: String(text).slice(0, 300), line } }); };
addEventListener("error", (e) => {
  if (e instanceof ErrorEvent) return note("error", e.message, e.lineno);
  const t = (e as Event).target as { src?: string; href?: string } | null, url = t?.src || t?.href;
  if (url && !/^(?:data|blob):/.test(url)) note("missing", url);
}, true);
addEventListener("unhandledrejection", (e) => note("error", (e.reason as Error | undefined)?.message ?? e.reason));
addEventListener("securitypolicyviolation", (e) => { if (/^https?:|^wss?:/.test(e.blockedURI)) note("blocked", e.blockedURI); });
const ready = () => send({ t: "ready" });
if (document.readyState === "complete") ready(); else addEventListener("load", ready, { once: true });

// ───── 隔離していると使えない、しまう場所の代わり。閉じると消える ─────
for (const name of ["localStorage", "sessionStorage"] as const) {
  try { void window[name]; } catch {
    const kept = new Map<string, string>(), store = {
      get length() { return kept.size; }, key: (i: number) => [...kept.keys()][i] ?? null, getItem: (k: string) => kept.get(String(k)) ?? null,
      setItem: (k: string, v: string) => void kept.set(String(k), String(v)), removeItem: (k: string) => void kept.delete(String(k)), clear: () => kept.clear(),
    };
    Object.defineProperty(window, name, { configurable: true, value: new Proxy(store, {
      get: (o, k) => (k in o ? o[k as keyof typeof o] : typeof k === "string" ? kept.get(k) : undefined),
      set: (_, k, v) => { kept.set(String(k), String(v)); return true; },
      deleteProperty: (_, k) => { kept.delete(String(k)); return true; },
    }) });
  }
}
try { void document.cookie; } catch { Object.defineProperty(document, "cookie", { configurable: true, get: () => "", set() {} }); }
