// HTML をまるごとエフェクトにしたものの、ページを渡す（ADR 0012 判断3・4）。1つずつ別の住所にして、プロセスも分ける：
// http://fx.o-<番号>.localhost/ … 透明な画面 / fx.p-<番号> … パネルの MONITOR / fx.s-<番号> … 小さな絵を作るときと、道具を調べるとき
use crate::effects::{Effect, Html};
use crate::tools;
use std::collections::BTreeMap;
use std::sync::{Mutex, OnceLock};
use tauri::{Manager, WebviewWindow};
use webview2_com::GetProcessExtendedInfosCompletedHandler;
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
use windows_core::{Interface, BOOL, PWSTR};

/// パネルで作っている途中の、まだしまっていない中身
static DRAFTS: Mutex<BTreeMap<String, Html>> = Mutex::new(BTreeMap::new());

fn saved(app: &tauri::AppHandle, id: &str) -> Option<Html> {
    let saved = app.try_state::<crate::Saved>()?;
    let effects = saved.effects.lock().unwrap();
    effects.iter().find(|e: &&Effect| e.id == id)?.html.clone()
}
pub fn put_draft(app: &tauri::AppHandle, id: String, html: Html) {
    let mut drafts = DRAFTS.lock().unwrap();
    if saved(app, &id).as_ref() == Some(&html) {
        drafts.remove(&id);
    } else {
        drafts.insert(id, html);
    }
}
pub fn forget(id: &str) {
    DRAFTS.lock().unwrap().remove(id);
}
/// できること。外は、道具の置き場所だけ。それも、本体がしまってある分を渡すだけで、外へは出ない（guard.rs）
pub fn csp() -> &'static str {
    static CSP: OnceLock<String> = OnceLock::new();
    CSP.get_or_init(|| include_str!("../../engine/page-csp.txt").trim().replace("{{TOOLS}}", &tools::places()))
}
/// 渡すページ。貼った HTML は1文字も直さず、前に、橋渡しのコード（engine/bridge.ts）だけを足す。行の番号がずれないように、改行は入れない
pub fn page(app: &tauri::AppHandle, name: &str) -> Option<Vec<u8>> {
    let (kind, id) = name.split_once('-')?;
    let html = match kind {
        "o" => saved(app, id)?,
        "p" | "s" => DRAFTS.lock().unwrap().get(id).cloned().or_else(|| saved(app, id))?,
        _ => return None,
    };
    let bridge = app.asset_resolver().get("bridge.js".into())?;
    let clear = if html.clear { include_str!("../../engine/page-clear.html").trim() } else { "" };
    Some([b"<!DOCTYPE html><meta charset=utf-8><script>", bridge.bytes.as_slice(), b"</script>", clear.as_bytes(), html.text.as_bytes()].concat())
}

/// プロセスと、その中で動いているページの住所
fn processes(win: &WebviewWindow) -> Result<Vec<(i32, Vec<String>)>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    win.with_webview(move |w| {
        let ask = || unsafe {
            let env: ICoreWebView2Environment13 = w.environment().cast()?;
            let handler = GetProcessExtendedInfosCompletedHandler::create(Box::new(move |_, list| {
                let mut out = vec![];
                if let Some(list) = list {
                    let mut n = 0;
                    list.Count(&mut n)?;
                    for i in 0..n {
                        let x = list.GetValueAtIndex(i)?;
                        let mut pid = 0;
                        x.ProcessInfo()?.ProcessId(&mut pid)?;
                        let mut frames = vec![];
                        // 一覧は、読み終わるまで持っておく（先に手放すと、GetCurrent で落ちる）
                        let all = x.AssociatedFrameInfos();
                        if let Some(it) = all.as_ref().ok().and_then(|f| f.GetIterator().ok()) {
                            let mut has = BOOL(0);
                            it.HasCurrent(&mut has)?;
                            while has.as_bool() {
                                let mut s = PWSTR::null();
                                it.GetCurrent()?.Source(&mut s)?;
                                if !s.is_null() {
                                    frames.push(webview2_com::take_pwstr(s));
                                }
                                it.MoveNext(&mut has)?;
                            }
                        }
                        out.push((pid, frames));
                    }
                }
                let _ = tx.send(out);
                Ok(())
            }));
            env.GetProcessExtendedInfos(&handler)
        };
        if let Err(e) = ask() {
            eprintln!("プロセスの一覧を読めません: {e}");
        }
    })
    .map_err(|e| e.to_string())?;
    rx.recv_timeout(std::time::Duration::from_secs(5)).map_err(|e| e.to_string())
}
/// 固まったページのプロセスを終わらせる。ほかのページも入っているプロセスなら、何もしない
pub fn end(win: &WebviewWindow, name: &str) -> Result<u32, String> {
    let ok = name.split_once('-').is_some_and(|(k, id)| ["o", "p", "s"].contains(&k) && id.starts_with("my-") && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'));
    if !ok {
        return Err(format!("ページの名前が違います: {name}"));
    }
    let home = format!("http://fx.{name}.localhost/");
    let mut n = 0;
    for (pid, frames) in processes(win)? {
        if frames.is_empty() || !frames.iter().all(|f| f.starts_with(&home)) {
            continue;
        }
        unsafe {
            let h = OpenProcess(PROCESS_TERMINATE, false, pid as u32).map_err(|e| e.to_string())?;
            let r = TerminateProcess(h, 1);
            let _ = CloseHandle(h);
            r.map_err(|e| e.to_string())?;
        }
        n += 1;
    }
    Ok(n)
}
