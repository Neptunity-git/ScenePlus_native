// エフェクトを並べて動かす側。箱専用の小窓を1枚持ち、出す・止める・片付けるを頼む（ADR 0012 判断2）。
// 透明な画面と、パネルの中の見本（MONITOR・一覧の絵）の両方で使う。Tauri の機能は使わない。
import { onlyValuesDiffer, type Effect } from "./effect";
import type { FilmPart } from "./film";
import type { At, FromBoxes, FromLab, Stat, ToBoxes } from "./messages";
import type { Mended } from "./shader";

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

  constructor(parent: HTMLElement, page: BoxesPage, private to: Listeners = {}) {
    const f = this.frame;
    f.sandbox.value = "allow-scripts"; // allow-same-origin は、決して付けない（ADR 0012 判断4）
    Object.assign(f, page);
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
    parent.append(f);
  }
  destroy() {
    removeEventListener("message", this.hear);
    this.frame.remove();
  }
  private send(m: ToBoxes) {
    void this.ready.then(() => this.frame.contentWindow?.postMessage(m, "*"));
  }
  private use(id: string) {
    const effect = this.effects.get(id);
    if (!effect) return false;
    if (!this.loaded.delete(id)) this.send({ t: "load", effect });
    this.loaded.add(id);
    for (const old of this.loaded) {
      if (this.loaded.size <= MAX_READY) break;
      if (!this.on.has(old)) this.unload(old);
    }
    return true;
  }
  private unload(id: string) {
    if (this.loaded.delete(id)) this.send({ t: "unload", id });
  }

  /** 使うエフェクトを決めて、用意しておく。中身が変わったものは作り直す。値だけなら、動かしたまま変える */
  prepare(list: Effect[]) {
    const next = new Map(list.map((e) => [e.id, e]));
    for (const [id, old] of this.effects) {
      const now = next.get(id);
      if (now === old) continue;
      if (!now || !onlyValuesDiffer(old, now)) this.unload(id);
      else if (this.loaded.has(id)) this.send({ t: "tune", effect: now });
    }
    this.effects = next;
    for (const e of list.slice(0, MAX_READY)) this.use(e.id);
  }
  /** key は、押したキー（同じエフェクトを2つのキーに割り当てても、両方を離すまで押している扱いにする） */
  press(id: string, key: string, mouse: At, at = performance.timeOrigin + performance.now()) {
    if (!this.use(id)) return;
    const keys = this.on.get(id) ?? new Set();
    this.on.delete(id);
    this.on.set(id, keys.add(key));
    const over = [...this.on.keys()].slice(0, Math.max(this.on.size - MAX_ON, 0));
    for (const old of over) this.send({ t: "hurry", id: old });
    this.send({ t: "press", id, mouse, at });
    this.to.onCount?.(this.on.size);
  }
  release(id: string, key: string) {
    const keys = this.on.get(id);
    if (keys?.delete(key) && !keys.size) this.send({ t: "release", id });
  }
  isOn(id: string) {
    return this.on.has(id);
  }
  mouse(mouse: At) {
    if (this.on.size) this.send({ t: "mouse", mouse });
  }
  /** 出ているものを、全部すぐに消す */
  clear() {
    for (const id of this.on.keys()) this.send({ t: "stop", id });
  }
  /** 箱ごとの小さな絵の係を動かす。作る画面でだけ使う */
  lab(m: Extract<ToBoxes, { t: "lab" }>["m"]) {
    this.send({ t: "lab", m });
  }
  /** 一覧に出す小さな絵（PNG）。作れなければ null */
  shot(effect: Effect, width: number, height: number): Promise<ArrayBuffer | null> {
    const n = ++Stage.count;
    this.send({ t: "shot", n, effect, size: { at: effect.shot ?? 0.5, width, height } });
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
