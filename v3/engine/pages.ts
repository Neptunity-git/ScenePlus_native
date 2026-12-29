// HTML をまるごとエフェクトにしたものを動かす（ADR 0012 判断3・4、ADR 0013 判断5）。1つに小窓1枚。
// 小窓は隔離してあり（sandbox・CSP・別の住所）、Stage が用意した閉じた囲いの中に置く。Tauri の機能は使わない。
import { howOf, type Effect } from "./effect";
import type { At } from "./messages";
import type { FromPage, PageNote, ToPage } from "./page-messages";
import type { BoxesPage } from "./stage";
import { Turn } from "./turn";

/** ページを出す所ごとに違うこと */
export type PageHost = {
  /** ページの住所か、中身を用意する。shot：小さな絵を作るときと、道具を取り込むとき */
  open: (e: Effect, why: "show" | "shot") => Promise<BoxesPage>;
  /** 固まったページの、プロセスを終わらせる */
  end?: (e: Effect, why: "show" | "shot") => void;
  /** ページの横幅（px）。これで並べてから、置いた所に合わせて縮める。無ければ、置いた所の大きさのまま */
  width?: number;
};
type Listeners = {
  onOff: (id: string) => void;
  onProblem: (id: string, text: string) => void;
  onNote?: (id: string, note: PageNote) => void;
};

/** 叩かれる前から開いておく数。1枚で 25MB ほど使う */
export const MAX_WARM = 4;
/** 返事が無いとき、固まったとみなすまで（ミリ秒）。開く途中は、大きな道具を読んでいることがあるので、長く待つ */
const SILENT = 2500, OPENING = 15000;
const FROZEN = "動きが止まったので、いったん消しました（終わらない繰り返しがあるかもしれません）";
/** 画面の外。ここに置いた小窓は、ブラウザが絵を描くのを休む */
const ASIDE = "translate(-300vw, 0)";

/** 叩かれるのを待つページか。そうなら、先に開いて待たせておく。違えば、叩いたときに開く（開いたときから動き出すものは、初めから見せたい） */
export const waitsForKey = (html: string) => /keydown|keypress|keyup|keyPressed/.test(html);
const isBuffer = (v: unknown): v is ArrayBuffer => v instanceof ArrayBuffer && v.byteLength < 20_000_000;
/** ページから届いたものは、形が違うかもしれない */
function noteOf(v: unknown): PageNote | null {
  const n = (v ?? {}) as Partial<PageNote>;
  return (n.is === "error" || n.is === "missing" || n.is === "blocked") && typeof n.text === "string" ? { is: n.is, text: n.text.slice(0, 300), line: Number(n.line) || 0 } : null;
}

/** 開いている小窓1枚 */
class Frame {
  readonly el = document.createElement("iframe");
  /** 開き終わった */
  ready = false;
  /** 開き終わる前に送ったもの */
  private waiting: ToPage[] = [];
  /** 返事を待ち始めた時刻。待っていなければ 0 */
  askedAt = performance.now();
  gone = false;
  constructor(root: Node, readonly effect: Effect, readonly why: "show" | "shot", private host: PageHost, private hear: (m: FromPage) => void) {
    this.el.sandbox.value = "allow-scripts"; // allow-same-origin は、決して付けない（ADR 0012 判断4）
    this.el.allow = "autoplay";
    this.el.name = why; // 小さな絵を作るときは、bridge.ts が音を消す
    this.el.title = "エフェクト";
    this.el.tabIndex = -1;
    this.el.style.cssText = "position:absolute;left:0;top:0;border:0;pointer-events:none;background:transparent;color-scheme:normal;transform-origin:0 0";
    addEventListener("message", this.onMessage);
    void host.open(effect, why).then((page) => {
      if (this.gone) return;
      Object.assign(this.el, page);
      root.appendChild(this.el);
    });
  }
  private onMessage = ({ source, data: m }: MessageEvent<FromPage>) => {
    if (!source || source !== this.el.contentWindow || typeof m !== "object" || !m) return;
    if (m.t === "pong") this.askedAt = 0;
    if (m.t === "ready" && !this.ready) {
      [this.ready, this.askedAt] = [true, 0];
      for (const w of this.waiting.splice(0)) this.post(w);
    }
    this.hear(m);
  };
  private post(m: ToPage) { this.el.contentWindow?.postMessage(m, "*"); }
  send(m: ToPage) {
    if (this.ready) this.post(m);
    else if (m.t !== "mouse" && m.t !== "ping") this.waiting.push(m);
  }
  /** 固まっていれば true。呼ぶたびに、次の返事を頼む */
  frozen(now: number): boolean {
    if (this.askedAt) return now - this.askedAt > (this.ready ? SILENT : OPENING);
    this.askedAt = now;
    this.send({ t: "ping" });
    return false;
  }
  close(frozen = false) {
    this.gone = true;
    removeEventListener("message", this.onMessage);
    this.el.remove();
    if (frozen) this.host.end?.(this.effect, this.why);
  }
}
type Page = { /** ページに知らせた、押しているキー */ down: Set<string>; effect: Effect; turn: Turn; frame: Frame | null; on: boolean; warm: boolean; /** 開いただけで固まったので、もう先には開かない */ bad: boolean };

/** 1回だけ開いて、叩いて見たもの */
export type Visit = { png: ArrayBuffer | null; notes: PageNote[]; opened: boolean };

export class Pages {
  private pages = new Map<string, Page>();
  private size = { w: 1, h: 1, scale: 1 };
  private drawing = 0;
  private visits = new Set<Frame>();
  private watch: number;
  /** 前に、固まっていないかを見た時刻 */
  private checkedAt = 0;
  private look: ResizeObserver;
  constructor(private root: ShadowRoot, box: HTMLElement, private host: PageHost, private to: Listeners) {
    this.look = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = box, scale = host.width && w ? w / host.width : 1;
      this.size = { w: w / scale, h: h / scale, scale };
      for (const p of this.pages.values()) if (p.frame) this.put(p.frame, p.on);
      for (const f of this.visits) this.put(f, true);
    });
    this.look.observe(box);
    this.watch = window.setInterval(() => this.check(), 500);
  }
  destroy() {
    clearInterval(this.watch);
    cancelAnimationFrame(this.drawing);
    this.look.disconnect();
    for (const id of [...this.pages.keys()]) this.unload(id);
    for (const f of this.visits) f.close();
    this.visits.clear();
  }
  private put({ el }: Frame, seen: boolean) {
    const { w, h, scale } = this.size;
    [el.style.width, el.style.height] = [`${w}px`, `${h}px`];
    el.style.transform = `${seen ? "" : ASIDE} scale(${scale})`;
  }
  private open(p: Page) {
    const { id } = p.effect;
    p.frame = new Frame(this.root, p.effect, "show", this.host, (m) => {
      const note = m.t === "note" && noteOf(m.note);
      if (note) this.to.onNote?.(id, note);
      else if (m.t === "close" && p.on) this.off(p);
    });
    this.put(p.frame, p.on);
  }
  /** 用意する。warm なら、叩かれるのを待つページは、先に開いておく */
  load(effect: Effect, warm: boolean) {
    this.unload(effect.id);
    const p: Page = { down: new Set(), effect, turn: new Turn(howOf(effect, effect.show)), frame: null, on: false, warm: false, bad: false };
    this.pages.set(effect.id, p);
    this.keepWarm(effect.id, warm);
  }
  has(id: string) { return this.pages.has(id); }
  keepWarm(id: string, warm: boolean) {
    const p = this.pages.get(id);
    if (!p || p.on) { if (p) p.warm = warm; return; }
    p.warm = warm && waitsForKey(p.effect.html!.text);
    if (p.warm && !p.bad) { if (!p.frame) this.open(p); } else if (p.frame) { p.frame.close(); p.frame = null; }
  }
  unload(id: string) {
    const p = this.pages.get(id);
    if (!p) return;
    this.pages.delete(id);
    p.frame?.close();
    if (p.on) this.to.onOff(id);
  }
  press(id: string, code: string, mouse: At, z: number) {
    const p = this.pages.get(id);
    if (!p) return this.to.onOff(id);
    const how = p.turn.press(performance.now());
    if (how === "end") return; // ページには知らせない。知らせると、出だしの動きがもう一度始まる
    if (how === "start") {
      p.on = true;
      if (!p.frame) this.open(p);
      this.put(p.frame!, true);
      p.frame!.el.style.opacity = "1";
      if (!this.drawing) this.drawing = requestAnimationFrame(this.tick);
    }
    p.frame!.el.style.zIndex = String(z);
    p.down.add(code);
    p.frame!.send({ t: "down", code, mouse });
  }
  /** last：押しているキーが、もう無い */
  release(id: string, code: string, mouse: At, last: boolean) {
    const p = this.pages.get(id);
    if (!p?.on) return;
    if (p.down.delete(code)) p.frame!.send({ t: "up", code, mouse });
    if (last) p.turn.release(performance.now());
  }
  mouse(mouse: At) {
    for (const p of this.pages.values()) if (p.on) p.frame!.send({ t: "mouse", mouse });
  }
  /** 開き直す（道具を取り込んだあと）。出ていれば、消える */
  reopen(id: string) {
    const p = this.pages.get(id);
    if (!p) return;
    p.bad = false;
    if (p.on) return this.off(p);
    p.frame?.close();
    p.frame = null;
    this.keepWarm(id, p.warm);
  }
  hurry(id: string) { this.pages.get(id)?.turn.hurry(performance.now()); }
  stop(id: string) { const p = this.pages.get(id); if (p?.on) this.off(p); }
  /** 消えた。次に叩いたとき、最初から始まるように、開き直しておく */
  private off(p: Page, frozen = false) {
    p.turn.stop();
    p.down.clear();
    p.on = false;
    p.frame?.close(frozen);
    p.frame = null;
    if (frozen && !p.bad) p.bad = true;
    this.keepWarm(p.effect.id, p.warm);
    this.to.onOff(p.effect.id);
  }
  private tick = (now: number) => {
    let any = false;
    for (const p of [...this.pages.values()]) {
      if (!p.on) continue;
      const t = p.turn.tick(now);
      if (!t) { this.off(p); continue; }
      any = true;
      const o = String(Math.round(t.opacity * 100) / 100);
      if (p.frame!.el.style.opacity !== o) p.frame!.el.style.opacity = o;
    }
    this.drawing = any ? requestAnimationFrame(this.tick) : 0;
  };
  private check() {
    const now = performance.now(), rested = now - this.checkedAt > 1500;
    this.checkedAt = now;
    // PC が眠っていたときなど、こちらも止まっていたなら、返事が無いのは、ページのせいではない
    if (rested) for (const p of this.pages.values()) if (p.frame?.askedAt) p.frame.askedAt = now;
    for (const p of [...this.pages.values()]) {
      if (!p.frame?.frozen(now)) continue;
      if (p.on) {
        this.off(p, true);
        this.to.onProblem(p.effect.id, FROZEN);
      } else {
        p.bad = true;
        p.frame.close(true);
        p.frame = null;
      }
    }
  }
  /** 見えない所で1回だけ開き、叩いて、少し待つ。小さな絵を作るときと、足りない道具を調べるときに使う */
  visit(effect: Effect, seconds: number, width: number, height: number): Promise<Visit> {
    return new Promise((ok) => {
      const notes: PageNote[] = [], n = 1, end = (png: ArrayBuffer | null, frozen = false) => {
        clearTimeout(limit);
        this.visits.delete(f);
        f.close(frozen);
        ok({ png, notes, opened: f.ready });
      };
      const f: Frame = new Frame(this.root, effect, "shot", this.host, (m) => {
        const note = m.t === "note" && noteOf(m.note);
        if (note) notes.push(note);
        else if (m.t === "shot" && m.n === n) end(isBuffer(m.png) ? m.png : null);
        else if (m.t === "ready") {
          // 叩いたとたんに固まるものや、よそのページへ移ろうとするものを、いつまでも待たない
          clearTimeout(limit);
          limit = window.setTimeout(() => end(null, true), seconds * 1000 + SILENT);
          setTimeout(() => f.send({ t: "shoot", n, width, height }), seconds * 1000);
        }
      });
      let limit = window.setTimeout(() => end(null, true), OPENING);
      this.visits.add(f);
      this.put(f, true);
      // 見えなくても、画面の中に置く。外に出すと、ブラウザが描くのを休み、絵が撮れない
      [f.el.style.opacity, f.el.style.zIndex] = ["0", "-1"];
      f.send({ t: "down", code: "Space", mouse: [0.5, 0.55] });
    });
  }
}

/** 音を出しそうなページか。作る画面で、くり返し叩いて見せると、うるさい */
export const makesSound = (html: string) => /AudioContext|new Audio\b|<audio|<video|speechSynthesis/.test(html);

/** canvas を使わないページの、一覧に出す絵の代わり。名前を書いた札 */
export async function cardFace(name: string, width: number, height: number): Promise<ArrayBuffer> {
  const paper = new OffscreenCanvas(width, height), ctx = paper.getContext("2d")!, hue = [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) % 360, 7);
  const g = ctx.createLinearGradient(0, 0, width, height);
  g.addColorStop(0, `hsl(${hue} 60% 22%)`);
  g.addColorStop(1, `hsl(${(hue + 50) % 360} 70% 10%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${height * 0.3}px sans-serif`;
  ctx.fillText("</>", width / 2, height * 0.42);
  ctx.font = `${height * 0.12}px sans-serif`;
  ctx.fillText([...name].slice(0, 14).join(""), width / 2, height * 0.74, width * 0.9);
  return (await paper.convertToBlob({ type: "image/png" })).arrayBuffer();
}
