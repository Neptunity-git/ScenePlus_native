// いまキーを叩くと、エフェクトが出るのか、ふつうの文字になるのかを決める（ADR 0018 判断3・backlog R5）。
// 判断はここの1か所だけで行い、キーのフックは ON を見るだけにする。
use serde::{Deserialize, Serialize};
use specta::Type;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use tauri::AppHandle;
use tauri_specta::Event;

/// 手前のアプリで、文字を打てる場所にいるか
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Verdict {
    Typing,
    NotTyping,
    Unknown,
}
/// パネルの中で、キーを使っているか
#[derive(Serialize, Deserialize, Type, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Busy {
    No,
    /// 文字の欄にいる
    Typing,
    /// 割り当てるキーが押されるのを待っている
    Picking,
    /// 作る画面にいるか、出してみたものが、もう一度叩くまで消えずに残っている。
    /// どのキーも、パネルが受け取って、そのエフェクトを出す（ADR 0039）
    Making,
}
#[derive(Serialize, Deserialize, Type, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Why {
    /// エフェクトが出る
    Ready,
    /// レバーで止めている
    Stopped,
    Typing,
    Picking,
    Making,
    /// 見分けられないので、文字が打てるほうにしている
    Unknown,
}
#[derive(Serialize, Deserialize, Type, Event, Clone, PartialEq, Debug)]
pub struct EngineState {
    pub on: bool,
    pub why: Why,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Front {
    Panel,
    App(Verdict),
}
pub struct Engine {
    pub stopped: bool,
    pub busy: Busy,
    pub front: Front,
    /// パネルの前に使っていたアプリの窓。パネルを隠すと、そこに戻る
    pub last: Option<isize>,
}
impl Engine {
    const fn new() -> Self {
        Self { stopped: false, busy: Busy::No, front: Front::App(Verdict::Unknown), last: None }
    }
    pub fn state(&self) -> EngineState {
        let why = match self.front {
            _ if self.stopped => Why::Stopped,
            Front::Panel => match self.busy {
                Busy::No => Why::Ready,
                Busy::Typing => Why::Typing,
                Busy::Picking => Why::Picking,
                Busy::Making => Why::Making,
            },
            Front::App(Verdict::NotTyping) => Why::Ready,
            Front::App(Verdict::Typing) => Why::Typing,
            Front::App(Verdict::Unknown) => Why::Unknown,
        };
        EngineState { on: why == Why::Ready, why }
    }
    /// クリックやホイールを、エフェクトに届けてよいか。作る画面にいる間や、出してみたものが残っている間は、
    /// キーはパネルが受け取るが、エフェクトは画面に出ているので、パネルの外なら触れる
    fn touchable(&self) -> bool {
        matches!(self.state().why, Why::Ready | Why::Making)
    }
}

static ON: AtomicBool = AtomicBool::new(false);
static TOUCHABLE: AtomicBool = AtomicBool::new(false);
static ENGINE: Mutex<Engine> = Mutex::new(Engine::new());
static SENT: Mutex<Option<EngineState>> = Mutex::new(None);

/// キーのフックが見る、いまの答え
pub fn on() -> bool {
    ON.load(Relaxed)
}
/// マウスのフックが見る、いまの答え
pub fn touchable() -> bool {
    TOUCHABLE.load(Relaxed)
}
pub fn look<T>(f: impl FnOnce(&Engine) -> T) -> T {
    f(&ENGINE.lock().unwrap())
}
/// 材料を変えて、答えを出し直す。変わっていれば、パネルとタスクバーに知らせる
pub fn update(app: &AppHandle, change: impl FnOnce(&mut Engine)) {
    let state = {
        let mut e = ENGINE.lock().unwrap();
        change(&mut e);
        let s = e.state();
        ON.store(s.on, Relaxed);
        TOUCHABLE.store(e.touchable(), Relaxed);
        s
    };
    let mut sent = SENT.lock().unwrap();
    if sent.as_ref() != Some(&state) {
        let _ = state.emit(app);
        if sent.as_ref().map(|s| s.why) != Some(state.why) {
            crate::panel::show_state(app, state.why);
        }
        *sent = Some(state);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(verdict: Verdict) -> Engine {
        Engine { front: Front::App(verdict), ..Engine::new() }
    }
    #[test]
    fn follows_the_front_app() {
        assert_eq!(at(Verdict::NotTyping).state().why, Why::Ready);
        assert_eq!(at(Verdict::Typing).state().why, Why::Typing);
        assert!(!at(Verdict::Unknown).state().on, "見分けられないときは、文字が打てる");
    }
    #[test]
    fn the_panel_decides_by_itself() {
        let mut e = Engine { front: Front::Panel, ..at(Verdict::Typing) };
        assert!(e.state().on);
        e.busy = Busy::Picking;
        assert_eq!(e.state().why, Why::Picking);
    }
    #[test]
    fn what_was_tried_from_the_panel_can_be_touched() {
        let mut e = Engine { front: Front::Panel, busy: Busy::Making, ..Engine::new() };
        assert!(!e.state().on && e.touchable(), "キーはパネルが受け取り、クリックはエフェクトに届く");
        e.busy = Busy::Typing;
        assert!(!e.touchable());
        e.busy = Busy::Making;
        e.front = Front::App(Verdict::Typing);
        assert!(!e.touchable(), "ほかのアプリで文字を打つ間は、クリックもアプリのもの");
        e.front = Front::Panel;
        e.stopped = true;
        assert!(!e.touchable());
    }
    #[test]
    fn the_lever_beats_everything() {
        let mut e = at(Verdict::NotTyping);
        e.stopped = true;
        assert_eq!(e.state().why, Why::Stopped);
        e.front = Front::Panel;
        assert!(!e.state().on);
    }
}
