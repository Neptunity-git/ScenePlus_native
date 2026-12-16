// いまキーを叩くと、エフェクトが出るのか、ふつうの文字になるのかを決める（ADR 0018 判断3・backlog R5）。
// 判断はここの1か所だけで行い、キーのフックは ON を見るだけにする。
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashMap;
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
    /// 作る画面にいる。キーは、見本の絵（MONITOR）だけを動かす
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
/// パネルの前に使っていたアプリの見分け
#[derive(Serialize, Deserialize, Type, Clone, PartialEq, Debug)]
pub struct AppJudge {
    pub name: String,
    pub on: bool,
    /// 使う人が直した答えか
    pub fixed: bool,
}
#[derive(Serialize, Deserialize, Type, Event, Clone, PartialEq, Debug)]
pub struct EngineState {
    pub on: bool,
    pub why: Why,
    pub app: Option<AppJudge>,
}

#[derive(Clone, PartialEq, Debug)]
pub enum Front {
    Panel,
    App { exe: String, verdict: Verdict },
}
#[derive(Clone, PartialEq, Debug)]
pub struct LastApp {
    pub exe: String,
    pub name: String,
    pub window: isize,
    pub verdict: Verdict,
}
pub struct Engine {
    pub stopped: bool,
    pub busy: Busy,
    pub front: Front,
    pub last: Option<LastApp>,
    /// 見分けが間違っているアプリを、人が直した答え（true：エフェクトが出る）。ScenePlus+ を閉じるまで覚える
    fixes: Option<HashMap<String, bool>>,
}
impl Engine {
    const fn new() -> Self {
        let front = Front::App { exe: String::new(), verdict: Verdict::Unknown };
        Self { stopped: false, busy: Busy::No, front, last: None, fixes: None }
    }
    fn fix_of(&self, exe: &str) -> Option<bool> {
        self.fixes.as_ref()?.get(exe).copied()
    }
    pub fn state(&self) -> EngineState {
        let why = match &self.front {
            _ if self.stopped => Why::Stopped,
            Front::Panel => match self.busy {
                Busy::No => Why::Ready,
                Busy::Typing => Why::Typing,
                Busy::Picking => Why::Picking,
                Busy::Making => Why::Making,
            },
            Front::App { exe, verdict } => match (self.fix_of(exe), verdict) {
                (Some(true), _) | (None, Verdict::NotTyping) => Why::Ready,
                (Some(false), _) | (None, Verdict::Typing) => Why::Typing,
                (None, Verdict::Unknown) => Why::Unknown,
            },
        };
        let app = self.last.as_ref().map(|l| {
            let fix = self.fix_of(&l.exe);
            AppJudge { name: l.name.clone(), on: fix.unwrap_or(l.verdict == Verdict::NotTyping), fixed: fix.is_some() }
        });
        EngineState { on: why == Why::Ready, why, app }
    }
    /// 前に使っていたアプリの答えを、反対にする。自動と同じ答えになるなら、自動に戻す
    pub fn fix_last(&mut self) {
        let (Some(last), Some(now)) = (self.last.clone(), self.state().app) else { return };
        let fixes = self.fixes.get_or_insert_default();
        if now.on != (last.verdict == Verdict::NotTyping) {
            fixes.remove(&last.exe);
        } else {
            fixes.insert(last.exe, !now.on);
        }
    }
}

static ON: AtomicBool = AtomicBool::new(false);
static ENGINE: Mutex<Engine> = Mutex::new(Engine::new());
static SENT: Mutex<Option<EngineState>> = Mutex::new(None);

/// キーのフックが見る、いまの答え
pub fn on() -> bool {
    ON.load(Relaxed)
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
    fn at(exe: &str, verdict: Verdict) -> Engine {
        let last = Some(LastApp { exe: exe.into(), name: exe.into(), window: 1, verdict });
        Engine { front: Front::App { exe: exe.into(), verdict }, last, ..Engine::new() }
    }
    #[test]
    fn follows_the_front_app() {
        assert_eq!(at("a", Verdict::NotTyping).state().why, Why::Ready);
        assert_eq!(at("a", Verdict::Typing).state().why, Why::Typing);
        assert!(!at("a", Verdict::Unknown).state().on, "見分けられないときは、文字が打てる");
    }
    #[test]
    fn the_panel_decides_by_itself() {
        let mut e = Engine { front: Front::Panel, ..at("a", Verdict::Typing) };
        assert!(e.state().on);
        e.busy = Busy::Picking;
        assert_eq!(e.state().why, Why::Picking);
    }
    #[test]
    fn the_lever_beats_everything() {
        let mut e = at("a", Verdict::NotTyping);
        e.stopped = true;
        assert_eq!(e.state().why, Why::Stopped);
        e.front = Front::Panel;
        assert!(!e.state().on);
    }
    #[test]
    fn fixing_changes_only_that_app_and_goes_back() {
        let mut e = at("a", Verdict::NotTyping);
        e.fix_last();
        assert_eq!(e.state().app, Some(AppJudge { name: "a".into(), on: false, fixed: true }));
        assert!(!e.state().on);
        e.front = Front::App { exe: "b".into(), verdict: Verdict::NotTyping };
        assert!(e.state().on, "ほかのアプリは変わらない");
        e.fix_last();
        assert_eq!(e.state().app, Some(AppJudge { name: "a".into(), on: true, fixed: false }));
    }
    #[test]
    fn a_fix_survives_when_the_guess_changes() {
        let mut e = at("a", Verdict::Typing);
        e.fix_last();
        assert!(e.state().on);
        e.front = Front::App { exe: "a".into(), verdict: Verdict::NotTyping };
        e.last.as_mut().unwrap().verdict = Verdict::NotTyping;
        assert!(e.state().on);
        e.fix_last();
        assert!(!e.state().on, "押せば、必ず反対になる");
    }
}
