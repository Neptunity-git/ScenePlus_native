// 手前のアプリで、文字の入力欄にカーソルがあるかを見分ける（backlog R5）。
// UI Automation（画面の読み上げソフトなどが使う、画面の部品を調べる仕組み）で、フォーカスのある部品を短い間隔で調べる。
// 見るのは、アプリの名前と部品の種類だけ。部品の中の文字や、押したキーは読まないし、記録しない。
use crate::engine::{self, Front, LastApp, Verdict};
use std::collections::HashMap;
use std::time::Duration;
use tauri::AppHandle;
use windows::core::{w, Interface, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::*;

const POLL: Duration = Duration::from_millis(50);

fn class_of(h: HWND) -> String {
    let mut b = [0u16; 128];
    let n = unsafe { GetClassNameW(h, &mut b) };
    String::from_utf16_lossy(&b[..n as usize])
}
/// 窓の持ち主の exe の場所
fn exe_of(h: HWND) -> Option<String> {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(h, Some(&mut pid));
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let (mut b, mut n) = ([0u16; 1024], 1024);
        let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(b.as_mut_ptr()), &mut n);
        let _ = CloseHandle(p);
        r.ok().map(|_| String::from_utf16_lossy(&b[..n as usize]))
    }
}
/// 人に見せるアプリの名前（「Google Chrome」など）。分からなければ exe の名前
fn name_of(exe: &str) -> String {
    let described = || unsafe {
        let path = HSTRING::from(exe);
        let mut data = vec![0u8; GetFileVersionInfoSizeW(&path, None) as usize];
        GetFileVersionInfoW(&path, None, data.len() as u32, data.as_mut_ptr() as _).ok()?;
        let find = |what: PCWSTR| {
            let (mut p, mut n) = (std::ptr::null_mut(), 0);
            (VerQueryValueW(data.as_ptr() as _, what, &mut p, &mut n).as_bool() && n > 0).then_some((p, n as usize))
        };
        let (lang, _) = find(w!("\\VarFileInfo\\Translation"))?;
        let [lang, page] = *(lang as *const [u16; 2]);
        let what = HSTRING::from(format!("\\StringFileInfo\\{lang:04x}{page:04x}\\FileDescription"));
        let (text, n) = find(PCWSTR(what.as_ptr()))?;
        let text = String::from_utf16_lossy(std::slice::from_raw_parts(text as *const u16, n));
        Some(text.trim_matches(['\0', ' ']).to_string()).filter(|t| !t.is_empty())
    };
    described().unwrap_or_else(|| exe.rsplit('\\').next().unwrap_or(exe).trim_end_matches(".exe").to_string())
}

struct Watcher {
    uia: IUIAutomation,
    cache: IUIAutomationCacheRequest,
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
            Ok(Self { uia, cache })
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

/// 通り過ぎるだけの窓（タスクバー・窓の切り替えなど）。「前に使っていたアプリ」には数えない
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
        let (mut before, mut exe, mut pass) = (0isize, String::new(), true);
        let mut names: HashMap<String, String> = HashMap::new();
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
                exe = exe_of(front).unwrap_or_default();
                if !pass && !names.contains_key(&exe) {
                    let name = if exe.is_empty() { "このアプリ".into() } else { name_of(&exe) };
                    names.insert(exe.clone(), name);
                }
                // アプリが切り替わったら、見分けが済むまでは、文字が打てるほうにしておく
                engine::update(&app, |e| e.front = Front::App { exe: exe.clone(), verdict: Verdict::Unknown });
            }
            if engine::look(|e| e.stopped) {
                continue; // 止めている間は、ほかのアプリを調べない
            }
            let verdict = watcher.as_ref().map_or(Verdict::Unknown, |w| w.judge(front));
            if unsafe { GetForegroundWindow() } != front {
                continue; // 調べている間に切り替わった
            }
            engine::update(&app, |e| {
                e.front = Front::App { exe: exe.clone(), verdict };
                if !pass {
                    e.last = Some(LastApp { exe: exe.clone(), name: names[&exe].clone(), window, verdict });
                }
            });
        }
    });
}
