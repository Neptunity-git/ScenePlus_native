// キーが、キーボードのどこにあるか（ADR 0051）。叩いたキーの場所を、画面の場所や色に使えるように、0〜1 の数にする。
// 文字のキー・矢印・テンキーは、それぞれが端から端までを使う。テンキーの無いキーボードでも、画面の右に届くように。
import type { At } from "./messages";

/** 文字のキーの段。上から順。from は、左はしのキーの真ん中が、数字の 1 から何個ぶん右か（本物のキーボードのずれ） */
const MAIN: [from: number, keys: string][] = [
  [-1, "Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal IntlYen"],
  [0.5, "KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight"],
  [0.75, "KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backslash"],
  [0.25, "IntlBackslash KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash IntlRo"],
  [6, "Space"],
];
/** 数字の 1 から ¥ まで */
const WIDE = 12;
const ARROWS: Record<string, At> = { ArrowLeft: [0, 0.5], ArrowRight: [1, 0.5], ArrowUp: [0.5, 0], ArrowDown: [0.5, 1] };
const NUMPAD = ["_ NumpadDivide NumpadMultiply NumpadSubtract", "Numpad7 Numpad8 Numpad9 NumpadAdd", "Numpad4 Numpad5 Numpad6", "Numpad1 Numpad2 Numpad3", "Numpad0 _ NumpadDecimal"];

const round = (n: number) => Math.round(Math.min(Math.max(n, 0), 1) * 1000) / 1000;
/** キーの名前 → 場所。マウスと同じで、左上が 0,0、右下が 1,1 */
export const PLACES: Readonly<Record<string, At>> = {
  ...Object.fromEntries(MAIN.flatMap(([from, keys], y) => keys.split(" ").map((k, i) => [k, [round((from + i) / WIDE), y / 4]]))),
  ...ARROWS,
  ...Object.fromEntries(NUMPAD.flatMap((keys, y) => keys.split(" ").flatMap((k, i) => (k === "_" ? [] : [[k, [round(i / 3), y / 4]]])))),
};
export const MIDDLE: At = [0.5, 0.5];
/** 叩いたものの場所。MONITOR をクリックしたとき（mouse）は、クリックした所。キーでないもの（自分で叩いて見せるとき）は、真ん中 */
export const placeOf = (key: string, mouse: At): At => PLACES[key] ?? (key === "mouse" ? mouse : MIDDLE);
