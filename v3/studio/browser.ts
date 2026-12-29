// 本体が無いとき（ふつうのブラウザで開いたとき）の代わり。割り当てと作ったものは、ページを閉じると消える。
import csp from "../engine/csp.txt?raw";
import clear from "../engine/page-clear.html?raw";
import pageCsp from "../engine/page-csp.txt?raw";
import { SAMPLES } from "../engine/samples";
import type { Backend, Board, EngineState, Heard, PanelStart, Settings } from "./backend";

const ALL = "Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus:- Equal:^ IntlYen:¥ KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft:@ BracketRight:[ KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon:; Quote:: Backslash:] KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma:, Period:. Slash:/ IntlRo:\\ Space:スペース ArrowUp:↑ ArrowLeft:← ArrowDown:↓ ArrowRight:→ NumpadDivide:/ NumpadMultiply:* NumpadSubtract:- NumpadAdd:+ NumpadDecimal:. Numpad7 Numpad8 Numpad9 Numpad4 Numpad5 Numpad6 Numpad1 Numpad2 Numpad3 Numpad0";
const labels = ALL.split(" ").map((s) => {
  const cut = s.indexOf(":");
  return cut < 0 ? { code: s, label: s.replace(/^(Digit|Key|Numpad)/, "") } : { code: s.slice(0, cut), label: s.slice(cut + 1) };
});
const firstBoard = (): Board => ({ version: 1, now: 0, sets: [{ name: "セット 1", keys: Object.fromEntries(["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyA", "KeyS", "KeyD", "KeyF"].map((k, i) => [k, [SAMPLES[i]!.id]])) }] });

const TOOLS = "https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://esm.sh https://fonts.googleapis.com https://fonts.gstatic.com";
export async function openBrowser(): Promise<Backend> {
  const [code, bridge] = await Promise.all(["./boxes.js", "./bridge.js"].map(async (f) => (await fetch(f)).text()));
  let heard: Heard | null = null, stopped = false, busy = "no", last = "";
  const tried: string[] = [];
  let settings: Settings = { version: 1, screen: null, toggleKey: "ctrl", fullScreen: false, toolbox: "beginner", hearPc: false, hearMic: false, mic: null };
  const state = (): EngineState => {
    const why = stopped ? "stopped" : busy === "typing" ? "typing" : busy === "picking" ? "picking" : busy === "making" ? "making" : "ready";
    return { on: why === "ready", why };
  };
  const tell = () => heard?.state(state());
  const start: PanelStart = { board: firstBoard(), settings, effects: [], boxes: [], folders: { version: 1, list: [] }, labels, state: state(), version: "3.0.0" };
  return {
    boxes: { srcdoc: `<!DOCTYPE html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="${csp}"><body><script>${code}</script>` },
    pages: {
      // 道具の置き場所は、ふつうのブラウザなら、そのまま読める
      open: async (e) => ({ srcdoc: `<!DOCTYPE html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="${pageCsp.trim().replaceAll("{{TOOLS}}", TOOLS)}"><script>${bridge}</script>${e.html!.clear ? clear.trim() : ""}${e.html!.text}` }),
      width: 1920,
    },
    takeTools: async () => ({ got: [], failed: [] }),
    watchTools: async () => {},
    start: async () => start,
    setBoard: async (b) => b,
    firstBoard: async () => firstBoard(),
    saveEffect: async () => {},
    removeEffect: async () => {},
    saveBox: async () => {},
    removeBox: async () => {},
    setFolders: async () => {},
    exportHtml: async (name, html) => {
      const file = `${name.replace(/[\\/:*?"<>|]/g, "_")}.html`, a = document.createElement("a");
      a.href = last = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      a.download = file;
      a.click();
      return { file, folder: "ダウンロード" };
    },
    exportShader: async (name, text) => {
      const file = `${name.replace(/[\\/:*?"<>|]/g, "_")}.shader`, a = document.createElement("a");
      a.href = last = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      a.download = file;
      a.click();
      return { file, folder: "ダウンロード" };
    },
    exportUnity: async (name, data) => {
      const file = `${name.replace(/[\\/:*?"<>|]/g, "_")}.unitypackage`, a = document.createElement("a");
      a.href = last = URL.createObjectURL(data);
      a.download = file;
      a.click();
      return { file, folder: "ダウンロード" };
    },
    // 置いたものは、自動の確認で数えられるように、ページに覚えておくだけ
    startFrames: async (name) => { (window as { frames_?: unknown[] }).frames_ = []; return { file: `${name}（連番画像）`, folder: "ダウンロード" }; },
    putFrames: async (part, data) => void (window as { frames_?: unknown[] }).frames_?.push({ ...part, data }),
    endFrames: async () => {},
    openLink: async () => {},
    openExported: async (how) => { if (how === "browser") open(last, "_blank", "noopener"); },
    setSettings: async (s) => (settings = s),
    screens: async () => [{ id: "1", width: screen.width, height: screen.height, primary: true }],
    // 本物の音は聞けない。自動の確認では、頼まれたことをページに覚えておき、sound_ で音を届ける
    hearSound: (pc, mic) => void Object.assign(window, { hears_: `${pc ? "pc" : ""}${mic ? "mic" : ""}` }),
    microphones: async () => [{ id: "a", name: "見本のマイク A", usual: true }, { id: "b", name: "見本のマイク B", usual: false }],
    setStopped: (s) => { stopped = s; tell(); },
    setBusy: (b) => { busy = b; tell(); },
    act: (a) => { if (a === "toggleFullScreen") heard?.full((settings = { ...settings, fullScreen: !settings.fullScreen }).fullScreen); },
    // 本物の画面は無い。自動の確認で数えられるように、頼まれたことを、ページに覚えておくだけ
    tryOut: (effects, down, code) => void tried.push(`${code} ${down ? "出す" : "離す"} ${effects.join()}`),
    takeDown: (effects) => void tried.push(`消す ${effects.join()}`),
    listen: (h) => { heard = h; Object.assign(window, { tried_: tried, onScreen_: h.onScreen, sound_: h.sound, trouble_: h.soundTrouble }); return () => { heard = null; }; },
  };
}
