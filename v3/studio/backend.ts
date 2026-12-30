// パネルから本体への入り口。Tauri の機能は、ここからだけ呼ぶ（ADR 0016 判断1）。
// ふつうのブラウザで開いたときは browser.ts が代わりをするので、自動の確認や、あとでブラウザ版（backlog D2）に使える。
import { commands, events, type Board, type Busy, type Effect, type EngineState, type Exported, type Folders, type FramePart, type Link, type Mic, type MyBox, type OpenHow, type PanelAct, type PanelStart, type Problem, type Screen, type Settings, type Taken } from "../app/bindings";
import type { PageHost } from "../engine/pages";
import type { Level } from "../engine/sound";
import type { BoxesPage } from "../engine/stage";

export type { Board, Busy, EngineState, Exported, Folder, Folders, FramePart, KeyLabel, KeySet, Link, Mic, MyBox, OpenHow, PanelAct, PanelStart, Problem, Screen, Settings, Taken, ToggleKey, ToolboxView } from "../app/bindings";
/** 使う人が作ったエフェクト。しまう形 */
export type Mine = Effect;
export type Heard = {
  state: (s: EngineState) => void;
  key: (code: string, down: boolean) => void;
  problem: (p: Problem) => void;
  full: (full: boolean) => void;
  /** 本物の画面に、いま出ているもの */
  onScreen: (effects: string[]) => void;
  /** 鳴っている音が変わった。mic でなければ、PC で鳴っている音 */
  sound: (mic: boolean, levels: Level) => void;
  /** 許されているのに、音を聞けない */
  soundTrouble: (mic: boolean, text: string) => void;
};
export interface Backend {
  boxes: BoxesPage;
  /** HTML のエフェクトの、ページを出す所 */
  pages: PageHost;
  /** 道具（three.js など）を取り込む。html があれば、そこに書いてあるもの。無ければ、いま読もうとして足りなかったもの */
  takeTools(html: string | null): Promise<Taken>;
  /** 足りない道具を、覚え始める・やめる */
  watchTools(on: boolean): Promise<void>;
  start(): Promise<PanelStart>;
  /** 保存できなければ、理由の付いた例外を投げる */
  setBoard(board: Board): Promise<Board>;
  firstBoard(): Promise<Board>;
  saveEffect(effect: Mine): Promise<void>;
  removeEffect(id: string): Promise<void>;
  saveBox(b: MyBox): Promise<void>;
  removeBox(id: string): Promise<void>;
  setFolders(folders: Folders): Promise<void>;
  /** HTML を「ダウンロード」に置く。again なら、前に置いたものと入れ替える */
  exportHtml(name: string, html: string, again: boolean): Promise<Exported>;
  /** Unity の .shader を「ダウンロード」に置く（ADR 0033） */
  exportShader(name: string, text: string): Promise<Exported>;
  /** Unity に入れる .unitypackage を「ダウンロード」に置く（ADR 0053） */
  exportUnity(name: string, data: Blob): Promise<Exported>;
  /** 連番画像を置くフォルダを、「ダウンロード」に作る（ADR 0032） */
  startFrames(name: string): Promise<Exported>;
  /** そのフォルダに、1つ置く */
  putFrames(part: FramePart, data: Blob): Promise<void>;
  /** 置き終えた。keep でなければ（途中でやめた）、置いたものを消す */
  endFrames(keep: boolean): Promise<void>;
  /** 前に置いたものを、ブラウザで開くか、入っているフォルダで見せる。フォルダを browser で開くと、フォルダの中が見える */
  openExported(how: OpenHow): Promise<void>;
  /** 説明書・感想を書く所を、いつものブラウザで開く */
  openLink(link: Link): Promise<void>;
  setSettings(settings: Settings): Promise<Settings>;
  screens(): Promise<Screen[]>;
  /** MONITOR で見せているものが、音を使うか。使っている間は、1秒ごとに言う（ADR 0055） */
  hearSound(pc: boolean, mic: boolean): void;
  /** つながっているマイクの名前 */
  microphones(): Promise<Mic[]>;
  setStopped(stopped: boolean): void;
  setBusy(busy: Busy): void;
  act(act: PanelAct): void;
  /** 本物の画面に出す・離す。code は、叩いたキーの名前（ボタンなら panel） */
  tryOut(effects: string[], down: boolean, code: string): void;
  /** 出してみたものを、すぐに消す */
  takeDown(effects: string[]): void;
  /** 戻り値を呼ぶと、聞くのをやめる */
  listen(heard: Heard): () => void;
}

const orThrow = <T>(r: { status: "ok"; data: T } | { status: "error"; error: string }): T => {
  if (r.status === "error") throw new Error(r.error);
  return r.data;
};
/** 本体へは文字でしか渡せないので、base64 にする */
const base64 = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^[^,]*,/, ""));
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});
const app: Backend = {
  boxes: { src: "http://fx.boxes.localhost/" },
  pages: {
    open: async (e, why) => { await commands.showPage(e.id, e.html!); return { src: `http://fx.${why === "show" ? "p" : "s"}-${e.id}.localhost/` }; },
    end: (e, why) => void commands.endPage(`${why === "show" ? "p" : "s"}-${e.id}`),
    width: screen.width,
  },
  takeTools: async (html) => orThrow(await commands.takeTools(html)),
  watchTools: async (on) => void (await commands.watchTools(on)),
  start: () => commands.startPanel(),
  setBoard: async (b) => orThrow(await commands.setBoard(b)),
  firstBoard: () => commands.firstBoard(),
  saveEffect: async (e) => void orThrow(await commands.saveEffect(e)),
  removeEffect: async (id) => void orThrow(await commands.removeEffect(id)),
  saveBox: async (b) => void orThrow(await commands.saveBox(b)),
  removeBox: async (id) => void orThrow(await commands.removeBox(id)),
  setFolders: async (f) => void orThrow(await commands.setFolders(f)),
  exportHtml: async (name, html, again) => orThrow(await commands.exportHtml(name, html, again)),
  exportShader: async (name, text) => orThrow(await commands.exportShader(name, text)),
  exportUnity: async (name, data) => orThrow(await commands.exportUnity(name, await base64(data))),
  startFrames: async (name) => orThrow(await commands.startFrames(name)),
  putFrames: async (part, data) => void orThrow(await commands.putFrames(part, await base64(data))),
  endFrames: (keep) => commands.endFrames(keep),
  openLink: async (link) => void orThrow(await commands.openLink(link)),
  openExported: async (how) => void orThrow(await commands.openExported(how)),
  setSettings: async (s) => orThrow(await commands.setSettings(s)),
  screens: () => commands.screens(),
  hearSound: (pc, mic) => void commands.hearSound(pc, mic),
  microphones: async () => orThrow(await commands.microphones()),
  setStopped: (s) => void commands.setStopped(s),
  setBusy: (b) => void commands.setBusy(b),
  act: (a) => void commands.panelAct(a),
  tryOut: (effects, down, code) => void commands.tryOut(effects, down, code),
  takeDown: (effects) => void commands.takeDown(effects),
  listen(heard) {
    const stops = [
      events.engineState.listen(({ payload }) => heard.state(payload)),
      events.keyHit.listen(({ payload }) => heard.key(payload.code, payload.down)),
      events.problem.listen(({ payload }) => heard.problem(payload)),
      events.fullScreenChanged.listen(({ payload }) => heard.full(payload.full)),
      events.onScreen.listen(({ payload }) => heard.onScreen(payload.effects)),
      events.soundHeard.listen(({ payload }) => heard.sound(payload.mic, payload.levels)),
      events.soundTrouble.listen(({ payload }) => heard.soundTrouble(payload.mic, payload.text)),
    ];
    // 聞き始める前に変わっていることがあるので、聞き始めてから、いまの状態を取り直す
    void stops[0]!.then(() => commands.engineState()).then(heard.state);
    return () => stops.forEach((s) => void s.then((stop) => stop()));
  },
};
export async function openBackend(): Promise<Backend> {
  return "__TAURI_INTERNALS__" in window ? app : (await import("./browser")).openBrowser();
}
