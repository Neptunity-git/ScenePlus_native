// 設定を、離れた部品（道具箱・箱の欄など）から読んだり変えたりするための入り口。
import { createContext, useContext } from "react";
import type { Settings, ToolboxView } from "../backend";

export const Prefs = createContext<{ settings: Settings; save: (s: Settings) => void }>({ settings: { version: 1, screen: null, toggleKey: "ctrl", fullScreen: false }, save: () => {} });
/** 道具箱の、箱の分け方 */
export const useView = (): ToolboxView => useContext(Prefs).settings.toolbox ?? "beginner";
