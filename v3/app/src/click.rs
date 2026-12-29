// マウスのフック（WH_MOUSE_LL）。押すと反応するエフェクトが出ている間だけ付けて、左クリックをエフェクトに渡す（ADR 0049 判断2）。
// エフェクトになったクリックは、下のアプリに届かないように止める。マウスの動き・右クリック・ホイールは、止めない。
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
use windows::Win32::Foundation::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// 左ボタン。押したときに止めたら、離したことも止める（片方だけ届くと、アプリには押しっぱなしに見える）
struct Left {
    /// エフェクトのものとして、いま押している
    ours: AtomicBool,
    /// 前に look で見てから、押された
    tapped: AtomicBool,
}
impl Left {
    const fn new() -> Self {
        Self { ours: AtomicBool::new(false), tapped: AtomicBool::new(false) }
    }
    /// take：エフェクトのものにするか。down と up の戻り値：下のアプリに届かないように止めるか
    fn down(&self, take: bool) -> bool {
        self.ours.store(take, Relaxed);
        self.tapped.fetch_or(take, Relaxed);
        take
    }
    fn up(&self) -> bool {
        self.ours.swap(false, Relaxed)
    }
    /// 押しているか。見ていない間に、押して離した分も、1回は「押している」と答える
    fn look(&self) -> bool {
        self.tapped.swap(false, Relaxed) | self.ours.load(Relaxed)
    }
}
static LEFT: Left = Left::new();
static WANT: AtomicBool = AtomicBool::new(false);
static ASKED_AT: AtomicU32 = AtomicU32::new(0);
static THREAD: AtomicU32 = AtomicU32::new(0);
static BROWSER: AtomicU32 = AtomicU32::new(0);
/// 透明な画面は、クリックを受け取る間、1秒ごとに言い直してくる。これだけ途切れたら（ミリ秒）、固まったとみて、クリックをアプリに通す
const SILENT: u32 = 3000;

/// 押すと反応するエフェクトが出ているか。戻り値：前と変わったか
pub fn want(on: bool) -> bool {
    ASKED_AT.store(unsafe { GetTickCount() }, Relaxed);
    let changed = WANT.swap(on, Relaxed) != on;
    if changed {
        wake();
    }
    changed
}
/// エフェクトのものとして、左ボタンを押しているか
pub fn held() -> bool {
    LEFT.look()
}
/// パネルの中身を描いている、WebView2 のプロセス。選ぶ欄の一覧のように、パネルの外に別の窓で出るものを見分ける
pub fn set_browser(pid: u32) {
    BROWSER.store(pid, Relaxed);
}

/// ScenePlus+ のパネルの上か。透明な画面はマウスを素通しするので、ここには出てこない
fn on_panel(p: POINT) -> bool {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(WindowFromPoint(p), Some(&mut pid)) };
    pid == std::process::id() || pid == BROWSER.load(Relaxed)
}
/// ここで押したら、エフェクトのものにするか。1つでも欠けたら、ふつうにアプリに届く
fn takes(p: POINT) -> bool {
    let silent = unsafe { GetTickCount() }.wrapping_sub(ASKED_AT.load(Relaxed)) > SILENT;
    WANT.load(Relaxed) && !silent && crate::engine::on() && crate::fit::holds(p) && !on_panel(p)
}
unsafe extern "system" fn hook_proc(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    let stop = code == HC_ACTION as i32
        && match w.0 as u32 {
            WM_LBUTTONDOWN => LEFT.down(takes((*(l.0 as *const MSLLHOOKSTRUCT)).pt)),
            WM_LBUTTONUP => {
                let ours = LEFT.up();
                if ours && !WANT.load(Relaxed) {
                    wake(); // 押している間にエフェクトが消えていた。離すのを待っていたフックを外す
                }
                ours
            }
            _ => false,
        };
    if stop {
        return LRESULT(1);
    }
    CallNextHookEx(None, code, w, l)
}
/// フックの係を起こして、付け外しを見直させる
fn wake() {
    let id = THREAD.load(Relaxed);
    if id != 0 {
        let _ = unsafe { PostThreadMessageW(id, WM_APP, WPARAM(0), LPARAM(0)) };
    }
}
/// 要る間だけ付ける。マウスが動くたびに呼ばれるので、付けたままにしない
unsafe fn refit(hook: &mut Option<HHOOK>) {
    if WANT.load(Relaxed) {
        if hook.is_none() {
            let module = GetModuleHandleW(None).ok().map(|h| HINSTANCE(h.0));
            *hook = SetWindowsHookExW(WH_MOUSE_LL, Some(hook_proc), module, 0).map_err(|e| eprintln!("クリックを受け取れません: {e}")).ok();
        }
    } else if !LEFT.ours.load(Relaxed) {
        if let Some(h) = hook.take() {
            let _ = UnhookWindowsHookEx(h);
        }
    }
}
pub fn start() {
    std::thread::spawn(|| unsafe {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
        let (mut msg, mut hook) = (MSG::default(), None);
        let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE); // 知らせの受け取り口を作ってから、番号を教える
        THREAD.store(GetCurrentThreadId(), Relaxed);
        loop {
            refit(&mut hook);
            if !GetMessageW(&mut msg, None, 0, 0).as_bool() {
                return;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_click_goes_to_one_side_only() {
        let left = Left::new();
        assert!(left.down(true) && left.up(), "エフェクトのものにしたら、離したことも止める");
        assert!(!left.down(false) && !left.up(), "アプリのものなら、離したことも通す");
        assert!(!left.up(), "押したことを知らないうちに離されたら、通す");
    }
    #[test]
    fn a_quick_click_is_not_lost() {
        let left = Left::new();
        left.down(true);
        left.up();
        assert!(left.look(), "見ていない間に押して離しても、1回は届く");
        assert!(!left.look());
        left.down(true);
        assert!(left.look() && left.look(), "押している間は、ずっと");
        left.up();
        left.down(false);
        assert!(!left.look(), "アプリのクリックは、エフェクトに届かない");
    }
    /// 本物のフックを付けて、外す。マウスは動かさない。画面の無い所では付けられないので、手元でだけ：cargo test hook_goes -- --ignored
    #[test]
    #[ignore]
    fn the_hook_goes_on_and_off() {
        unsafe {
            let mut hook = None;
            WANT.store(true, Relaxed);
            refit(&mut hook);
            assert!(hook.is_some());
            WANT.store(false, Relaxed);
            LEFT.down(true);
            refit(&mut hook);
            assert!(hook.is_some(), "押している間は、外さない");
            LEFT.up();
            refit(&mut hook);
            assert!(hook.is_none());
        }
    }
}
