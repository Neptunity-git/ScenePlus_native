// 開いているウィンドウの場所を調べる（ADR 0052）。使うエフェクトが出ている間だけ、動いたときに知らせる。
// 読むのは、場所と大きさ・重なりの順・ウィンドウの種類（見えているか、タスクバーか、など）だけ。題名や中身は読まないし、記録しない。
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
use std::time::Duration;
use windows::core::BOOL;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::WindowsAndMessaging::*;

/// 左・上・右・下。透明な画面の左上が 0,0、右下が 1,1
pub type Part = [f64; 4];

static WANT: AtomicBool = AtomicBool::new(false);
static ASKED_AT: AtomicU32 = AtomicU32::new(0);
/// 透明な画面は、使う間、1秒ごとに言い直してくる。これだけ途切れたら（ミリ秒）、調べるのをやめる
const SILENT: u32 = 3000;
/// これより小さいウィンドウ（点）は、数えない。小さなお知らせや、見えない印など
const SMALL: i32 = 60;

/// 出ているエフェクトが、ウィンドウの場所を使うか
pub fn want(on: bool) {
    ASKED_AT.store(unsafe { GetTickCount() }, Relaxed);
    WANT.store(on, Relaxed);
}
pub fn wanted() -> bool {
    WANT.load(Relaxed) && unsafe { GetTickCount() }.wrapping_sub(ASKED_AT.load(Relaxed)) <= SILENT
}
fn class_of(h: HWND) -> String {
    let mut b = [0u16; 64];
    let n = unsafe { GetClassNameW(h, &mut b) };
    String::from_utf16_lossy(&b[..n as usize])
}
/// 上に物が積もってよいウィンドウか。class は、要るときだけ調べる
fn solid(style: WINDOW_EX_STYLE, class: impl Fn() -> String) -> bool {
    // クリックが素通りするもの（ScenePlus+ の透明な画面や、ゲームの上に重ねて出すもの）は、目に見えないことが多い
    if style.contains(WS_EX_TRANSPARENT) {
        return false;
    }
    let taskbar = || ["Shell_TrayWnd", "Shell_SecondaryTrayWnd"].contains(&class().as_str());
    if style.contains(WS_EX_TOOLWINDOW) || style.contains(WS_EX_NOACTIVATE) {
        return taskbar();
    }
    // 壁紙と、右クリックのメニュー
    !["Progman", "WorkerW", "#32768"].contains(&class().as_str())
}
fn rect_of(h: HWND) -> Option<RECT> {
    unsafe {
        if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() {
            return None;
        }
        // 別の仮想デスクトップにあるものや、開いているふりをしているアプリ
        let mut cloaked = 0u32;
        if DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as _, size_of::<u32>() as u32).is_ok() && cloaked != 0 {
            return None;
        }
        let mut r = RECT::default();
        // GetWindowRect は、まわりの見えない枠まで入る
        if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as _, size_of::<RECT>() as u32).is_err() {
            GetWindowRect(h, &mut r).ok()?;
        }
        if r.right - r.left < SMALL || r.bottom - r.top < 8 || !solid(WINDOW_EX_STYLE(GetWindowLongPtrW(h, GWL_EXSTYLE) as u32), || class_of(h)) {
            return None;
        }
        Some(r)
    }
}
unsafe extern "system" fn each(h: HWND, out: LPARAM) -> BOOL {
    if let Some(r) = rect_of(h) {
        (*(out.0 as *mut Vec<RECT>)).push(r);
    }
    true.into()
}
/// 画面の中での場所にする。画面にかからないものは、除く
fn part(r: &RECT, screen: &RECT) -> Option<Part> {
    if r.right <= screen.left || r.left >= screen.right || r.bottom <= screen.top || r.top >= screen.bottom {
        return None;
    }
    let (w, h) = ((screen.right - screen.left).max(1) as f64, (screen.bottom - screen.top).max(1) as f64);
    Some([(r.left - screen.left) as f64 / w, (r.top - screen.top) as f64 / h, (r.right - screen.left) as f64 / w, (r.bottom - screen.top) as f64 / h])
}
/// いま見えているウィンドウ。手前から順
pub fn look() -> Vec<Part> {
    let mut found: Vec<RECT> = vec![];
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut found as *mut _ as isize));
    }
    let screen = crate::fit::now_rect();
    found.iter().filter_map(|r| part(r, &screen)).collect()
}
/// ウィンドウの上の帯（題名の所）の高さ。ブラウザのタブの列くらいまで（拡大率 100% のときの点）
const BAR: i32 = 56;
/// p が、ウィンドウの上の帯か。押し始めたのがここなら、ウィンドウをつかんで動かすところとみる
pub fn on_bar(p: POINT) -> bool {
    unsafe {
        let (h, mut r) = (GetAncestor(WindowFromPoint(p), GA_ROOT), RECT::default());
        solid(WINDOW_EX_STYLE(GetWindowLongPtrW(h, GWL_EXSTYLE) as u32), || class_of(h)) && GetWindowRect(h, &mut r).is_ok() && (p.y - r.top) * 96 < BAR * (GetDpiForWindow(h) as i32).max(96)
    }
}
/// ウィンドウをつかんでいるか。つかんでいるマウスで、上に積もったものを払ってしまわないように
#[derive(Default)]
pub struct Grab {
    was: bool,
    on: bool,
}
impl Grab {
    /// down：ボタンを押しているか。押し始めた所だけで決めて、離すまで変えない
    pub fn step(&mut self, down: bool, on_bar: impl FnOnce() -> bool) -> bool {
        if down && !self.was {
            self.on = on_bar();
        }
        self.was = down;
        down && self.on
    }
}
/// 見張り始める。変わったときだけ tell を呼ぶ
pub fn start(tell: impl Fn(Vec<Part>) + Send + 'static) {
    std::thread::spawn(move || {
        let mut last = None;
        loop {
            let on = wanted();
            // 動かしている間も遅れて見えないように、画面の1コマより短い間隔で見る
            std::thread::sleep(Duration::from_millis(if on { 8 } else { 40 }));
            if !on {
                last = None;
                continue;
            }
            let now = look();
            if last.as_ref() != Some(&now) {
                tell(now.clone());
                last = Some(now);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_window_becomes_a_part_of_the_screen() {
        let screen = RECT { left: 1920, top: 0, right: 3840, bottom: 1080 };
        assert_eq!(part(&RECT { left: 2880, top: 540, right: 3840, bottom: 1080 }, &screen), Some([0.5, 0.5, 1.0, 1.0]), "2枚めの画面でも、その画面の左上から数える");
        assert_eq!(part(&RECT { left: 0, top: 0, right: 1920, bottom: 1080 }, &screen), None, "となりの画面にあるもの");
        assert!(part(&RECT { left: 1900, top: -10, right: 2000, bottom: 100 }, &screen).is_some_and(|p| p[0] < 0.0 && p[1] < 0.0), "はみ出していても、かかっていれば数える");
    }
    #[test]
    fn only_solid_windows_catch_things() {
        let is = |style: WINDOW_EX_STYLE, class: &str| solid(style, || class.into());
        assert!(is(WINDOW_EX_STYLE(0), "Chrome_WidgetWin_1"));
        assert!(!is(WS_EX_TRANSPARENT | WS_EX_LAYERED, "Tauri Window"), "クリックが素通りするもの");
        assert!(!is(WS_EX_TOOLWINDOW, "tooltips_class32") && !is(WS_EX_NOACTIVATE, "Popup"));
        assert!(is(WS_EX_TOOLWINDOW, "Shell_TrayWnd"), "タスクバー");
        assert!(!is(WINDOW_EX_STYLE(0), "Progman") && !is(WINDOW_EX_STYLE(0), "#32768"));
    }
    #[test]
    fn a_grabbed_window_is_not_brushed() {
        let mut g = Grab::default();
        assert!(!g.step(false, || true), "押していない");
        assert!(g.step(true, || true) && g.step(true, || false), "つかんだら、離すまで");
        assert!(!g.step(false, || true));
        assert!(!g.step(true, || false) && !g.step(true, || true), "ほかの所で押し始めたら、あとで帯を通っても、つかんだことにしない");
    }
    /// 本物の画面で見る。手元でだけ：cargo test the_real_screen -- --ignored --nocapture
    #[test]
    #[ignore]
    fn the_real_screen() {
        let start = std::time::Instant::now();
        let mut found: Vec<RECT> = vec![];
        for _ in 0..100 {
            found.clear();
            let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut found as *mut _ as isize)) };
        }
        println!("1回 {:?}・{} 個", start.elapsed() / 100, found.len());
        found.iter().for_each(|r| println!("{r:?}"));
    }
}
