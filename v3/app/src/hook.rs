// キーのフック（WH_KEYBOARD_LL）。ほかのアプリを使っている最中のキーも受け取り、エフェクトに割り当てたキーは、
// ほかのアプリに届かないように止める。押したキーは記録しない。
use crate::board::{Board, ToggleKey};
use crate::keys::{self, Spot};
use crate::tap::{DoubleTap, Move};
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU8, Ordering::Relaxed};
use std::sync::{mpsc, Mutex, OnceLock};
use tauri::AppHandle;
use windows::Win32::Foundation::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

enum Heard {
    Key { spot: Spot, down: bool, at: f64 },
    TogglePanel,
}
static TX: OnceLock<mpsc::Sender<Heard>> = OnceLock::new();
/// いまのセットで、エフェクトを割り当ててあるキー
static ASSIGNED: [AtomicBool; 256] = [const { AtomicBool::new(false) }; 256];
static DOWN: [AtomicBool; 256] = [const { AtomicBool::new(false) }; 256];
static DOWN_AT: [AtomicU32; 256] = [const { AtomicU32::new(0) }; 256];
/// 押し始めたときに止めたか。押している途中で行き先が変わっても、離すまで同じ扱いにする
/// （押したことだけ、または離したことだけがほかのアプリに届くと、押しっぱなしに見えてしまう）
static BLOCKED: [AtomicBool; 256] = [const { AtomicBool::new(false) }; 256];
static TOGGLE: AtomicU8 = AtomicU8::new(0);
static EFFECTS: Mutex<Option<HashMap<Spot, Vec<String>>>> = Mutex::new(None);

pub fn set_board(board: &Board) {
    let map: HashMap<Spot, Vec<String>> = board.keys().iter().filter_map(|(k, e)| Some((keys::spot_of(k)?, e.clone()))).collect();
    for (i, a) in ASSIGNED.iter().enumerate() {
        a.store(map.contains_key(&(i as Spot)), Relaxed);
    }
    *EFFECTS.lock().unwrap() = Some(map);
}
pub fn set_toggle_key(k: ToggleKey) {
    TOGGLE.store(k as u8, Relaxed);
}

fn held(vk: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(vk.0 as i32) < 0 }
}
/// mouse_down が先に見た、押された印。GetAsyncKeyState の「前に聞いてから押されたか」は、だれかが聞くと消える
static CLICKED: AtomicBool = AtomicBool::new(false);
/// 前に聞いてから今までに、マウスのボタンが押されたか
fn clicked() -> bool {
    [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].map(|b| unsafe { GetAsyncKeyState(b.0 as i32) } != 0).contains(&true) | CLICKED.swap(false, Relaxed)
}
/// マウスの左か右のボタンを、いま押しているか。どこに届いたかは問わない（左右を入れ替えている人もいるので、両方見る）
pub fn mouse_down() -> bool {
    let now = [VK_LBUTTON, VK_RBUTTON].map(|b| unsafe { GetAsyncKeyState(b.0 as i32) });
    if now.iter().any(|n| n & 1 != 0) {
        CLICKED.store(true, Relaxed);
    }
    now.iter().any(|n| *n < 0)
}
fn tell(h: Heard) {
    if let Some(tx) = TX.get() {
        let _ = tx.send(h);
    }
}
/// Ctrl の2回押しを数える
fn watch_toggle(vk: u32, down: bool, fresh: bool, now: u32) {
    thread_local!(static TAP: RefCell<DoubleTap> = const { RefCell::new(DoubleTap::new()) });
    let want = TOGGLE.load(Relaxed);
    let right = vk == VK_RCONTROL.0 as u32 && want <= ToggleKey::RightCtrl as u8;
    let left = vk == VK_LCONTROL.0 as u32 && want == ToggleKey::Ctrl as u8;
    TAP.with_borrow_mut(|t| {
        if !(left || right) {
            t.feed(Move::Other, now);
            return;
        }
        if clicked() || [VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN].into_iter().any(held) {
            t.feed(Move::Other, now);
        }
        if fresh {
            t.feed(Move::Down, now);
        } else if !down && t.feed(Move::Up, now) {
            tell(Heard::TogglePanel);
        }
    });
}
/// 戻り値：ほかのアプリに届かないように止めるか
fn on_key(kb: &KBDLLHOOKSTRUCT) -> bool {
    let down = !kb.flags.contains(LLKHF_UP);
    let spot = keys::spot_from(kb.vkCode, kb.scanCode, kb.flags.contains(LLKHF_EXTENDED));
    let i = spot as usize;
    // 押しっぱなしの繰り返しは無視する。ロック画面などで離したことを聞き逃したときのため、1秒あいたら押し直しと見る
    let gap = kb.time.wrapping_sub(DOWN_AT[i].swap(kb.time, Relaxed));
    let was_down = DOWN[i].swap(down, Relaxed);
    let fresh = down && (!was_down || gap > 1100);
    watch_toggle(kb.vkCode, down, fresh, kb.time);
    if fresh {
        let (ctrl, alt) = (held(VK_CONTROL), held(VK_MENU));
        let toggle = ctrl && alt && kb.vkCode == VK_SPACE.0 as u32 && TOGGLE.load(Relaxed) == ToggleKey::CtrlAltSpace as u8;
        // Ctrl+C などの組み合わせは、いつもほかのアプリに渡す
        let alone = !ctrl && !alt && !held(VK_LWIN) && !held(VK_RWIN);
        let play = alone && ASSIGNED[i].load(Relaxed) && crate::engine::on();
        BLOCKED[i].store(toggle || play, Relaxed);
        if toggle {
            tell(Heard::TogglePanel);
        } else if play {
            tell(Heard::Key { spot, down: true, at: crate::now_ms() });
        }
    } else if !down && BLOCKED[i].swap(false, Relaxed) {
        tell(Heard::Key { spot, down: false, at: crate::now_ms() });
        return true;
    }
    BLOCKED[i].load(Relaxed)
}
unsafe extern "system" fn hook_proc(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 && on_key(&*(l.0 as *const KBDLLHOOKSTRUCT)) {
        return LRESULT(1);
    }
    CallNextHookEx(None, code, w, l)
}

pub fn start(app: AppHandle) {
    let (tx, rx) = mpsc::channel();
    let _ = TX.set(tx);
    // フックの中では重いことをしない（遅いと、Windows がフックを外してしまう）。知らせは別のスレッドから出す
    std::thread::spawn(move || {
        let mut playing: HashMap<Spot, Vec<String>> = HashMap::new(); // 押したときのエフェクト。離すまで覚えておく
        for h in rx {
            match h {
                Heard::TogglePanel => crate::panel::toggle(&app),
                Heard::Key { spot, down, at } => {
                    let effects = if down {
                        let list = EFFECTS.lock().unwrap().as_ref().and_then(|m| m.get(&spot).cloned()).unwrap_or_default();
                        playing.insert(spot, list.clone());
                        list
                    } else {
                        playing.remove(&spot).unwrap_or_default()
                    };
                    if let (Some(code), false) = (keys::code_of(spot), effects.is_empty()) {
                        crate::play(&app, code, down, effects, at);
                    }
                }
            }
        }
    });
    std::thread::spawn(|| unsafe {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
        let module = GetModuleHandleW(None).ok().map(|h| HINSTANCE(h.0));
        if let Err(e) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), module, 0) {
            eprintln!("キーを受け取れません: {e}");
            return;
        }
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {}
    });
}
