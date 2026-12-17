// パネルから本体への入り口。Tauri の機能は、ここからだけ呼ぶ（ADR 0016 判断1）。
// ふつうのブラウザで開いたときは browser.ts が代わりをするので、自動の確認や、あとでブラウザ版（backlog D2）に使える。
import { commands, events, type Board, type Busy, type Effect, type EngineState, type Folders, type MyBox, type PanelAct, type PanelStart, type Problem, type Screen, type Settings } from "../app/bindings";
import type { BoxesPage } from "../engine/stage";

export type { AppJudge, Board, Busy, EngineState, Folder, Folders, KeyLabel, KeySet, MyBox, PanelAct, PanelStart, Problem, Screen, Settings, ToggleKey } from "../app/bindings";
/** 使う人が作ったエフェクト。しまう形 */
export type Mine = Effect;
export type Heard = {
  state: (s: EngineState) => void;
  key: (code: string, down: boolean) => void;
  problem: (p: Problem) => void;
  full: (full: boolean) => void;
};
export interface Backend {
  boxes: BoxesPage;
  start(): Promise<PanelStart>;
  /** 保存できなければ、理由の付いた例外を投げる */
  setBoard(board: Board): Promise<Board>;
  firstBoard(): Promise<Board>;
  saveEffect(effect: Mine): Promise<void>;
  removeEffect(id: string): Promise<void>;
  saveBox(b: MyBox): Promise<void>;
  removeBox(id: string): Promise<void>;
  setFolders(folders: Folders): Promise<void>;
  setSettings(settings: Settings): Promise<Settings>;
  screens(): Promise<Screen[]>;
  setStopped(stopped: boolean): void;
  setBusy(busy: Busy): void;
  fixLastApp(): void;
  act(act: PanelAct): void;
  tryOut(effects: string[], down: boolean): void;
  /** 戻り値を呼ぶと、聞くのをやめる */
  listen(heard: Heard): () => void;
}

const orThrow = <T>(r: { status: "ok"; data: T } | { status: "error"; error: string }): T => {
  if (r.status === "error") throw new Error(r.error);
  return r.data;
};
const app: Backend = {
  boxes: { src: "http://fx.boxes.localhost/" },
  start: () => commands.startPanel(),
  setBoard: async (b) => orThrow(await commands.setBoard(b)),
  firstBoard: () => commands.firstBoard(),
  saveEffect: async (e) => void orThrow(await commands.saveEffect(e)),
  removeEffect: async (id) => void orThrow(await commands.removeEffect(id)),
  saveBox: async (b) => void orThrow(await commands.saveBox(b)),
  removeBox: async (id) => void orThrow(await commands.removeBox(id)),
  setFolders: async (f) => void orThrow(await commands.setFolders(f)),
  setSettings: async (s) => orThrow(await commands.setSettings(s)),
  screens: () => commands.screens(),
  setStopped: (s) => void commands.setStopped(s),
  setBusy: (b) => void commands.setBusy(b),
  fixLastApp: () => void commands.fixLastApp(),
  act: (a) => void commands.panelAct(a),
  tryOut: (effects, down) => void commands.tryOut(effects, down),
  listen(heard) {
    const stops = [
      events.engineState.listen(({ payload }) => heard.state(payload)),
      events.keyHit.listen(({ payload }) => heard.key(payload.code, payload.down)),
      events.problem.listen(({ payload }) => heard.problem(payload)),
      events.fullScreenChanged.listen(({ payload }) => heard.full(payload.full)),
    ];
    // 聞き始める前に変わっていることがあるので、聞き始めてから、いまの状態を取り直す
    void stops[0]!.then(() => commands.engineState()).then(heard.state);
    return () => stops.forEach((s) => void s.then((stop) => stop()));
  },
};
export async function openBackend(): Promise<Backend> {
  return "__TAURI_INTERNALS__" in window ? app : (await import("./browser")).openBrowser();
}
