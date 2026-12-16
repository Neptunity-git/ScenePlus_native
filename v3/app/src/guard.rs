// エフェクトが外へ何も送れないようにする守り（ADR 0012 判断4・ADR 0015・ADR 0016 判断5）。
// WebView2 から外への通信は、相手がどこでも、全部断る。
use std::io::{Read, Write};
use std::net::TcpListener;
use std::time::Duration;
use tauri::http::Response;
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use webview2_com::{take_pwstr, WebResourceRequestedEventHandler};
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
    ]
    .join(" ")
}
fn set(w: tauri::webview::PlatformWebview) -> windows_core::Result<()> {
    unsafe {
        let env = w.environment();
        let view: ICoreWebView2_22 = w.controller().CoreWebView2()?.cast()?;
        let js = "for (const k of Object.getOwnPropertyNames(window)) if (/^(webkit)?RTC/.test(k)) delete window[k];";
        view.AddScriptToExecuteOnDocumentCreated(&HSTRING::from(js), None)?;
        view.AddWebResourceRequestedFilterWithRequestSourceKinds(
            &HSTRING::from("https://*"),
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
        )?;
        let refuse = WebResourceRequestedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let mut s = PWSTR::null();
            a.Request()?.Uri(&mut s)?;
            if !take_pwstr(s).starts_with("https://") {
                return Ok(());
            }
            a.SetResponse(&env.CreateWebResourceResponse(None, 404, &HSTRING::from("Not Found"), &HSTRING::new())?)
        }));
        let mut token = 0;
        view.add_WebResourceRequested(&refuse, &mut token)
    }
}
/// https の頼みは全部 404 にし、WebRTC を取り除く
pub fn guard(w: tauri::webview::PlatformWebview) {
    // 守りを付けられないまま、使う人のコードを動かさない（WebView2 が古すぎるとき）
    if let Err(e) = set(w) {
        eprintln!("守りを付けられません: {e}");
        std::process::exit(3);
    }
}

/// エフェクトの中でできること。外の相手を1つも書かない
const CSP: &str = include_str!("../../engine/csp.txt");
/// 隔離した小窓のページ。いまは、箱専用の1枚だけ（http://fx.boxes.localhost/）
pub fn fx_page(app: &tauri::AppHandle, host: &str) -> Response<Vec<u8>> {
    let known = host.trim_end_matches(".localhost").trim_start_matches("fx.") == "boxes";
    let code = known.then(|| app.asset_resolver().get("boxes.js".into())).flatten();
    let page = code.map(|a| [b"<!DOCTYPE html><meta charset=utf-8><body><script>", a.bytes.as_slice(), b"</script>"].concat());
    Response::builder()
        .status(if page.is_some() { 200 } else { 404 })
        .header("content-type", "text/html; charset=utf-8")
        .header("cache-control", "no-store")
        .header("content-security-policy", CSP)
        .body(page.unwrap_or_default())
        .expect("response")
}
