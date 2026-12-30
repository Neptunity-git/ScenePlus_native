// ScenePlus+ v3 の本体（ADR 0016）。窓・キー・保存だけを受け持ち、絵は画面の側（engine・overlay）が描く。
// 起動の仕方：sceneplus                     … ふつうに使う
//             sceneplus --perf              … 速さの記録を、データのフォルダの perf/ に残す
//             sceneplus bindings <ファイル> … TypeScript の型だけを作る（npm run bindings）
//             sceneplus demo <フォルダ>     … 自動の確認。キーを受け取らずに見本を順に出し、記録を残して終わる
//             sceneplus demo <フォルダ> wait … 見本を出さずに待つ。パネルを閉じるか、2分たつと終わる（test/app-html.mjs）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod asks;
mod board;
mod boxes;
mod click;
mod desktop;
mod effects;
mod engine;
mod export;
mod fit;
mod focus;
mod folders;
mod guard;
mod hook;
mod keys;
mod pages;
mod panel;
mod shelf;
mod sound;
mod store;
mod tap;
mod tools;
mod windows_seen;

use board::{Board, Settings};
use boxes::MyBox;
use effects::{Effect, Html};
use engine::{Busy, EngineState};
use export::{Exported, FramePart, Frames, Link, OpenHow};
use folders::Folders;
use panel::PanelAct;
use store::Saved as _;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_specta::{collect_commands, collect_events, Event};

fn arg(i: usize) -> Option<String> {
    std::env::args().nth(i)
}
pub fn now_ms() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}

/// 保存するものと、その場所
struct Saved {
    dir: PathBuf,
    board: Mutex<Board>,
    settings: Mutex<Settings>,
    /// 使う人が作ったもの。番号の順
    effects: Mutex<Vec<Effect>>,
    /// 道具箱に入れた、自分の箱。番号の順
    boxes: Mutex<Vec<MyBox>>,
    /// エフェクトの一覧のフォルダ
    folders: Mutex<Folders>,
    /// 最後に書き出したファイル
    exported: Mutex<Option<PathBuf>>,
    /// 書き出している途中の連番画像
    frames: Mutex<Option<Frames>>,
    perf: Option<Mutex<std::fs::File>>,
}
impl Saved {
    fn note(&self, v: &serde_json::Value) {
        if let Some(f) = &self.perf {
            let _ = writeln!(f.lock().unwrap(), "{}", serde_json::json!({ "at": now_ms() as u64, "v": v }));
        }
    }
}

// ───── 画面への知らせ ─────

/// エフェクトを出す・離す
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct KeyHit {
    code: String,
    down: bool,
    effects: Vec<String>,
    /// マウスの場所。透明な画面の左上が 0,0、右下が 1,1
    #[specta(type = (specta_typescript::Number, specta_typescript::Number))]
    mouse: [f64; 2],
    /// キーを受け取った時刻（1970年からのミリ秒）
    #[specta(type = specta_typescript::Number)]
    at: f64,
}
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct MouseMoved {
    #[specta(type = (specta_typescript::Number, specta_typescript::Number))]
    mouse: [f64; 2],
    /// 0：画面の外 / 1：なぞっている / 2・3・4：左・右・ホイールを押しながらなぞっている（engine/touch.ts の Touch）
    touch: u8,
    /// 前に知らせてから、ホイールを回した目盛り。上へ回すと +
    #[specta(type = specta_typescript::Number)]
    wheel: f64,
}
/// 開いているウィンドウの場所が変わった。使うエフェクトが出ている間だけ知らせる
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct WindowsMoved {
    /// 左・上・右・下。透明な画面の左上が 0,0、右下が 1,1。手前から順
    #[specta(type = Vec<(specta_typescript::Number, specta_typescript::Number, specta_typescript::Number, specta_typescript::Number)>)]
    rects: Vec<windows_seen::Part>,
}
/// 音の大きさ・低い音・高い音が変わった（ADR 0055）。使うエフェクトが出ている間だけ知らせる
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct SoundHeard {
    /// マイクの音。違えば、PC で鳴っている音
    mic: bool,
    #[specta(type = (specta_typescript::Number, specta_typescript::Number, specta_typescript::Number))]
    levels: sound::Levels,
}
/// 許されているのに、音を聞けない
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct SoundTrouble {
    /// マイク。違えば、PC で鳴っている音
    mic: bool,
    text: String,
}
/// カメラを使ってよいか・どのカメラか（ADR 0057）。変わったら、透明な画面に知らせる
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug, PartialEq)]
struct CameraChosen {
    ok: bool,
    id: Option<String>,
}
impl CameraChosen {
    fn of(s: &Settings) -> Self {
        Self { ok: s.see_camera, id: s.camera.clone() }
    }
}
/// 使うエフェクトが変わった。先に用意しておく
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct Prepare {
    effects: Vec<String>,
}
/// 使う人が作ったエフェクトを、しまった（新しいもの・中身を変えたもの）
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct EffectSaved {
    effect: Effect,
}
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct EffectRemoved {
    id: String,
}
/// エンジンを止めた。出ているものを、全部すぐに消す
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct ClearAll {}
/// パネルから出してみたものを、すぐに消す
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct TakeDown {
    effects: Vec<String>,
}
/// 透明な画面に、いま出ているもの。変わるたびに知らせる
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct OnScreen {
    effects: Vec<String>,
}
/// エフェクトが途中で止まった
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct Problem {
    id: String,
    line: u32,
    text: String,
}
#[derive(Serialize, Deserialize, Type, Event, Clone, Debug)]
struct FullScreenChanged {
    full: bool,
}

pub fn play(app: &AppHandle, code: &str, down: bool, effects: Vec<String>, at: f64) {
    let _ = KeyHit { code: code.into(), down, effects, mouse: fit::mouse(), at }.emit(app);
}

// ───── 画面から呼ぶ命令 ─────

#[derive(Serialize, Type)]
struct PanelStart {
    board: Board,
    settings: Settings,
    effects: Vec<Effect>,
    boxes: Vec<MyBox>,
    folders: Folders,
    labels: Vec<keys::KeyLabel>,
    state: EngineState,
    version: &'static str,
}
#[tauri::command]
fn start_panel(saved: State<Saved>) -> PanelStart {
    let (board, settings) = (saved.board.lock().unwrap().clone(), saved.settings.lock().unwrap().clone());
    let (effects, boxes) = (saved.effects.lock().unwrap().clone(), saved.boxes.lock().unwrap().clone());
    let folders = saved.folders.lock().unwrap().clone();
    PanelStart { board, settings, effects, boxes, folders, labels: keys::labels(), state: engine::look(|e| e.state()), version: env!("CARGO_PKG_VERSION") }
}
/// 説明書や、感想を書く所を、いつものブラウザで開く
#[tauri::command]
fn open_link(link: Link) -> Result<(), String> {
    export::visit(link)
}
/// いまキーがどこへ行くか
#[tauri::command]
fn engine_state() -> EngineState {
    engine::look(|e| e.state())
}
/// 割り当てを変えて、保存する。戻り値は、決まりに合うようにそろえたもの
#[tauri::command]
fn set_board(app: AppHandle, saved: State<Saved>, board: Board) -> Result<Board, String> {
    let board = board.tidy();
    store::save(&saved.dir.join("keys.json"), &board)?;
    hook::set_board(&board);
    let _ = Prepare { effects: board.effects() }.emit(&app);
    *saved.board.lock().unwrap() = board.clone();
    Ok(board)
}
/// 初めて開いたときの割り当て
#[tauri::command]
fn first_board() -> Board {
    Board::default()
}
/// 作ったエフェクトをしまう。同じ番号のものは、入れ替える
#[tauri::command]
fn save_effect(app: AppHandle, saved: State<Saved>, effect: Effect) -> Result<(), String> {
    let effect = Effect { version: Effect::VERSION, ..effect };
    shelf::save(&saved.dir, &effect)?;
    shelf::put(&mut saved.effects.lock().unwrap(), effect.clone());
    let _ = EffectSaved { effect }.emit(&app);
    Ok(())
}
#[tauri::command]
fn remove_effect(app: AppHandle, saved: State<Saved>, id: String) -> Result<(), String> {
    shelf::remove::<Effect>(&saved.dir, &id)?;
    saved.effects.lock().unwrap().retain(|e| e.id != id);
    pages::forget(&id);
    let _ = EffectRemoved { id }.emit(&app);
    Ok(())
}
/// パネルで動かす HTML のエフェクトの、いまの中身。しまう前でも、すぐに動かせるように
#[tauri::command]
fn show_page(app: AppHandle, id: String, html: Html) {
    pages::put_draft(&app, id, html);
}
/// 固まった HTML のエフェクトを、プロセスごと終わらせる。name は、住所の「fx.」と「.localhost」の間
#[tauri::command]
async fn end_page(window: tauri::WebviewWindow, name: String) -> Result<u32, String> {
    pages::end(&window, &name)
}
/// 道具（three.js など）を取り込む。html があれば、そこに書いてあるもの。無ければ、いま読もうとして足りなかったもの
#[tauri::command]
async fn take_tools(html: Option<String>) -> Result<tools::Taken, String> {
    tauri::async_runtime::spawn_blocking(move || tools::take(html.as_deref())).await.map_err(|e| e.to_string())
}
/// 足りない道具を、覚え始める・やめる
#[tauri::command]
fn watch_tools(on: bool) {
    tools::watch(on);
}
/// 箱を道具箱に入れる。同じ番号のものは、入れ替える
#[tauri::command]
fn save_box(saved: State<Saved>, my_box: MyBox) -> Result<(), String> {
    let my_box = MyBox { version: MyBox::VERSION, ..my_box };
    shelf::save(&saved.dir, &my_box)?;
    shelf::put(&mut saved.boxes.lock().unwrap(), my_box);
    Ok(())
}
#[tauri::command]
fn remove_box(saved: State<Saved>, id: String) -> Result<(), String> {
    shelf::remove::<MyBox>(&saved.dir, &id)?;
    saved.boxes.lock().unwrap().retain(|b| b.id != id);
    Ok(())
}
/// エフェクトの一覧のフォルダを変えて、保存する
#[tauri::command]
fn set_folders(saved: State<Saved>, folders: Folders) -> Result<(), String> {
    let folders = folders.tidy();
    store::save(&saved.dir.join("folders.json"), &folders)?;
    *saved.folders.lock().unwrap() = folders;
    Ok(())
}
/// HTML を「ダウンロード」に置く。again なら、前に置いたものと入れ替える
#[tauri::command]
fn export_html(app: AppHandle, saved: State<Saved>, name: String, html: String, again: bool) -> Result<Exported, String> {
    let mut last = saved.exported.lock().unwrap();
    let path = match last.as_ref().filter(|_| again) {
        Some(path) => std::fs::write(path, html).map(|_| path.clone()).map_err(|e| e.to_string())?,
        None => export::write_new(&app.path().download_dir().map_err(|e| e.to_string())?, &name, "html", html.as_bytes())?,
    };
    let made = Exported::of(&path);
    *last = Some(path);
    Ok(made)
}
/// Unity の .shader を「ダウンロード」に置く（ADR 0033）。同じ名前があれば、上書きせずに番号を付ける
#[tauri::command]
fn export_shader(app: AppHandle, saved: State<Saved>, name: String, text: String) -> Result<Exported, String> {
    let path = export::write_new(&app.path().download_dir().map_err(|e| e.to_string())?, &name, "shader", text.as_bytes())?;
    let made = Exported::of(&path);
    *saved.exported.lock().unwrap() = Some(path);
    Ok(made)
}
/// Unity に入れる .unitypackage を「ダウンロード」に置く（ADR 0053）。data は base64
#[tauri::command]
fn export_unity(app: AppHandle, saved: State<Saved>, name: String, data: String) -> Result<Exported, String> {
    use base64::Engine;
    let data = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    let path = export::write_new(&app.path().download_dir().map_err(|e| e.to_string())?, &name, "unitypackage", &data)?;
    let made = Exported::of(&path);
    *saved.exported.lock().unwrap() = Some(path);
    Ok(made)
}
/// 連番画像を置くフォルダを、「ダウンロード」に作る。途中のものがあれば、それは置いたまま忘れる
#[tauri::command]
fn start_frames(app: AppHandle, saved: State<Saved>, name: String) -> Result<Exported, String> {
    let frames = Frames::start(&app.path().download_dir().map_err(|e| e.to_string())?, &name)?;
    let made = Exported::of(&frames.dir);
    *saved.exported.lock().unwrap() = Some(frames.dir.clone());
    *saved.frames.lock().unwrap() = Some(frames);
    Ok(made)
}
/// 連番画像のフォルダに、1つ置く。data は base64
#[tauri::command]
fn put_frames(saved: State<Saved>, part: FramePart, data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    match saved.frames.lock().unwrap().as_mut() {
        Some(f) => f.put(&part, &bytes),
        None => Err("書き出しが始まっていません".into()),
    }
}
/// 連番画像を置き終えた。keep でなければ（途中でやめた）、置いたものを消す
#[tauri::command]
fn end_frames(saved: State<Saved>, keep: bool) {
    let Some(f) = saved.frames.lock().unwrap().take() else { return };
    if !keep {
        f.throw_away();
        *saved.exported.lock().unwrap() = None;
    }
}
/// 前に置いたものを開く。どのファイルかは画面から受け取らないので、ほかのものは開けない
#[tauri::command]
fn open_exported(saved: State<Saved>, how: OpenHow) -> Result<(), String> {
    match saved.exported.lock().unwrap().as_ref() {
        Some(path) => export::open(path, how),
        None => Err("まだ書き出していません".into()),
    }
}
#[tauri::command]
fn set_settings(app: AppHandle, saved: State<Saved>, settings: Settings) -> Result<Settings, String> {
    let settings = Settings { version: Settings::VERSION, ..settings };
    store::save(&saved.dir.join("settings.json"), &settings)?;
    hook::set_toggle_key(settings.toggle_key);
    sound::choose(settings.mic.clone());
    sound::allow(settings.hear_pc, settings.hear_mic);
    let before = std::mem::replace(&mut *saved.settings.lock().unwrap(), settings.clone());
    guard::allow_camera(settings.see_camera);
    let camera = CameraChosen::of(&settings);
    if camera != CameraChosen::of(&before) {
        let _ = camera.emit(&app);
    }
    if before.screen != settings.screen {
        fit::choose(settings.screen.clone());
    }
    Ok(settings)
}
#[tauri::command]
fn screens() -> Vec<fit::Screen> {
    fit::screens()
}
/// エンジンの強制オフのレバー。出ているものも消える。起動し直すと自動に戻る
#[tauri::command]
fn set_stopped(app: AppHandle, stopped: bool) {
    engine::update(&app, |e| e.stopped = stopped);
    if stopped {
        let _ = ClearAll {}.emit(&app);
    }
}
#[tauri::command]
fn set_busy(app: AppHandle, busy: Busy) {
    engine::update(&app, |e| e.busy = busy);
}
#[tauri::command]
fn panel_act(app: AppHandle, saved: State<Saved>, act: PanelAct) {
    let Some(w) = panel::window(&app) else { return };
    match act {
        PanelAct::Hide => panel::hide(&app),
        PanelAct::Close => app.exit(0),
        PanelAct::ToggleFullScreen => {
            let full = !w.is_fullscreen().unwrap_or(false);
            let _ = w.set_fullscreen(full);
            let mut s = saved.settings.lock().unwrap();
            s.full_screen = full;
            let _ = store::save(&saved.dir.join("settings.json"), &*s);
            let _ = FullScreenChanged { full }.emit(&app);
        }
    }
}
/// パネルから、画面に出してみる。code は、叩いたキーの名前（ボタンなら panel）
#[tauri::command]
fn try_out(app: AppHandle, effects: Vec<String>, down: bool, code: String) {
    if !engine::look(|e| e.stopped) {
        play(&app, &code, down, effects, now_ms());
    }
}
/// 出してみたものを、すぐに消す
#[tauri::command]
fn take_down(app: AppHandle, effects: Vec<String>) {
    let _ = TakeDown { effects }.emit(&app);
}

#[derive(Serialize, Type)]
struct OverlayStart {
    /// いまのセットで使うもの
    effects: Vec<String>,
    /// 使う人が作ったもの
    mine: Vec<Effect>,
    camera: CameraChosen,
    perf: bool,
    /// 画面を変えるエフェクトだけを出す窓か。違えば、ほかのエフェクトだけを出す（ADR 0058 判断3）
    glass: bool,
}
#[tauri::command]
fn start_overlay(window: tauri::WebviewWindow, saved: State<Saved>) -> OverlayStart {
    OVERLAY.store(true, Relaxed);
    let effects = saved.board.lock().unwrap().effects();
    let mine = saved.effects.lock().unwrap().clone();
    OverlayStart { effects, mine, camera: CameraChosen::of(&saved.settings.lock().unwrap()), perf: saved.perf.is_some(), glass: window.label() == "glass" }
}
static MOVING: AtomicBool = AtomicBool::new(false);
/// 透明な画面が開いたか
static OVERLAY: AtomicBool = AtomicBool::new(false);
/// 透明な画面の2枚に、いま出ているもの
static SHOWN: Mutex<[Vec<String>; 2]> = Mutex::new([vec![], vec![]]);
/// 透明な画面に、いま出ているもの。何か出ている間だけ、マウスの場所を知らせる
#[tauri::command]
fn set_on_screen(window: tauri::WebviewWindow, app: AppHandle, effects: Vec<String>) {
    let mut shown = SHOWN.lock().unwrap();
    shown[(window.label() == "glass") as usize] = effects;
    let effects = shown.concat();
    MOVING.store(!effects.is_empty(), Relaxed);
    let _ = OnScreen { effects }.emit(&app);
}
/// 出ているエフェクトが使う、マウスの操作。どれかを使っている間は、変わらなくても1秒ごとに言ってくる
#[tauri::command]
fn catch_mouse(window: tauri::WebviewWindow, saved: State<Saved>, catches: click::Catches) {
    if click::want(asks::who(window.label()), catches) {
        saved.note(&serde_json::json!({ "catch": catches }));
    }
}
/// 出ているエフェクトが、開いているウィンドウの場所を使うか。使っている間は、変わらなくても1秒ごとに言ってくる
#[tauri::command]
fn watch_windows(window: tauri::WebviewWindow, on: bool) {
    windows_seen::want(asks::who(window.label()), on);
}
/// 出ているエフェクトが、画面の絵を使うか。使っている間は、変わらなくても1秒ごとに言ってくる。絵は、箱の小窓へ直に渡す
#[tauri::command]
fn watch_desktop(on: bool) {
    desktop::want(on);
}
/// 出ているエフェクト（パネルなら、MONITOR で見せているもの）が、音を使うか。使っている間は、変わらなくても1秒ごとに言ってくる。
/// 使う人が許していなければ、聞かない
#[tauri::command]
fn hear_sound(window: tauri::WebviewWindow, pc: bool, mic: bool) {
    sound::want(asks::who(window.label()), pc, mic);
}
/// つながっているマイクの名前。音は聞かない
#[tauri::command]
async fn microphones() -> Result<Vec<sound::Mic>, String> {
    tauri::async_runtime::spawn_blocking(sound::mics).await.map_err(|e| e.to_string())?
}
fn start_mouse(app: AppHandle) {
    std::thread::spawn(move || {
        let (mut last, mut grab) = (None, windows_seen::Grab::default());
        loop {
            let moving = MOVING.load(Relaxed);
            std::thread::sleep(Duration::from_millis(if moving { 8 } else { 40 }));
            let (mouse, held, wheel) = (fit::mouse(), click::held(), click::turned());
            if !moving {
                last = None;
                continue;
            }
            let grabbed = windows_seen::wanted() && grab.step(hook::mouse_down(), || windows_seen::on_bar(fit::cursor()));
            let inside = mouse.iter().all(|v| (0.0..1.0).contains(v));
            let touch = if inside && !(grabbed && held == 1) { held } else { 0 };
            // 出たときに置いてあっただけのマウスは、動かすか押すまで、触ったことにしない
            if last.replace((mouse, touch)).is_some_and(|l| l != (mouse, touch) || wheel != 0.0) {
                let _ = MouseMoved { mouse, touch, wheel }.emit(&app);
            }
        }
    });
}
#[tauri::command]
fn report_problem(app: AppHandle, saved: State<Saved>, problem: Problem) {
    saved.note(&serde_json::json!({ "problem": &problem }));
    let _ = problem.emit(&app);
}
/// 速さの記録（--perf のときだけ残る）
#[tauri::command]
fn perf_note(saved: State<Saved>, line: String) {
    if let Ok(v) = serde_json::from_str(&line) {
        saved.note(&v);
    }
}

fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::new()
        .error_handling(tauri_specta::ErrorHandlingMode::Result)
        .disable_serde_phases()
        .commands(collect_commands![
            start_panel,
            open_link,
            engine_state,
            set_board,
            first_board,
            save_effect,
            remove_effect,
            show_page,
            end_page,
            take_tools,
            watch_tools,
            save_box,
            remove_box,
            set_folders,
            export_html,
            export_shader,
            export_unity,
            start_frames,
            put_frames,
            end_frames,
            open_exported,
            set_settings,
            screens,
            set_stopped,
            set_busy,
            panel_act,
            try_out,
            take_down,
            start_overlay,
            set_on_screen,
            catch_mouse,
            watch_windows,
            watch_desktop,
            hear_sound,
            microphones,
            report_problem,
            perf_note
        ])
        .events(collect_events![KeyHit, MouseMoved, WindowsMoved, SoundHeard, SoundTrouble, CameraChosen, Prepare, EffectSaved, EffectRemoved, ClearAll, TakeDown, OnScreen, Problem, FullScreenChanged, EngineState])
}

// ───── はじめ ─────

fn window<'a>(app: &'a tauri::App, name: &str, page: &str, args: &str, web: &Option<PathBuf>) -> WebviewWindowBuilder<'a, tauri::Wry, tauri::App> {
    let b = WebviewWindowBuilder::new(app, name, WebviewUrl::App(page.into())).additional_browser_args(args);
    match web {
        Some(d) => b.data_directory(d.clone()),
        None => b,
    }
}
/// 透明な画面。クリックは下のアプリに通す。録画や配信にも映る（ADR 0017 判断1）。
/// 画面を変えるエフェクトだけは、もう1枚（glass）に出す。そちらは、撮っている間に録画に映らなくなる（ADR 0058 判断3）
fn open_overlay(app: &tauri::App, args: &str, web: &Option<PathBuf>, glass: bool) -> Result<(), Box<dyn std::error::Error>> {
    let (name, page, title) = if glass { ("glass", "overlay.html?glass", "ScenePlus+ 画面を変える画面") } else { ("overlay", "overlay.html", "ScenePlus+ 透明な画面") };
    let w = window(app, name, page, args, web)
        .title(title)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false) // 手前のアプリから、入力を奪わない
        .focused(false)
        .visible(false)
        .build()?;
    w.with_webview(move |w| {
        if glass {
            let _ = desktop::attach(&w);
        }
        guard::guard(w, false)
    })?;
    w.set_ignore_cursor_events(true)?;
    fit::add(windows::Win32::Foundation::HWND(w.hwnd()?.0 as _));
    Ok(w.show()?)
}
fn open_panel(app: &tauri::App, args: &str, web: &Option<PathBuf>, full: bool, focus: bool) -> Result<isize, Box<dyn std::error::Error>> {
    let w = window(app, "panel", "index.html", args, web)
        .title("ScenePlus+")
        .inner_size(1180.0, 780.0)
        .min_inner_size(860.0, 600.0)
        .center()
        .fullscreen(full)
        .theme(Some(tauri::Theme::Dark))
        .background_color(tauri::window::Color(5, 6, 8, 255))
        .disable_drag_drop_handler() // 付けたままだと、画面の中の引っぱる操作が動かない
        .focused(focus)
        .build()?;
    w.with_webview(|w| {
        let mut pid = 0;
        if unsafe { w.controller().CoreWebView2().and_then(|v| v.BrowserProcessId(&mut pid)) }.is_ok() {
            click::set_browser(pid);
        }
        guard::guard(w, true)
    })?;
    Ok(w.hwnd()?.0 as isize)
}

fn start(app: &mut tauri::App, specta: &tauri_specta::Builder<tauri::Wry>, args: &str, demo: Option<PathBuf>) -> Result<(), Box<dyn std::error::Error>> {
    specta.mount_events(app)?;
    let is_demo = demo.is_some();
    // 自動の確認は、ふだん使っているものとぶつからないように、WebView のデータも分ける
    let web = demo.as_ref().map(|d| d.join("webview"));
    let h = app.handle().clone();
    let dir = match demo {
        Some(d) => d,
        None => app.path().app_data_dir()?,
    };
    let board = store::load::<Board>(&dir.join("keys.json")).tidy();
    let settings: Settings = store::load(&dir.join("settings.json"));
    let (effects, boxes) = (shelf::load_all(&dir), shelf::load_all(&dir));
    tools::open(&dir);
    let folders = store::load::<Folders>(&dir.join("folders.json")).tidy();
    let mut perf = None;
    if is_demo || std::env::args().any(|a| a == "--perf") {
        std::fs::create_dir_all(dir.join("perf"))?;
        perf = Some(Mutex::new(std::fs::File::create(dir.join(format!("perf/perf-{}.jsonl", now_ms() as u64)))?));
    }
    hook::set_board(&board);
    hook::set_toggle_key(settings.toggle_key);
    sound::choose(settings.mic.clone());
    sound::allow(settings.hear_pc, settings.hear_mic);
    guard::allow_camera(settings.see_camera);
    let (screen, full) = (settings.screen.clone(), settings.full_screen);
    app.manage(Saved { dir, board: Mutex::new(board), settings: Mutex::new(settings), effects: Mutex::new(effects), boxes: Mutex::new(boxes), folders: Mutex::new(folders), exported: Mutex::new(None), frames: Mutex::new(None), perf });

    open_overlay(app, args, &web, false)?;
    open_overlay(app, args, &web, true)?;
    fit::start(screen);
    let panel = open_panel(app, args, &web, full, !is_demo)?;
    start_mouse(h.clone());
    let to = h.clone();
    windows_seen::start(move |rects| {
        let _ = WindowsMoved { rects }.emit(&to);
    });
    let to = h.clone();
    sound::start(move |heard| {
        let _ = match heard {
            sound::Heard::Levels { mic, levels } => SoundHeard { mic, levels }.emit(&to),
            sound::Heard::Trouble { mic, text } => SoundTrouble { mic, text }.emit(&to),
        };
    });
    desktop::start(h.clone());
    focus::start(h.clone(), panel);
    if is_demo {
        run_demo(h);
    } else {
        hook::start(h);
        click::start();
    }
    Ok(())
}

fn main() {
    let specta = specta_builder();
    let mode = arg(1).unwrap_or_default();
    if mode == "bindings" {
        let ts = specta_typescript::Typescript::default().header("// tauri-specta が作った。手で直さない（npm run bindings）\n");
        specta.export(ts, arg(2).expect("書き出す先")).expect("bindings");
        return;
    }
    if tauri::webview_version().is_err() {
        no_webview();
    }
    let demo = (mode == "demo").then(|| PathBuf::from(arg(2).expect("記録を置くフォルダ")));
    let is_demo = demo.is_some();
    let args = guard::browser_args();
    let invoke = specta.invoke_handler();
    let mut builder = tauri::Builder::default();
    if !is_demo {
        // 2つ動くと、キーを取り合う。2つめを起動したら、初めの窓を手前に出す
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| panel::show(app)));
    }
    builder
        // Tauri（tao）がキーを直接受け取る登録を外す。登録があると、自分の窓が手前にある間、キーのフックが呼ばれない
        .device_event_filter(tauri::DeviceEventFilter::Always)
        .register_uri_scheme_protocol("fx", |c, req| guard::fx_page(c.app_handle(), req.uri().host().unwrap_or("")))
        .invoke_handler(invoke)
        .setup(move |app| start(app, &specta, &args, demo).or_else(|e| fatal(&e.to_string())))
        .on_window_event(|w, e| {
            // パネルを閉じたら、全部終わる（ADR 0017 判断2）
            if w.label() == "panel" && matches!(e, tauri::WindowEvent::Destroyed) {
                w.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| fatal(&e.to_string()));
}
/// 画面を出す部品（WebView2）が無い PC。Windows 11 には初めからあり、インストーラーなら自動で入る。ZIP で使うと、無いことがある
fn no_webview() -> ! {
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDOK, MB_ICONINFORMATION, MB_OKCANCEL};
    let text = w!("ScenePlus+ を動かすには、Microsoft の「WebView2 ランタイム」が要ります。この PC には、まだ入っていません。\n\n「OK」を押すと、Microsoft のページが開きます。「エバーグリーン ブートストラップ」をダウンロードして入れてから、もう一度 ScenePlus+ を開いてください。");
    if unsafe { MessageBoxW(None, text, w!("ScenePlus+"), MB_ICONINFORMATION | MB_OKCANCEL) } == IDOK {
        let _ = export::visit(Link::WebView2);
    }
    std::process::exit(1)
}
/// 起動できないとき、黙って消えずに、理由を出して終わる
pub fn fatal(why: &str) -> ! {
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR};
    eprintln!("{why}");
    let text = HSTRING::from(format!("ScenePlus+ を起動できませんでした。\n少し待ってから、もう一度開いてください。\n\n{why}"));
    unsafe {
        MessageBoxW(None, &text, &HSTRING::from("ScenePlus+"), MB_ICONERROR);
    }
    std::process::exit(1)
}

/// 自動の確認。初めの割り当ての素材を1つずつ出したあと、続けて叩く。結果は perf/ に残る。
/// 記録は消えたときに残るので、秒数で切らずに、全部消えるまで待つ（GPU の無い PC では、消えるまでが長い）
fn run_demo(app: AppHandle) {
    std::thread::spawn(move || {
        let sleep = |ms| std::thread::sleep(Duration::from_millis(ms));
        // 長くても60秒
        let until = |done: fn() -> bool| (0..600).any(|_| done() || { sleep(100); false });
        let gone = || !MOVING.load(Relaxed);
        let hit = |e: &str, ms| {
            play(&app, e, true, vec![e.into()], now_ms());
            sleep(ms);
            play(&app, e, false, vec![e.into()], now_ms());
        };
        if arg(3).as_deref() == Some("wait") {
            sleep(120_000);
            return app.exit(0);
        }
        until(|| OVERLAY.load(Relaxed));
        sleep(3000);
        let effects = Board::default().effects();
        for e in &effects {
            hit(e, 600);
            sleep(400);
        }
        sleep(4000);
        until(gone);
        for i in 0..30 {
            hit(&effects[i % effects.len()], 40);
            sleep(60);
        }
        sleep(4500);
        until(gone);
        sleep(500);
        app.exit(0);
    });
}
