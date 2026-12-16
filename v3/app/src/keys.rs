// 楽器にできるキーの一覧。日本語の変換や配列の違いに左右されないよう、キーの場所（スキャンコード）で見分ける。
// 名前は、Web の KeyboardEvent.code と同じもの（backlog R2）。
use serde::Serialize;
use specta::Type;
use windows::Win32::UI::Input::KeyboardAndMouse::*;

/// 場所の番号。上の1ビットは「拡張キー」の印（矢印とテンキーは、これだけが違う）
pub type Spot = u8;
const EXT: Spot = 0x80;

#[rustfmt::skip]
pub const KEYS: [(&str, Spot); 70] = [
    ("Digit1", 0x02), ("Digit2", 0x03), ("Digit3", 0x04), ("Digit4", 0x05), ("Digit5", 0x06), ("Digit6", 0x07), ("Digit7", 0x08), ("Digit8", 0x09), ("Digit9", 0x0A), ("Digit0", 0x0B),
    ("Minus", 0x0C), ("Equal", 0x0D), ("IntlYen", 0x7D),
    ("KeyQ", 0x10), ("KeyW", 0x11), ("KeyE", 0x12), ("KeyR", 0x13), ("KeyT", 0x14), ("KeyY", 0x15), ("KeyU", 0x16), ("KeyI", 0x17), ("KeyO", 0x18), ("KeyP", 0x19),
    ("BracketLeft", 0x1A), ("BracketRight", 0x1B),
    ("KeyA", 0x1E), ("KeyS", 0x1F), ("KeyD", 0x20), ("KeyF", 0x21), ("KeyG", 0x22), ("KeyH", 0x23), ("KeyJ", 0x24), ("KeyK", 0x25), ("KeyL", 0x26),
    ("Semicolon", 0x27), ("Quote", 0x28), ("Backslash", 0x2B),
    ("KeyZ", 0x2C), ("KeyX", 0x2D), ("KeyC", 0x2E), ("KeyV", 0x2F), ("KeyB", 0x30), ("KeyN", 0x31), ("KeyM", 0x32),
    ("Comma", 0x33), ("Period", 0x34), ("Slash", 0x35), ("IntlRo", 0x73), ("Space", 0x39),
    ("ArrowUp", EXT | 0x48), ("ArrowLeft", EXT | 0x4B), ("ArrowDown", EXT | 0x50), ("ArrowRight", EXT | 0x4D),
    ("NumpadDivide", EXT | 0x35), ("NumpadMultiply", 0x37), ("NumpadSubtract", 0x4A), ("NumpadAdd", 0x4E), ("NumpadDecimal", 0x53),
    ("Numpad7", 0x47), ("Numpad8", 0x48), ("Numpad9", 0x49), ("Numpad4", 0x4B), ("Numpad5", 0x4C), ("Numpad6", 0x4D),
    ("Numpad1", 0x4F), ("Numpad2", 0x50), ("Numpad3", 0x51), ("Numpad0", 0x52),
    // 日本語のキーボードには無い（英語などの配列で、左上と左下にある）
    ("Backquote", 0x29), ("IntlBackslash", 0x56),
];

pub fn spot_of(code: &str) -> Option<Spot> {
    KEYS.iter().find(|(c, _)| *c == code).map(|(_, s)| *s)
}
pub fn code_of(spot: Spot) -> Option<&'static str> {
    KEYS.iter().find(|(_, s)| *s == spot).map(|(c, _)| *c)
}
/// フックが受け取ったキーの場所。ほかのアプリが送った打鍵には、場所が入っていないことがある
pub fn spot_from(vk: u32, scan: u32, extended: bool) -> Spot {
    if scan == 0 {
        let arrow = (VK_LEFT.0 as u32..=VK_DOWN.0 as u32).contains(&vk);
        return unsafe { MapVirtualKeyW(vk, MAPVK_VK_TO_VSC) } as Spot & 0x7F | if arrow { EXT } else { 0 };
    }
    scan as Spot & 0x7F | if extended { EXT } else { 0 }
}

#[derive(Serialize, Type, Clone, Debug)]
pub struct KeyLabel {
    pub code: String,
    pub label: String,
}
/// この PC のキーボードにあるキーと、キーに書いてある文字
pub fn labels() -> Vec<KeyLabel> {
    let japanese = unsafe { GetKeyboardType(0) } == 7;
    KEYS.iter()
        .filter(|(code, _)| match *code {
            "IntlYen" | "IntlRo" => japanese,
            "Backquote" | "IntlBackslash" => !japanese, // 日本語のキーボードの左上は「半角/全角」なので、使わない
            _ => true,
        })
        .map(|(code, spot)| KeyLabel { code: code.to_string(), label: label(code, *spot) })
        .collect()
}
fn label(code: &str, spot: Spot) -> String {
    let fixed = match code {
        "Space" => "スペース",
        "ArrowUp" => "↑",
        "ArrowLeft" => "←",
        "ArrowDown" => "↓",
        "ArrowRight" => "→",
        "NumpadDivide" => "/",
        "NumpadMultiply" => "*",
        "NumpadSubtract" => "-",
        "NumpadAdd" => "+",
        "NumpadDecimal" => ".",
        "IntlYen" => "¥",
        "IntlRo" => "\\",
        _ => "",
    };
    if !fixed.is_empty() {
        return fixed.into();
    }
    if let Some(n) = code.strip_prefix("Numpad").or(code.strip_prefix("Digit")) {
        return n.into();
    }
    let c = unsafe { MapVirtualKeyW(MapVirtualKeyW(spot as u32, MAPVK_VSC_TO_VK), MAPVK_VK_TO_CHAR) } & 0x7FFF_FFFF;
    char::from_u32(c).filter(|c| !c.is_control()).map_or_else(|| code.trim_start_matches("Key").into(), |c| c.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn spots_and_names_are_one_to_one() {
        for (code, spot) in KEYS {
            assert_eq!(spot_of(code), Some(spot));
            assert_eq!(code_of(spot), Some(code), "{code} と同じ場所のキーがある");
        }
    }
    #[test]
    fn arrows_and_numpad_differ_only_by_the_extended_mark() {
        assert_eq!(code_of(spot_from(0, 0x48, true)), Some("ArrowUp"));
        assert_eq!(code_of(spot_from(0, 0x48, false)), Some("Numpad8"));
        assert_eq!(code_of(spot_from(VK_LEFT.0 as u32, 0, false)), Some("ArrowLeft"));
    }
}
