// HTML のエフェクトが使う道具（three.js・字など）の取り込み（ADR 0013 判断4・0016 判断6）。
// エフェクト自身は、外と通信しない。HTML を貼ったときに、本体が決まった置き場所から取ってきて tools/ にしまい、読もうとされたら、しまってある分を渡す。
use crate::store::{self, Saved};
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Url;
use windows::core::HSTRING;
use windows::Foundation::Uri;
use windows::Storage::Streams::DataReader;
use windows::Web::Http::Filters::{HttpBaseProtocolFilter, HttpCacheReadBehavior, HttpCacheWriteBehavior, HttpCookieUsageBehavior};
use windows::Web::Http::{HttpClient, HttpCompletionOption};

/// 道具の置き場所。ここにあるものだけを取り込む。転送先も、この中だけ
const PLACES: [&str; 6] = ["cdn.jsdelivr.net", "cdnjs.cloudflare.com", "unpkg.com", "esm.sh", "fonts.googleapis.com", "fonts.gstatic.com"];
/// 1回に取り込む数・1つの大きさ・1つを待つ時間
const MAX_FILES: usize = 200;
const MAX_SIZE: u64 = 20_000_000;
const PATIENCE: Duration = Duration::from_secs(20);
/// 字の CSS は、字の形のファイルを、文字の範囲ごとに100以上に分けて並べていることがある。多いときは、使われた分だけを、あとから取り込む
const MANY: usize = 12;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Tool {
    url: String,
    /// tools/ の中のファイルの名前
    file: String,
    kind: String,
}
#[derive(Serialize, Deserialize, Default, Debug)]
struct Tools {
    version: u32,
    list: Vec<Tool>,
}
impl Saved for Tools {}
struct Shelf {
    dir: PathBuf,
    tools: Tools,
}
static SHELF: Mutex<Option<Shelf>> = Mutex::new(None);
/// 読もうとしたのに、しまっていなかったもの。None なら、覚えない（取り込むのは、貼ったときだけ）
static MISSING: Mutex<Option<BTreeSet<String>>> = Mutex::new(None);

pub fn open(dir: &Path) {
    let dir = dir.join("tools");
    let tools = store::load(&dir.join("list.json"));
    *SHELF.lock().unwrap() = Some(Shelf { dir, tools });
}
/// CSP に書く、道具の置き場所
pub fn places() -> String {
    PLACES.map(|p| format!("https://{p}")).join(" ")
}
fn allowed(u: &Url) -> bool {
    u.scheme() == "https" && u.port().is_none() && u.username().is_empty() && u.host_str().is_some_and(|h| PLACES.contains(&h))
}
/// しまってあるもの。中身と、その種類
pub fn find(url: &str) -> Option<(Vec<u8>, String)> {
    let shelf = SHELF.lock().unwrap();
    let s = shelf.as_ref()?;
    let t = s.tools.list.iter().find(|t| t.url == url)?;
    Some((std::fs::read(s.dir.join(&t.file)).ok()?, t.kind.clone()))
}
fn known(url: &str) -> bool {
    SHELF.lock().unwrap().as_ref().is_some_and(|s| s.tools.list.iter().any(|t| t.url == url && s.dir.join(&t.file).exists()))
}
pub fn miss(url: &str) {
    if let Some(list) = MISSING.lock().unwrap().as_mut() {
        if list.len() < MAX_FILES {
            list.insert(url.into());
        }
    }
}
pub fn watch(on: bool) {
    *MISSING.lock().unwrap() = on.then(BTreeSet::new);
}
fn keep(url: &str, kind: String, body: &[u8]) -> Result<(), String> {
    let mut shelf = SHELF.lock().unwrap();
    let s = shelf.as_mut().ok_or("しまう場所がありません")?;
    std::fs::create_dir_all(&s.dir).map_err(|e| e.to_string())?;
    let next = s.tools.list.iter().filter_map(|t| t.file.parse::<u32>().ok()).max().unwrap_or(0) + 1;
    std::fs::write(s.dir.join(next.to_string()), body).map_err(|e| e.to_string())?;
    s.tools.version = Tools::VERSION;
    s.tools.list.retain(|t| t.url != url);
    s.tools.list.push(Tool { url: url.into(), file: next.to_string(), kind });
    store::save(&s.dir.join("list.json"), &s.tools)
}

// ───── 何を取りに行くかを、文字から読み取る ─────

/// HTML に書いてある、道具の住所
fn scan(html: &str) -> Vec<Url> {
    html.match_indices("https://")
        .filter_map(|(at, _)| {
            let rest = &html[at..];
            let end = rest.find(|c: char| c.is_whitespace() || "\"'`<>()\\{}".contains(c)).unwrap_or(rest.len()).min(2000);
            let u = Url::parse(&rest.get(..end)?.replace("&amp;", "&")).ok()?;
            // 「/」で終わるものは、importmap の置き場所の頭か、preconnect。ファイルではない
            (allowed(&u) && (!u.path().ends_with('/') || u.query().is_some())).then_some(u)
        })
        .collect()
}
/// key のすぐ後ろに引用符で書いてある文字を、全部取り出す
fn after<'a>(text: &'a str, key: &str, out: &mut Vec<&'a str>) {
    for (at, _) in text.match_indices(key) {
        if text[..at].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '$' || c == '.') {
            continue;
        }
        let rest = text[at + key.len()..].trim_start();
        let rest = rest.strip_prefix('(').map_or(rest, str::trim_start);
        let Some(q) = rest.chars().next().filter(|c| "\"'".contains(*c)) else { continue };
        if let Some(end) = rest[1..].find(|c| c == q || c == '\n').filter(|e| *e < 500) {
            out.push(&rest[1..=end]);
        }
    }
}
/// 道具がさらに読む部品
fn links(url: &Url, kind: &str, body: &[u8]) -> Vec<Url> {
    let Ok(text) = std::str::from_utf8(body) else { return vec![] };
    let mut found = vec![];
    let css = kind.contains("css") || url.path().ends_with(".css");
    if css {
        for (at, _) in text.match_indices("url(") {
            let rest = &text[at + 4..];
            if let Some(end) = rest.find(')').filter(|e| *e < 1000) {
                found.push(rest[..end].trim().trim_matches(|c| c == '"' || c == '\''));
            }
        }
        after(text, "@import", &mut found);
    } else if kind.contains("javascript") || kind.contains("ecmascript") {
        after(text, "from", &mut found);
        after(text, "import", &mut found);
        // 名前だけ（"three" など）は、HTML の importmap を見ないと、場所が分からない。動かしてみて、足りなければ取り込む
        found.retain(|s| ["./", "../", "/", "https://"].iter().any(|h| s.starts_with(h)));
    }
    let list: BTreeSet<Url> = found.iter().filter(|s| !s.starts_with("data:")).filter_map(|s| url.join(s).ok()).filter(allowed).collect();
    if css && list.len() > MANY { vec![] } else { list.into_iter().collect() }
}

// ───── 取りに行く ─────

#[derive(Serialize, Type, Clone, Debug, Default, PartialEq)]
pub struct Taken {
    /// 新しくしまったもの
    pub got: Vec<String>,
    pub failed: Vec<Failed>,
}
#[derive(Serialize, Type, Clone, Debug, PartialEq)]
pub struct Failed {
    pub url: String,
    pub why: String,
}
/// Windows の部品の、あとから済む仕事を待つ。Status の 0 は「まだ途中」
macro_rules! wait {
    ($op:expr, $until:expr) => {{
        let op = $op.map_err(|e| e.message())?;
        while op.Status().map_err(|e| e.message())?.0 == 0 {
            if Instant::now() > $until {
                let _ = op.Cancel();
                return Err("時間がかかりすぎたので、やめました".into());
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        op.GetResults().map_err(|_| "つながりませんでした".to_string())?
    }};
}
/// 取ってくる。別の住所へ飛ばされたときも、決まった置き場所の中だけ
fn get(url: &Url) -> Result<(Vec<u8>, String), String> {
    let until = Instant::now() + PATIENCE;
    let client = || -> windows::core::Result<HttpClient> {
        let f = HttpBaseProtocolFilter::new()?;
        f.SetAllowAutoRedirect(false)?;
        f.SetAllowUI(false)?;
        f.SetCookieUsageBehavior(HttpCookieUsageBehavior::NoCookies)?;
        f.CacheControl()?.SetReadBehavior(HttpCacheReadBehavior::NoCache)?;
        f.CacheControl()?.SetWriteBehavior(HttpCacheWriteBehavior::NoCache)?;
        let c = HttpClient::Create(&f)?;
        // ブラウザの形にする。Google Fonts は、これを見て、返す字の形を変える
        c.DefaultRequestHeaders()?.UserAgent()?.TryParseAdd(&HSTRING::from("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"))?;
        Ok(c)
    };
    let client = client().map_err(|e| e.message())?;
    let mut at = url.clone();
    for _ in 0..8 {
        if !allowed(&at) {
            return Err(format!("決まった置き場所の外（{}）へ飛ばされました", at.host_str().unwrap_or("?")));
        }
        let uri = Uri::CreateUri(&HSTRING::from(at.as_str())).map_err(|e| e.message())?;
        let r = wait!(client.GetWithOptionAsync(&uri, HttpCompletionOption::ResponseHeadersRead), until);
        let code = r.StatusCode().map_err(|e| e.message())?.0;
        if (300..400).contains(&code) {
            let to = r.Headers().and_then(|h| h.Location()).and_then(|u| u.ToString()).map_err(|_| "飛ばされた先が分かりません".to_string())?;
            at = at.join(&to.to_string()).map_err(|e| e.to_string())?;
            continue;
        }
        if code != 200 {
            return Err(if code == 404 { "見つかりません（404）".into() } else { format!("断られました（{code}）") });
        }
        let content = r.Content().map_err(|e| e.message())?;
        let head = content.Headers().map_err(|e| e.message())?;
        if head.ContentLength().and_then(|n| n.Value()).is_ok_and(|n| n > MAX_SIZE) {
            return Err("大きすぎます".into());
        }
        let kind = head.ContentType().and_then(|t| t.ToString()).map(|t| t.to_string()).unwrap_or_default();
        let buf = wait!(content.ReadAsBufferAsync(), until);
        let read = || -> windows::core::Result<Vec<u8>> {
            let mut v = vec![0; buf.Length()? as usize];
            DataReader::FromBuffer(&buf)?.ReadBytes(&mut v)?;
            Ok(v)
        };
        let body = read().map_err(|e| e.message())?;
        return if body.len() as u64 > MAX_SIZE { Err("大きすぎます".into()) } else { Ok((body, kind)) };
    }
    Err("何度も別の住所へ飛ばされました".into())
}
/// まだ無い道具を取り込む。html があれば、そこに書いてあるもの。無ければ、いま読もうとして足りなかったもの
pub fn take(html: Option<&str>) -> Taken {
    let mut next = match html {
        Some(h) => scan(h),
        None => MISSING.lock().unwrap().as_mut().map(std::mem::take).unwrap_or_default().iter().filter_map(|u| Url::parse(u).ok()).collect(),
    };
    let (mut seen, mut out) = (BTreeSet::new(), Taken::default());
    while !next.is_empty() {
        next.retain(|u| allowed(u) && !known(u.as_str()) && seen.len() < MAX_FILES && seen.insert(u.clone()));
        let mut found = vec![];
        for part in next.chunks(8) {
            let done: Vec<_> = std::thread::scope(|s| part.iter().map(|u| s.spawn(move || get(u))).collect::<Vec<_>>().into_iter().map(|t| t.join().unwrap_or_else(|_| Err("途中で止まりました".into()))).collect());
            for (u, r) in part.iter().zip(done) {
                match r.and_then(|(body, kind)| {
                    found.extend(links(u, &kind, &body));
                    keep(u.as_str(), kind, &body)
                }) {
                    Ok(()) => out.got.push(u.to_string()),
                    Err(why) => out.failed.push(Failed { url: u.to_string(), why }),
                }
            }
        }
        next = found;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn urls(list: Vec<Url>) -> Vec<String> {
        list.iter().map(|u| u.to_string()).collect()
    }
    #[test]
    fn finds_tools_in_html() {
        let html = r#"<link rel="preconnect" href="https://fonts.googleapis.com">
          <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@900&amp;display=swap" rel=stylesheet>
          <script src='https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.11.1/p5.min.js'></script>
          <script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js", "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/" } }</script>
          <script src="https://evil.example/x.js"></script><script src="https://cdn.jsdelivr.net.evil.example/x.js"></script><script src="https://a@unpkg.com:8443/x.js"></script>
          <script>import("https://esm.sh/react@19")</script>"#;
        assert_eq!(
            urls(scan(html)),
            [
                "https://fonts.googleapis.com/css2?family=Orbitron:wght@900&display=swap",
                "https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.11.1/p5.min.js",
                "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
                "https://esm.sh/react@19",
            ]
        );
    }
    #[test]
    fn follows_what_a_tool_reads() {
        let js = Url::parse("https://cdn.jsdelivr.net/npm/a@1/jsm/x/a.js").unwrap();
        let code = "import{B}from'three';import { C } from \"./c.js\";export*from\"/npm/d/+esm\";import '../e.js'; const f = () => import(\"./f.js\");\nx.from('./no.js'); platform = from; import \"https://evil.example/x.js\"";
        assert_eq!(
            urls(links(&js, "application/javascript; charset=utf-8", code.as_bytes())),
            ["https://cdn.jsdelivr.net/npm/a@1/jsm/e.js", "https://cdn.jsdelivr.net/npm/a@1/jsm/x/c.js", "https://cdn.jsdelivr.net/npm/a@1/jsm/x/f.js", "https://cdn.jsdelivr.net/npm/d/+esm"]
        );
        let css = Url::parse("https://fonts.googleapis.com/css2?family=A").unwrap();
        assert_eq!(urls(links(&css, "text/css", b"@font-face { src: url(https://fonts.gstatic.com/s/a.woff2) format('woff2') }")), ["https://fonts.gstatic.com/s/a.woff2"]);
        let many: String = (0..100).map(|i| format!("src: url(https://fonts.gstatic.com/s/{i}.woff2);")).collect();
        assert!(links(&css, "text/css", many.as_bytes()).is_empty(), "多いときは、使われた分だけを、あとから");
    }
    #[test]
    fn keeps_tools() {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-tools", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        open(&dir);
        let u = "https://unpkg.com/a.js";
        assert!(!known(u) && find(u).is_none());
        keep(u, "text/javascript".into(), b"1").unwrap();
        keep("https://unpkg.com/b.js", "text/javascript".into(), b"2").unwrap();
        keep(u, "text/javascript".into(), b"3").unwrap();
        open(&dir);
        assert_eq!(find(u), Some((b"3".to_vec(), "text/javascript".into())));
        assert_eq!(find("https://unpkg.com/b.js").unwrap().0, b"2");
        miss(u);
        assert!(MISSING.lock().unwrap().is_none(), "見ていない間は、覚えない");
    }
    /// 本物のネットから取る。ふだんは動かさない：cargo test -- --ignored takes_real_tools --nocapture
    #[test]
    #[ignore]
    fn takes_real_tools() {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-real-tools", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        open(&dir);
        for h in ["https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/UnrealBloomPass.js", "https://unpkg.com/three@0.170.0", "https://esm.sh/canvas-confetti@1.9.3", "https://fonts.googleapis.com/css2?family=Orbitron:wght@900", "https://cdnjs.cloudflare.com/ajax/libs/none/none.js"] {
            println!("{h} → {:#?}", take(Some(h)));
        }
    }
}
