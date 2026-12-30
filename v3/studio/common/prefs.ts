// 設定と、設定に合わせて動くものを、離れた部品（道具箱・箱の欄など）から読んだり変えたりするための入り口。
import { createContext, useContext, type RefObject } from "react";
import type { Sound } from "../../engine/sound";
import type { Mic, Settings, ToolboxView } from "../backend";

export type PrefsValue = {
  settings: Settings;
  save: (s: Settings) => void;
  /** いま届いている音。聞いていなければ null */
  sound: RefObject<Sound | null>;
  /** つながっているマイクを調べる */
  mics: () => Promise<Mic[]>;
  /** カメラ。開いていれば stream がある。trouble は、許されているのに開けない理由 */
  camera: { stream: MediaStream | null; trouble: string | null };
  /** 許されているのに聞けない理由 */
  trouble: { mic: boolean; text: string } | null;
};
export const Prefs = createContext<PrefsValue>({ settings: { version: 1, screen: null, toggleKey: "ctrl", fullScreen: false }, save: () => {}, sound: { current: null }, mics: async () => [], camera: { stream: null, trouble: null }, trouble: null });
/** 初心者ビューか、プロフェッショナルビューか */
export const useView = (): ToolboxView => useContext(Prefs).settings.toolbox ?? "beginner";
