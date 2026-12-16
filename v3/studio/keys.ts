// キーボードの並び。名前は KeyboardEvent.code と同じ。実際に出すのは、本体が「この PC にある」と答えたキーだけ。
const row = (s: string) => s.split(" ");
export const MAIN = [
  row("Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal IntlYen"),
  row("KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight"),
  row("KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backslash"),
  row("IntlBackslash KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash IntlRo"),
  row("Space ArrowLeft ArrowDown ArrowUp ArrowRight"),
];
export const NUMPAD = [
  row("NumpadDivide NumpadMultiply NumpadSubtract"),
  row("Numpad7 Numpad8 Numpad9 NumpadAdd"),
  row("Numpad4 Numpad5 Numpad6"),
  row("Numpad1 Numpad2 Numpad3"),
  row("Numpad0 NumpadDecimal"),
];
export const ORDER = [...MAIN, ...NUMPAD].flat();
/** 文の中でキーを呼ぶときの名前 */
export const nameOf = (code: string, label: string) => (code.startsWith("Numpad") ? `テンキーの ${label}` : label);
