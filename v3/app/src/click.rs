// マウスのフック（WH_MOUSE_LL）。クリックやホイールを使うエフェクトが出ている間だけ付けて、使うものだけをエフェクトに渡す（ADR 0049 判断2・ADR 0050）。
// エフェクトになったものは、下のアプリに届かないように止める。ScenePlus+ のパネルの上だけは、止めずに両方に届ける（ADR 0050 判断4）。
// 使わないものと、マウスの動きは、止めない。
use serde::{Deserialize, Serialize};
use specta::Type;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU32, AtomicU8, Ordering::Relaxed};
use windows::Win32::Foundation::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// 出ているエフェクトが使うもの（engine/effect.ts の catchesOf）
#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug)]
pub struct Catches {
    left: bool,
    right: bool,
    middle: bool,
    wheel: bool,
}
impl Catches {
    /// BUTTONS と同じ順の印。4つめがホイール
    fn bits(self) -> u8 {
        [self.left, self.right, self.middle, self.wheel].iter().enumerate().map(|(i, on)| (*on as u8) << i).sum()
    }
}
/// 押したことや回したことの、届け先
#[derive(Clone, Copy, PartialEq, Debug)]
enum To {
    App,
    Effect,
    /// パネルの上。パネルの操作もできて、エフェクトも反応する
    Both,
}
impl To {
    fn effect(self) -> bool {
        self != To::App
    }
    /// 下のアプリに届かないように止めるか
    fn stop(self) -> bool {
        self == To::Effect
    }
}
/// ボタン1つ。押したときに止めたら、離したことも止める（片方だけ届くと、アプリには押しっぱなしに見える）
struct Button {
    /// エフェクトに届けて、いま押している
    ours: AtomicBool,
    /// 押したことを、下のアプリに届かないように止めた
    stopped: AtomicBool,
    /// 前に look で見てから、押された
    tapped: AtomicBool,
}
impl Button {
    const fn new() -> Self {
        Self { ours: AtomicBool::new(false), stopped: AtomicBool::new(false), tapped: AtomicBool::new(false) }
    }
    /// down と up の戻り値：下のアプリに届かないように止めるか
    fn down(&self, to: To) -> bool {
        self.ours.store(to.effect(), Relaxed);
        self.tapped.fetch_or(to.effect(), Relaxed);
        self.stopped.store(to.stop(), Relaxed);
        to.stop()
    }
    fn up(&self) -> bool {
        self.ours.store(false, Relaxed);
        self.stopped.swap(false, Relaxed)
    }
    /// 押しているか。見ていない間に、押して離した分も、1回は「押している」と答える
    fn look(&self) -> bool {
        self.tapped.swap(false, Relaxed) | self.ours.load(Relaxed)
    }
}
const LEFT: usize = 0;
const RIGHT: usize = 1;
const MIDDLE: usize = 2;
const WHEEL: usize = 3;
static BUTTONS: [Button; 3] = [const { Button::new() }; 3];
/// エフェクトのものとして回した量。1目盛りが 120
static TURNED: AtomicI32 = AtomicI32::new(0);
static WANT: AtomicU8 = AtomicU8::new(0);
static ASKED_AT: AtomicU32 = AtomicU32::new(0);
static THREAD: AtomicU32 = AtomicU32::new(0);
static BROWSER: AtomicU32 = AtomicU32::new(0);
/// 透明な画面は、クリックなどを受け取る間、1秒ごとに言い直してくる。これだけ途切れたら（ミリ秒）、固まったとみて、アプリに通す
const SILENT: u32 = 3000;

/// 出ているエフェクトが使うもの。戻り値：前と変わったか
pub fn want(catches: Catches) -> bool {
    ASKED_AT.store(unsafe { GetTickCount() }, Relaxed);
    let bits = catches.bits();
    let changed = WANT.swap(bits, Relaxed) != bits;
    if changed {
        wake();
    }
    changed
}
/// エフェクトのものとして押しているボタンを、触り方の番号で（engine/touch.ts の Touch）。押していなければ 1（なぞっている）
pub fn held() -> u8 {
    // どのボタンも見る。見ないと、離したあとの「押された」の印が残る
    BUTTONS.iter().enumerate().fold(1, |touch, (i, b)| if b.look() { i as u8 + 2 } else { touch })
}
/// 前に見てから、エフェクトのものとして回した目盛り。上へ回すと +
pub fn turned() -> f64 {
    TURNED.swap(0, Relaxed) as f64 / WHEEL_DELTA as f64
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
/// ここで押したり回したりしたら、どこに届けるか。1つでも欠けたら、ふつうにアプリに届く
fn goes(what: usize, p: POINT) -> To {
    let silent = unsafe { GetTickCount() }.wrapping_sub(ASKED_AT.load(Relaxed)) > SILENT;
    let touches = WANT.load(Relaxed) & (1 << what) != 0 && !silent && crate::engine::touchable() && crate::fit::holds(p);
    match touches {
        false => To::App,
        true if on_panel(p) => To::Both,
        true => To::Effect,
    }
}
fn up(what: usize) -> bool {
    let stop = BUTTONS[what].up();
    if WANT.load(Relaxed) == 0 {
        wake(); // 押している間にエフェクトが消えていた。離すのを待っていたフックを外す
    }
    stop
}
/// data の上半分が、回した量（上へ回すと +）
fn turn(to: To, data: u32) -> bool {
    if to.effect() {
        TURNED.fetch_add((data >> 16) as i16 as i32, Relaxed);
    }
    to.stop()
}
unsafe extern "system" fn hook_proc(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    let down = |what: usize| BUTTONS[what].down(goes(what, (*(l.0 as *const MSLLHOOKSTRUCT)).pt));
    let stop = code == HC_ACTION as i32
        && match w.0 as u32 {
            WM_LBUTTONDOWN => down(LEFT),
            WM_RBUTTONDOWN => down(RIGHT),
            WM_MBUTTONDOWN => down(MIDDLE),
            WM_LBUTTONUP => up(LEFT),
            WM_RBUTTONUP => up(RIGHT),
            WM_MBUTTONUP => up(MIDDLE),
            WM_MOUSEWHEEL => {
                let at = &*(l.0 as *const MSLLHOOKSTRUCT);
                turn(goes(WHEEL, at.pt), at.mouseData)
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
    if WANT.load(Relaxed) != 0 {
        if hook.is_none() {
            let module = GetModuleHandleW(None).ok().map(|h| HINSTANCE(h.0));
            *hook = SetWindowsHookExW(WH_MOUSE_LL, Some(hook_proc), module, 0).map_err(|e| eprintln!("マウスを受け取れません: {e}")).ok();
        }
    } else if !BUTTONS.iter().any(|b| b.ours.load(Relaxed)) {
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
        let left = Button::new();
        assert!(left.down(To::Effect) && left.up(), "エフェクトのものにしたら、離したことも止める");
        assert!(!left.down(To::App) && !left.up(), "アプリのものなら、離したことも通す");
        assert!(!left.up(), "押したことを知らないうちに離されたら、通す");
    }
    #[test]
    fn on_the_panel_both_get_it() {
        let left = Button::new();
        assert!(!left.down(To::Both) && left.look() && left.look(), "パネルにも届き、エフェクトも、押している間ずっと反応する");
        assert!(!left.up() && !left.look(), "離したことも、両方に届く");
        left.down(To::Effect);
        left.up();
        assert!(!left.down(To::Both) && !left.up(), "前に止めたことを、引きずらない");
    }
    #[test]
    fn a_quick_click_is_not_lost() {
        let left = Button::new();
        left.down(To::Effect);
        left.up();
        assert!(left.look(), "見ていない間に押して離しても、1回は届く");
        assert!(!left.look());
        left.down(To::Effect);
        assert!(left.look() && left.look(), "押している間は、ずっと");
        left.up();
        left.down(To::App);
        assert!(!left.look(), "アプリのクリックは、エフェクトに届かない");
    }
    #[test]
    fn only_what_is_used_is_caught() {
        let c = |left, right, middle, wheel| Catches { left, right, middle, wheel }.bits();
        assert_eq!([c(true, false, false, false), c(false, true, false, false), c(false, false, true, false), c(false, false, false, true)], [1 << LEFT, 1 << RIGHT, 1 << MIDDLE, 1 << WHEEL]);
        assert_eq!(c(true, true, true, true), 15);
    }
    #[test]
    fn the_wheel_is_counted_in_notches() {
        let down_one = (-120i32 as u32) << 16; // 下へ1目盛り
        assert!(turn(To::Effect, 120 << 16) && turn(To::Effect, 120 << 16) && turn(To::Effect, down_one) && turn(To::Effect, 60 << 16), "エフェクトのものにしたら、止める");
        assert!(!turn(To::App, 120 << 16), "アプリのものなら、通して、数えない");
        assert_eq!((turned(), turned()), (1.5, 0.0));
        assert!(!turn(To::Both, 120 << 16), "パネルの上なら、通して、数える");
        assert_eq!(turned(), 1.0);
    }
    /// 本物のフックを付けて、外す。マウスは動かさない。画面の無い所では付けられないので、手元でだけ：cargo test hook_goes -- --ignored
    #[test]
    #[ignore]
    fn the_hook_goes_on_and_off() {
        unsafe {
            let mut hook = None;
            WANT.store(1, Relaxed);
            refit(&mut hook);
            assert!(hook.is_some());
            WANT.store(0, Relaxed);
            BUTTONS[MIDDLE].down(To::Effect);
            refit(&mut hook);
            assert!(hook.is_some(), "押している間は、外さない");
            BUTTONS[MIDDLE].up();
            refit(&mut hook);
            assert!(hook.is_none());
        }
    }
}
