// 透明な窓を、選んだ画面にぴったり合わせる（ADR 0016 判断7）。
// 画面の大きさ・つなぎ方が変わったら、0.5秒 何も変わらないのを待ってから合わせ直し、合ったかを確かめる。
use serde::Serialize;
use specta::Type;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::Duration;
use windows::core::{BOOL, PCWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Serialize, Type, Clone, Debug)]
pub struct Screen {
    /// つなぎ直しても変わらない番号
    pub id: String,
    pub width: i32,
    pub height: i32,
    pub primary: bool,
}
static WINDOW: AtomicIsize = AtomicIsize::new(0);
static WANT: Mutex<Option<String>> = Mutex::new(None);
static CHANGED: AtomicBool = AtomicBool::new(false);
static CHANGED_AT: AtomicU32 = AtomicU32::new(0);

fn text(b: &[u16]) -> String {
    String::from_utf16_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(b.len())])
}
unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> BOOL {
    (*(out.0 as *mut Vec<HMONITOR>)).push(m);
    true.into()
}
fn read(m: HMONITOR) -> Option<(Screen, RECT)> {
    unsafe {
        let mut i = MONITORINFOEXW::default();
        i.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
        if !GetMonitorInfoW(m, &mut i.monitorInfo).as_bool() {
            return None;
        }
        let mut d = DISPLAY_DEVICEW { cb: size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
        let known = EnumDisplayDevicesW(PCWSTR(i.szDevice.as_ptr()), 0, &mut d, EDD_GET_DEVICE_INTERFACE_NAME).as_bool();
        let id = if known { text(&d.DeviceID) } else { text(&i.szDevice) };
        let r = i.monitorInfo.rcMonitor;
        let primary = i.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0;
        Some((Screen { id, width: r.right - r.left, height: r.bottom - r.top, primary }, r))
    }
}
fn all() -> Vec<(Screen, RECT)> {
    let mut found: Vec<HMONITOR> = vec![];
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut found as *mut _ as isize));
    }
    found.into_iter().filter_map(read).collect()
}
pub fn screens() -> Vec<Screen> {
    all().into_iter().map(|(s, _)| s).collect()
}
/// 選んだ画面の場所。外されていれば、主の画面
fn target() -> Option<RECT> {
    let want = WANT.lock().unwrap().clone();
    let list = all();
    let chosen = list.iter().find(|(s, _)| Some(&s.id) == want.as_ref());
    chosen.or(list.iter().find(|(s, _)| s.primary)).or(list.first()).map(|(_, r)| *r)
}
pub fn window() -> HWND {
    HWND(WINDOW.load(Relaxed) as _)
}
pub fn now_rect() -> RECT {
    let mut r = RECT::default();
    unsafe {
        let _ = GetWindowRect(window(), &mut r);
    }
    r
}
fn place(r: RECT) {
    unsafe {
        let _ = SetWindowPos(window(), Some(HWND_TOPMOST), r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOACTIVATE);
    }
}
fn changed() {
    CHANGED_AT.store(unsafe { GetTickCount() }, Relaxed);
    CHANGED.store(true, Relaxed);
}
/// エフェクトを出す画面を選ぶ
pub fn choose(id: Option<String>) {
    *WANT.lock().unwrap() = id;
    fit();
}
/// 合わせ直す。ずれていれば、3回までやり直す
fn fit() {
    for _ in 0..3 {
        let Some(r) = target() else { return };
        if now_rect() == r {
            return;
        }
        place(r);
        std::thread::sleep(Duration::from_millis(50));
    }
    if target().is_some_and(|r| now_rect() != r) {
        eprintln!("透明な画面を、画面の大きさに合わせられません");
    }
}
pub fn cursor() -> POINT {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
    }
    p
}
/// マウスの場所。透明な画面の左上が 0,0、右下が 1,1
pub fn mouse() -> [f64; 2] {
    let (p, r) = (cursor(), now_rect());
    let part = |v: i32, from: i32, to: i32| (v - from) as f64 / (to - from).max(1) as f64;
    [part(p.x, r.left, r.right), part(p.y, r.top, r.bottom)]
}

/// 透明な画面の中か
pub fn holds(p: POINT) -> bool {
    let r = now_rect();
    (r.left..r.right).contains(&p.x) && (r.top..r.bottom).contains(&p.y)
}

unsafe extern "system" fn watch(h: HWND, msg: u32, w: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
    match msg {
        WM_DISPLAYCHANGE | WM_DPICHANGED | WM_DEVICECHANGE | WM_SETTINGCHANGE => changed(),
        WM_WINDOWPOSCHANGED => {
            let p = &*(l.0 as *const WINDOWPOS);
            if !p.flags.contains(SWP_NOMOVE) || !p.flags.contains(SWP_NOSIZE) {
                changed();
            }
        }
        _ => {}
    }
    DefSubclassProc(h, msg, w, l)
}
/// 見張り始める。窓を作ったスレッドで呼ぶ
pub fn start(hwnd: HWND, screen: Option<String>) {
    WINDOW.store(hwnd.0 as isize, Relaxed);
    unsafe {
        // 題名の帯と枠の印を外す。印があると、Windows が見えない枠のぶんだけ外へ広げて置き直す
        let off = (WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MAXIMIZEBOX | WS_MINIMIZEBOX).0;
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        SetWindowLongPtrW(hwnd, GWL_STYLE, ((style & !off) | WS_POPUP.0) as isize);
        let keep = SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
        let _ = SetWindowPos(hwnd, None, 0, 0, 0, 0, keep);
        let _ = SetWindowSubclass(hwnd, Some(watch), 1, 0);
    }
    choose(screen);
    std::thread::spawn(|| {
        let mut n = 0u32;
        loop {
            std::thread::sleep(Duration::from_millis(100));
            n = n.wrapping_add(1);
            let quiet = unsafe { GetTickCount() }.wrapping_sub(CHANGED_AT.load(Relaxed)) >= 500;
            if quiet && CHANGED.swap(false, Relaxed) {
                fit();
            } else if n.is_multiple_of(20) && !CHANGED.load(Relaxed) && target().is_some_and(|r| now_rect() != r) {
                changed(); // 知らせが届かないまま、ずれていた
            }
        }
    });
}
