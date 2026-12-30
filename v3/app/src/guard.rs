// エフェクトが外へ何も送れないようにする守り（ADR 0012 判断4・ADR 0015・ADR 0016 判断5）。
// WebView2 から外への通信は、相手がどこでも、全部断る。
use crate::{pages, tools};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::Duration;
use tauri::http::Response;
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use webview2_com::{take_pwstr, PermissionRequestedEventHandler, WebResourceRequestedEventHandler};
use windows::Win32::UI::Shell::SHCreateMemStream;
use windows_core::{Interface, HSTRING, PWSTR};

/// 断り役の口の番号。いつも同じにする：起動の設定が前と違うと、閉じた直後に残っている WebView2 とぶつかって、開き直せない
const PORT: u16 = 47821;
/// 来たものを全部断るだけの中継役。どこへも取り次がない。口を使えなくても、相手がいないだけで、やはり外へは出ない
fn start_refuser() {
    let Ok(door) = TcpListener::bind(("127.0.0.1", PORT)) else { return };
    std::thread::spawn(move || {
        for mut c in door.incoming().flatten() {
            std::thread::spawn(move || {
                let _ = c.set_read_timeout(Some(Duration::from_secs(5)));
                let _ = c.read(&mut [0u8; 4096]);
                let _ = c.write_all(b"HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
            });
        }
    });
}
/// WebView2 を起動するときの設定
pub fn browser_args() -> String {
    start_refuser();
    [
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection".to_string(),
        "--host-resolver-rules=\"MAP * ~NOTFOUND, EXCLUDE 127.0.0.1\"".into(),
        format!("--proxy-server=\"http://127.0.0.1:{PORT}\""),
        "--proxy-bypass-list=\"<-loopback>\"".into(),
        "--webrtc-ip-handling-policy=disable_non_proxied_udp".into(),
        // キーは本体が受け取るので、ブラウザは「まだ触られていない」と思い、HTML のエフェクトの音を止めてしまう
        "--autoplay-policy=no-user-gesture-required".into(),
    ]
    .join(" ")
}
/// 使う人が、カメラを許したか（ADR 0057）
static CAMERA: AtomicBool = AtomicBool::new(false);
pub fn allow_camera(ok: bool) {
    CAMERA.store(ok, Relaxed);
}
/// カメラを開いてよい頼みか。アプリ自身のページからだけ。使う人のコードが動く小窓（fx.…）からは、許してあっても断る
fn may_see(url: &str, ok: bool) -> bool {
    ok && (url == "http://tauri.localhost" || url.starts_with("http://tauri.localhost/"))
}
/// カメラとマイクの頼みに、ブラウザの「許可しますか」を出さずに答える。透明な画面では、出ても押せないため。
/// 答えを WebView2 に覚えさせない：設定でやめたら、次からは必ず断る
fn answer(a: &ICoreWebView2PermissionRequestedEventArgs) -> windows_core::Result<()> {
    unsafe {
        let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
        a.PermissionKind(&mut kind)?;
        if kind != COREWEBVIEW2_PERMISSION_KIND_CAMERA && kind != COREWEBVIEW2_PERMISSION_KIND_MICROPHONE {
            return Ok(());
        }
        let mut s = PWSTR::null();
        a.Uri(&mut s)?;
        let ok = kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA && may_see(&take_pwstr(s), CAMERA.load(Relaxed));
        a.SetState(if ok { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
        a.cast::<ICoreWebView2PermissionRequestedEventArgs3>()?.SetSavesInProfile(false)
    }
}
fn set(w: tauri::webview::PlatformWebview, note: bool) -> windows_core::Result<()> {
    unsafe {
        let env = w.environment();
        let view: ICoreWebView2_22 = w.controller().CoreWebView2()?.cast()?;
        let js = "for (const k of Object.getOwnPropertyNames(window)) if (/^(webkit)?RTC/.test(k)) delete window[k];";
        view.AddScriptToExecuteOnDocumentCreated(&HSTRING::from(js), None)?;
        let mut token = 0;
        view.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(|_, a| a.map_or(Ok(()), |a| answer(&a)))), &mut token)?;
        view.AddWebResourceRequestedFilterWithRequestSourceKinds(
            &HSTRING::from("https://*"),
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
        )?;
        let refuse = WebResourceRequestedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let mut s = PWSTR::null();
            a.Request()?.Uri(&mut s)?;
            let url = take_pwstr(s);
            if !url.starts_with("https://") {
                return Ok(());
            }
            let r = match tools::find(&url) {
                Some((body, kind)) => {
                    let head = format!("content-type: {kind}\r\naccess-control-allow-origin: *\r\ncache-control: no-store");
                    env.CreateWebResourceResponse(SHCreateMemStream(Some(&body)).as_ref(), 200, &HSTRING::from("OK"), &HSTRING::from(head))?
                }
                None => {
                    if note {
                        tools::miss(&url);
                    }
                    env.CreateWebResourceResponse(None, 404, &HSTRING::from("Not Found"), &HSTRING::from("cache-control: no-store"))?
                }
            };
            a.SetResponse(&r)
        }));
        view.add_WebResourceRequested(&refuse, &mut token)
    }
}
/// https の頼みは、しまってある道具なら渡し、ほかは全部 404 にする。どちらも、外へは出ない。WebRTC は取り除く。
/// note：足りなかった道具を覚えておく（パネルだけ。取り込むのは、HTML を貼ったとき）
pub fn guard(w: tauri::webview::PlatformWebview, note: bool) {
    // 守りを付けられないまま、使う人のコードを動かさない（WebView2 が古すぎるとき）
    if let Err(e) = set(w, note) {
        crate::fatal(&format!("Microsoft Edge（WebView2）が古いようです。Windows Update で新しくしてください（{e}）"));
    }
}

/// エフェクトの中でできること。外の相手を1つも書かない
const CSP: &str = include_str!("../../engine/csp.txt");
/// 隔離した小窓のページ。箱専用の1枚（http://fx.boxes.localhost/）と、HTML のエフェクト1つずつ（pages.rs）
pub fn fx_page(app: &tauri::AppHandle, host: &str) -> Response<Vec<u8>> {
    let name = host.trim_end_matches(".localhost").trim_start_matches("fx.");
    let (page, csp) = if name == "boxes" {
        let code = app.asset_resolver().get("boxes.js".into());
        (code.map(|a| [b"<!DOCTYPE html><meta charset=utf-8><body><script>", a.bytes.as_slice(), b"</script>"].concat()), CSP)
    } else {
        (pages::page(app, name), pages::csp())
    };
    Response::builder()
        .status(if page.is_some() { 200 } else { 404 })
        .header("content-type", "text/html; charset=utf-8")
        .header("cache-control", "no-store")
        .header("content-security-policy", csp)
        .body(page.unwrap_or_default())
        .expect("response")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_our_own_pages_may_see() {
        assert!(may_see("http://tauri.localhost/", true));
        assert!(!may_see("http://tauri.localhost/", false), "許すまでは断る");
        for url in ["http://fx.boxes.localhost/", "http://fx.o-my-1.localhost/", "http://tauri.localhost.example/", "null", ""] {
            assert!(!may_see(url, true), "{url}");
        }
    }
}
