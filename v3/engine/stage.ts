// エフェクトを並べて動かす側。箱専用の小窓を1枚持ち、出す・止める・片付けるを頼む（ADR 0012 判断2）。
// 透明な画面と、パネルの中の見本（MONITOR・一覧の絵）の両方で使う。Tauri の機能は使わない。
import type { Seen } from "./camera";
import { onlyValuesDiffer, shotOf, type Effect } from "./effect";
import type { FilmPart } from "./film";
import { placeOf } from "./keyplace";
import type { At, FromBoxes, FromLab, Stat, ToBoxes } from "./messages";
import type { PageNote } from "./page-messages";
import { cardFace, MAX_WARM, Pages, type PageHost, type Visit } from "./pages";
import type { Mended } from "./shader";
import type { Sound } from "./sound";
import type { Touch } from "./touch";
import type { Rect } from "./windows";

/** 連番画像の部品を1つ受け取る。返した Promise が済むと、次を頼む */
export type OnFilm = (part: FilmPart | { is: "fail"; text: string }) => Promise<void>;

/** 同時に出せる数。超えたら、古いものから急いで消す */
export const MAX_ON = 8;
/** 叩いた瞬間に出せるように、先に用意しておく数。超えたら、しばらく使っていないものから片付ける */
export const MAX_READY = 12;

/** 小窓の中身。住所（アプリの中）か、HTML そのもの（ふつうのブラウザで試すとき） */
export type BoxesPage = { src: string } | { srcdoc: string };
type Listeners = {
  /** 出ているものの数が変わった */
  onCount?: (count: number) => void;
  onProblem?: (id: string, line: number, text: string) => void;
  onStat?: (id: string, stat: Stat) => void;
  /** 箱ごとの小さな絵の係から */
  onLab?: (m: FromLab) => void;
  /** HTML のエフェクトで起きたこと */
  onNote?: (id: string, note: PageNote) => void;
};

export class Stage {
  private frame = document.createElement("iframe");
  private ready: Promise<void>;
  private effects = new Map<string, Effect>();
  /** 用意してあるもの。後ろほど、最近使った */
  private loaded = new Set<string>();
  /** 出ているもの → 押しているキー。後ろほど、最近叩いた */
  private on = new Map<string, Set<string>>();
  private shots = new Map<number, (png: ArrayBuffer | null) => void>();
  private mends = new Map<number, (list: Mended[]) => void>();
  private films = new Map<number, OnFilm>();
  private hear: (e: MessageEvent<FromBoxes>) => void;
  /** HTML をまるごとエフェクトにしたものの係 */
  private pages: Pages;
  private box = document.createElement("div");
  /** マウスの場所 */
  private at: At = [0.5, 0.5];
  /** 重なりの順。あとから叩かれたものほど手前。箱のエフェクトは、小窓1枚にまとまって動く */
  private front = 0;

  constructor(parent: HTMLElement, page: BoxesPage, host: PageHost, private to: Listeners = {}) {
    // 小窓どうしが、互いを見つけて話せないように、閉じた囲いに入れる（ADR 0013 判断5の4）
    this.box.className = "effects";
    this.box.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    const root = this.box.attachShadow({ mode: "closed" });
    this.pages = new Pages(root, this.box, host, {
      onOff: (id) => { if (this.on.delete(id)) this.to.onCount?.(this.on.size); },
      onProblem: (id, text) => this.to.onProblem?.(id, 0, text),
      onNote: (id, note) => this.to.onNote?.(id, note),
    });
    const f = this.frame;
    f.sandbox.value = "allow-scripts"; // allow-same-origin は、決して付けない（ADR 0012 判断4）
    Object.assign(f, page);
    f.name = "boxes"; // 本体が、画面の絵を渡す相手を、この名前で見つける（app/src/desktop.rs）
    f.title = "エフェクト";
    f.tabIndex = -1;
    f.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none;background:transparent;color-scheme:normal";
    let opened!: () => void;
    this.ready = new Promise((ok) => (opened = ok));
    this.hear = ({ source, data }) => {
      if (source !== f.contentWindow) return;
      if (data.t === "ready") opened();
      else if (data.t === "problem") this.to.onProblem?.(data.id, data.line, data.text);
      else if (data.t === "lab") this.to.onLab?.(data.m);
      else if (data.t === "off") {
        if (this.on.delete(data.id)) this.to.onCount?.(this.on.size);
        if (data.stat) this.to.onStat?.(data.id, data.stat);
      } else if (data.t === "film") {
        const n = data.n, on = this.films.get(n), last = data.part.is === "end" || data.part.is === "fail";
        if (last) this.films.delete(n);
        void on?.(data.part).then(() => { if (!last && this.films.has(n)) this.send({ t: "more", n }); });
      } else if (data.t === "shot") {
        this.shots.get(data.n)?.(data.png);
        this.shots.delete(data.n);
      } else if (data.t === "mended") {
        this.mends.get(data.n)?.(data.list);
        this.mends.delete(data.n);
      }
    };
    addEventListener("message", this.hear);
    root.append(f);
    parent.append(this.box);
  }
  destroy() {
    removeEventListener("message", this.hear);
    this.pages.destroy();
    this.box.remove();
  }
  private send(m: ToBoxes, move: Transferable[] = []) {
    void this.ready.then(() => this.frame.contentWindow?.postMessage(m, "*", move));
  }
  private use(id: string) {
    const effect = this.effects.get(id);
    if (!effect) return false;
    if (effect.html) {
      if (!this.pages.has(id)) this.pages.load(effect, false);
      return true;
    }
    if (!this.loaded.delete(id)) this.send({ t: "load", effect });
    this.loaded.add(id);
    for (const old of this.loaded) {
      if (this.loaded.size <= MAX_READY) break;
      if (!this.on.has(old)) this.unload(old);
    }
    return true;
  }
  private unload(id: string) {
    this.pages.unload(id);
    if (this.loaded.delete(id)) this.send({ t: "unload", id });
  }

  /** 使うエフェクトを決めて、用意しておく。中身が変わったものは作り直す。値だけなら、動かしたまま変える。
   * using：list の先頭から、いま使っているものの数。HTML のエフェクトは重いので、使っているものだけを、先に開いておく */
  prepare(list: Effect[], using = 0) {
    const next = new Map(list.map((e) => [e.id, e]));
    for (const [id, old] of this.effects) {
      const now = next.get(id);
      if (now === old) continue;
      if (!now || !onlyValuesDiffer(old, now)) this.unload(id);
      else if (this.loaded.has(id)) this.send({ t: "tune", effect: now });
    }
    this.effects = next;
    for (const e of list.filter((e) => !e.html).slice(0, MAX_READY)) this.use(e.id);
    const warm = new Set(list.slice(0, using).filter((e) => e.html).slice(0, MAX_WARM).map((e) => e.id));
    for (const e of list) if (e.html) { if (this.pages.has(e.id)) this.pages.keepWarm(e.id, warm.has(e.id)); else if (warm.has(e.id)) this.pages.load(e, true); }
  }
  /** key は、押したキー（同じエフェクトを2つのキーに割り当てても、両方を離すまで押している扱いにする） */
  press(id: string, key: string, mouse: At, at = performance.timeOrigin + performance.now()) {
    if (!this.use(id)) return;
    const keys = this.on.get(id) ?? new Set();
    this.on.delete(id);
    this.on.set(id, keys.add(key));
    const over = [...this.on.keys()].slice(0, Math.max(this.on.size - MAX_ON, 0));
    for (const old of over) { if (this.isPage(old)) this.pages.hurry(old); else this.send({ t: "hurry", id: old }); }
    this.at = mouse;
    if (this.isPage(id)) this.pages.press(id, key, mouse, ++this.front);
    else {
      this.frame.style.zIndex = String(++this.front);
      this.send({ t: "press", id, mouse, place: placeOf(key, mouse), at });
    }
    this.to.onCount?.(this.on.size);
  }
  release(id: string, key: string) {
    const keys = this.on.get(id);
    if (!keys?.delete(key)) return;
    if (this.isPage(id)) this.pages.release(id, key, this.at, !keys.size);
    else if (!keys.size) this.send({ t: "release", id });
  }
  private isPage(id: string) {
    return !!this.effects.get(id)?.html;
  }
  isOn(id: string) {
    return this.on.has(id);
  }
  /** いま出ているもの */
  shown(): string[] {
    return [...this.on.keys()];
  }
  /** touch：どのボタンを押しながら動かしているか、外へ出たか / wheel：前の知らせから回した目盛り */
  mouse(mouse: At, touch: Touch = 1, wheel = 0) {
    this.at = mouse;
    if (!this.on.size) return;
    this.send({ t: "mouse", mouse, touch, wheel });
    this.pages.mouse(mouse);
  }
  /** 開いているウィンドウの場所。手前から順 */
  windows(rects: Rect[]) {
    this.send({ t: "windows", rects });
  }
  /** 鳴っている音。null なら、見本の拍子で動かす */
  sound(sound: Sound | null) {
    this.send({ t: "sound", sound });
  }
  /** 本物の画面の絵を使う（透明な画面だけ）。呼ばなければ、見本の画面で動かす */
  realDesktop() {
    this.send({ t: "real" });
  }
  /** カメラに映ったもの。frame は、渡したら、こちらでは使えなくなる */
  camera(seen: Seen) {
    this.send(seen, seen.frame ? [seen.frame] : []);
  }
  /** 出ているものを、すぐに消す。選ばなければ、全部 */
  clear(only?: string[]) {
    for (const id of this.shown().filter((id) => !only || only.includes(id))) { if (this.isPage(id)) this.pages.stop(id); else this.send({ t: "stop", id }); }
  }
  /** HTML のエフェクトを、開き直す（道具を取り込んだあと） */
  reopen(id: string) {
    this.pages.reopen(id);
  }
  /** HTML のエフェクトを、見えない所で1回だけ開いて、叩いてみる */
  visit(effect: Effect, seconds: number): Promise<Visit> {
    return this.pages.visit(effect, seconds, 320, 180);
  }
  /** 箱ごとの小さな絵の係を動かす。作る画面でだけ使う */
  lab(m: Extract<ToBoxes, { t: "lab" }>["m"]) {
    this.send({ t: "lab", m });
  }
  /** 一覧に出す小さな絵（PNG）。作れなければ null */
  async shot(effect: Effect, width: number, height: number): Promise<ArrayBuffer | null> {
    if (effect.html) return (await this.pages.visit(effect, effect.shot ?? 0.5, width, height)).png ?? cardFace(effect.name, width, height);
    const n = ++Stage.count;
    this.send({ t: "shot", n, effect, size: { at: shotOf(effect), width, height } });
    return new Promise((ok) => this.shots.set(n, ok));
  }
  /** HLSL の箱のコードを、直さなくても動く書き方にする（書き出した先には、アプリの中の直しが無いため） */
  mend(codes: string[]): Promise<Mended[]> {
    if (!codes.length) return Promise.resolve([]);
    const n = ++Stage.count;
    this.send({ t: "mend", n, codes });
    return new Promise((ok) => this.mends.set(n, ok));
  }
  /** 1回叩いた分を、連番画像にする。戻り値を呼ぶと、やめる */
  film(effect: Effect, on: OnFilm): () => void {
    const n = ++Stage.count;
    this.films.set(n, on);
    this.send({ t: "film", n, effect });
    return () => {
      if (this.films.delete(n)) this.send({ t: "unfilm", n });
    };
  }
  private static count = 0;
}
