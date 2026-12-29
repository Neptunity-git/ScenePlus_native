// コントロールパネルの窓：出し入れと、いまの状態をタスクバーに出すこと（ADR 0018 判断2・3）。
use crate::engine::{self, Why};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{image::Image, AppHandle, Manager, WebviewWindow};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, IsWindow, SetForegroundWindow};

#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub enum PanelAct {
    Hide,
    ToggleFullScreen,
    Close,
}

pub fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("panel")
}
/// いま手前にある窓か。Tauri の is_focused は使わない：起動してから、ほかの窓が一度手前に出るまでは、
/// パネルが手前にあっても「違う」と答えるので、Ctrl の2回押しで隠せなかった
fn in_front(w: &WebviewWindow) -> bool {
    w.hwnd().is_ok_and(|h| unsafe { GetForegroundWindow() }.0 as isize == h.0 as isize)
}
/// 手前にあれば隠し、そうでなければ手前に出す
pub fn toggle(app: &AppHandle) {
    let Some(w) = window(app) else { return };
    if w.is_minimized().unwrap_or(false) || !in_front(&w) {
        show(app)
    } else {
        hide(app)
    }
}
pub fn show(app: &AppHandle) {
    let Some(w) = window(app) else { return };
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
}
/// 隠して、前に使っていたアプリに戻る。タスクバーには残る
pub fn hide(app: &AppHandle) {
    let Some(w) = window(app) else { return };
    let last = engine::look(|e| e.last);
    let _ = w.minimize();
    if let Some(h) = last.map(|h| HWND(h as _)) {
        unsafe {
            if IsWindow(Some(h)).as_bool() {
                let _ = SetForegroundWindow(h);
            }
        }
    }
}

/// いまキーがどこへ行くかを、窓の題名とタスクバーの印で、いつも見えるようにする
pub fn show_state(app: &AppHandle, why: Why) {
    let Some(w) = window(app) else { return };
    let (text, color) = match why {
        Why::Ready | Why::Making => ("キーでエフェクトが出ます", [0x14, 0xfa, 0xc8]),
        Why::Stopped => ("止めています", [0xff, 0x4d, 0x4d]),
        Why::Picking => ("割り当てるキーを待っています", [0xff, 0xff, 0x00]),
        Why::Typing | Why::Unknown => ("キーは文字になります", [0x9a, 0xa8, 0xb0]),
    };
    let _ = w.set_title(&format!("ScenePlus+ ― {text}"));
    let _ = w.set_overlay_icon(Some(dot(color)));
}
/// 色の付いた丸（16×16）。明るいタスクバーの上でも見えるように、黒いふちを付ける
fn dot([r, g, b]: [u8; 3]) -> Image<'static> {
    let mut data = Vec::with_capacity(16 * 16 * 4);
    for i in 0..256 {
        let (x, y) = ((i % 16) as f32 - 7.5, (i / 16) as f32 - 7.5);
        let far = (x * x + y * y).sqrt();
        let alpha = ((7.6 - far).clamp(0.0, 1.0) * 255.0) as u8;
        data.extend(if far > 5.2 { [0, 0, 0, alpha] } else { [r, g, b, alpha] });
    }
    Image::new_owned(data, 16, 16)
}
