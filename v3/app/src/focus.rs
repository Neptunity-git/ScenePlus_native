// 手前のアプリで、文字の入力欄にカーソルがあるかを見分ける（backlog R5）。
// UI Automation（画面の読み上げソフトなどが使う、画面の部品を調べる仕組み）で、フォーカスのある部品を短い間隔で調べる。
// 見るのは、部品の種類だけ。部品の中の文字や、押したキーは読まないし、記録しない。
use crate::engine::{self, Front, Verdict};
use std::cell::RefCell;
use std::time::Duration;
use tauri::AppHandle;
use windows::core::Interface;
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::*;

const POLL: Duration = Duration::from_millis(50);

fn class_of(h: HWND) -> String {
    let mut b = [0u16; 128];
    let n = unsafe { GetClassNameW(h, &mut b) };
    String::from_utf16_lossy(&b[..n as usize])
}
struct Watcher {
    uia: IUIAutomation,
    cache: IUIAutomationCacheRequest,
    /// 前に調べた部品。中身は使わず、次に調べ終わるまで持っておくだけ。
    /// 手放すと、Windows は相手のアプリとの連絡口を毎回作って捨てる。捨てる途中で相手から知らせが届くと、
    /// Windows の部品（uiautomationcore.dll）がメモリを壊し、アプリごと落ちる
    last: RefCell<Option<IUIAutomationElement>>,
}
impl Watcher {
    fn new() -> windows::core::Result<Self> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
            let uia: IUIAutomation = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
            // 固まっているアプリを、長く待たない
            if let Ok(u2) = uia.cast::<IUIAutomation2>() {
                let _ = u2.SetConnectionTimeout(500);
                let _ = u2.SetTransactionTimeout(500);
            }
            // 要る性質をまとめて1回で取る（1つずつ聞くと、そのたびに相手のアプリとの往復になる）
            let cache = uia.CreateCacheRequest()?;
            for p in [
                UIA_ControlTypePropertyId,
                UIA_ClassNamePropertyId,
                UIA_FrameworkIdPropertyId,
                UIA_IsValuePatternAvailablePropertyId,
                UIA_ValueIsReadOnlyPropertyId,
                UIA_IsTextPatternAvailablePropertyId,
                UIA_IsTextEditPatternAvailablePropertyId,
            ] {
                cache.AddProperty(p)?;
            }
            Ok(Self { uia, cache, last: RefCell::new(None) })
        }
    }
    fn judge(&self, front: HWND) -> Verdict {
        use Verdict::*;
        unsafe {
            // 昔ながらの作りのアプリが使う、Windows の文字カーソル（キャレット）があるか
            let thread = GetWindowThreadProcessId(front, None);
            let mut gui = GUITHREADINFO { cbSize: size_of::<GUITHREADINFO>() as u32, ..Default::default() };
            let caret = thread != 0 && GetGUIThreadInfo(thread, &mut gui).is_ok() && !gui.hwndCaret.is_invalid();
            if caret {
                return Typing;
            }
            let Ok(el) = self.uia.GetFocusedElementBuildCache(&self.cache) else { return Unknown };
            let _before = self.last.replace(Some(el.clone()));
            let flag = |p| el.GetCachedPropertyValue(p).ok().and_then(|v| bool::try_from(&v).ok()).unwrap_or(false);
            let kind = el.CachedControlType().unwrap_or_default();
            let class = el.CachedClassName().map(|s| s.to_string()).unwrap_or_default();
            let framework = el.CachedFrameworkId().map(|s| s.to_string()).unwrap_or_default();
            let has_value = flag(UIA_IsValuePatternAvailablePropertyId);
            let read_only = has_value && flag(UIA_ValueIsReadOnlyPropertyId);
            let has_text = flag(UIA_IsTextPatternAvailablePropertyId);
            let has_edit = flag(UIA_IsTextEditPatternAvailablePropertyId);
            if class == "TermControl" || class == "ConsoleWindowClass" {
                return Typing; // ターミナル
            }
            if !read_only && (kind == UIA_EditControlTypeId || has_edit || (has_text && kind == UIA_DocumentControlTypeId)) {
                return Typing; // 入力欄・書き込める文書
            }
            if kind == UIA_ComboBoxControlTypeId && has_value && !read_only && has_text {
                return Typing; // 文字を打てる選択欄
            }
            // Chrome 系のアプリは、初めて調べられてから中身を教える準備をする。それまでは外枠しか見えない
            if framework == "Chrome" && kind == UIA_PaneControlTypeId {
                Unknown
            } else {
                NotTyping
            }
        }
    }
}

/// 通り過ぎるだけの窓（タスクバー・窓の切り替えなど）。パネルを隠したときに戻る先には、数えない
fn passing(class: &str) -> bool {
    [
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "XamlExplorerHostIslandWindow",
        "MultitaskingViewFrame",
        "ForegroundStaging",
        "TaskListThumbnailWnd",
        "Windows.UI.Core.CoreWindow",
        "#32768",
    ]
    .contains(&class)
}

pub fn start(app: AppHandle, panel: isize) {
    std::thread::spawn(move || {
        let watcher = Watcher::new().map_err(|e| eprintln!("入力欄を見分けられません: {e}")).ok();
        let (mut before, mut pass) = (0isize, true);
        loop {
            std::thread::sleep(POLL);
            let front = unsafe { GetForegroundWindow() };
            let window = front.0 as isize;
            if window == panel {
                if before != window {
                    engine::update(&app, |e| e.front = Front::Panel);
                }
                before = window;
                continue;
            }
            if before != window {
                before = window;
                pass = front.is_invalid() || passing(&class_of(front));
                // アプリが切り替わったら、見分けが済むまでは、文字が打てるほうにしておく
                engine::update(&app, |e| e.front = Front::App(Verdict::Unknown));
            }
            if engine::look(|e| e.stopped) {
                continue; // 止めている間は、ほかのアプリを調べない
            }
            let verdict = watcher.as_ref().map_or(Verdict::Unknown, |w| w.judge(front));
            if unsafe { GetForegroundWindow() } != front {
                continue; // 調べている間に切り替わった
            }
            engine::update(&app, |e| {
                e.front = Front::App(verdict);
                if !pass {
                    e.last = Some(window);
                }
            });
        }
    });
}
