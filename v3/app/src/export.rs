// 書き出したファイルを「ダウンロード」に置いて、開く（ADR 0030）。中身（HTML）は画面の側が作る。
use serde::{Deserialize, Serialize};
use specta::Type;
use std::io::{ErrorKind, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};

/// 置いた場所。画面に見せるだけの名前
#[derive(Serialize, Type, Clone, Debug, PartialEq)]
pub struct Exported {
    pub file: String,
    pub folder: String,
}
impl Exported {
    pub fn of(path: &Path) -> Self {
        let name = |p: Option<&Path>| p.and_then(Path::file_name).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        // Windows の画面では「ダウンロード」と出るが、本当の名前は Downloads
        let folder = name(path.parent());
        Self { file: name(Some(path)), folder: if folder == "Downloads" { "ダウンロード".into() } else { folder } }
    }
}
#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub enum OpenHow {
    Browser,
    Folder,
}

/// エフェクトの名前を、ファイルの名前に使える形にする
fn file_name(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || "\\/:*?\"<>|%".contains(c) { '_' } else { c }).take(80).collect();
    let clean = clean.trim_matches(|c: char| c == '.' || c.is_whitespace());
    // Windows が、機器の名前として使っているもの
    let head = clean.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let device = ["CON", "PRN", "AUX", "NUL"].contains(&head.as_str()) || (head.len() == 4 && (head.starts_with("COM") || head.starts_with("LPT")) && head.ends_with(|c: char| c.is_ascii_digit()));
    match clean {
        "" => "エフェクト".into(),
        _ if device => format!("_{clean}"),
        _ => clean.into(),
    }
}
/// 新しいファイルとして置く。同じ名前のものがあれば、上書きせずに「落雷 (2).html」のようにする
pub fn write_new(dir: &Path, name: &str, end: &str, data: &[u8]) -> Result<PathBuf, String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let name = file_name(name);
    for i in 1..1000 {
        let path = dir.join(if i == 1 { format!("{name}.{end}") } else { format!("{name} ({i}).{end}") });
        match std::fs::File::create_new(&path) {
            Ok(mut f) => {
                return f.write_all(data).map(|_| path.clone()).map_err(|e| {
                    let _ = std::fs::remove_file(&path);
                    e.to_string()
                });
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("同じ名前のファイルが多すぎます".into())
}
/// 新しいフォルダを作る。同じ名前のものがあれば、「落雷（連番画像） (2)」のようにする
pub fn new_dir(dir: &Path, name: &str) -> Result<PathBuf, String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let name = file_name(name);
    for i in 1..1000 {
        let path = dir.join(if i == 1 { name.clone() } else { format!("{name} ({i})") });
        match std::fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("同じ名前のフォルダが多すぎます".into())
}

/// 連番画像のフォルダに置くもの（ADR 0032）。ファイルの名前は、画面から受け取らずに、ここで決める
#[derive(Deserialize, Type, Clone, Debug)]
#[serde(tag = "is", rename_all = "camelCase")]
pub enum FramePart {
    /// 1から数えた、何コマ目か
    Frame { n: u32 },
    /// コマ割り画像
    Sheet { cols: u32, rows: u32 },
    /// 使い方の文書
    Guide,
}
/// 書き出している途中の連番画像
pub struct Frames {
    pub dir: PathBuf,
    name: String,
    made: Vec<PathBuf>,
}
impl Frames {
    pub fn start(downloads: &Path, name: &str) -> Result<Self, String> {
        let name = file_name(name);
        Ok(Self { dir: new_dir(downloads, &format!("{name}（連番画像）"))?, name, made: vec![] })
    }
    fn file_of(&self, part: &FramePart) -> String {
        let name = &self.name;
        match part {
            FramePart::Frame { n } => format!("{name}_{n:04}.png"),
            FramePart::Sheet { cols, rows } => format!("{name}_コマ割り_{cols}x{rows}.png"),
            FramePart::Guide => "使い方.txt".into(),
        }
    }
    pub fn put(&mut self, part: &FramePart, data: &[u8]) -> Result<(), String> {
        let path = self.dir.join(self.file_of(part));
        std::fs::write(&path, data).map_err(|e| e.to_string())?;
        if !self.made.contains(&path) {
            self.made.push(path);
        }
        Ok(())
    }
    /// 途中でやめた。置いたものだけを消し、フォルダが空になったら、フォルダも消す
    pub fn throw_away(self) {
        for p in &self.made {
            let _ = std::fs::remove_file(p);
        }
        let _ = std::fs::remove_dir(&self.dir);
    }
}

/// エクスプローラーに頼んで開く。名前に空白や , があっても1つの名前として渡るように、" で囲む（名前に " は入らない）
pub fn open(path: &Path, how: OpenHow) -> Result<(), String> {
    if !path.exists() {
        return Err("ファイルが見つかりません（動かしたか、消したようです）".into());
    }
    let at = path.display();
    let arg = match how {
        // フォルダなら、フォルダが開く
        OpenHow::Browser => format!("\"{at}\""),
        OpenHow::Folder => format!("/select,\"{at}\""),
    };
    std::process::Command::new("explorer.exe").raw_arg(arg).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// アプリから開ける、外のページ。住所は、ここにあるものだけ
#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Link {
    /// 説明書
    Guide,
    /// 感想・不具合を書く所
    Issues,
    /// 画面を出すのに要る、Windows の部品
    #[serde(skip)]
    WebView2,
}
/// いつものブラウザで開く
pub fn visit(link: Link) -> Result<(), String> {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let url = match link {
        Link::Guide => "https://github.com/Neptunity-git/ScenePlus_native/blob/main/v3/GUIDE.md",
        Link::Issues => "https://github.com/Neptunity-git/ScenePlus_native/issues/new?template=v3-beta.md",
        Link::WebView2 => "https://developer.microsoft.com/ja-jp/microsoft-edge/webview2/",
    };
    let r = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    // 32 以下は、失敗の印
    if r.0 as usize > 32 { Ok(()) } else { Err(format!("ブラウザを開けませんでした。{url} を、ブラウザで開いてください")) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn makes_usable_file_names() {
        for (name, want) in [("落雷", "落雷"), ("a/b\\c:d*?\"<>|", "a_b_c_d______"), ("../../x", "_.._x"), ("  . ", "エフェクト"), ("", "エフェクト"), ("CON", "_CON"), ("com1.x", "_com1.x"), ("%TEMP%", "_TEMP_"), ("a\nb", "a_b"), ("コンビニ", "コンビニ")] {
            assert_eq!(file_name(name), want, "{name}");
        }
        assert_eq!(file_name(&"長".repeat(300)).chars().count(), 80);
    }
    #[test]
    fn never_overwrites() {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-export", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (a, b) = (write_new(&dir, "落雷", "html", b"1").unwrap(), write_new(&dir, "落雷", "html", b"2").unwrap());
        assert_eq!((Exported::of(&a).file, Exported::of(&b).file), ("落雷.html".into(), "落雷 (2).html".into()));
        assert_eq!((std::fs::read(&a).unwrap(), std::fs::read(&b).unwrap()), (b"1".to_vec(), b"2".to_vec()));
        assert!(write_new(&dir, "..\\..\\x", "html", b"3").unwrap().parent() == Some(dir.as_path()));
    }
    #[test]
    fn puts_frames_in_a_new_folder() {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-frames", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut a = Frames::start(&dir, "落雷").unwrap();
        let b = Frames::start(&dir, "落雷").unwrap();
        assert_eq!((Exported::of(&a.dir).file, Exported::of(&b.dir).file), ("落雷（連番画像）".into(), "落雷（連番画像） (2)".into()));
        a.put(&FramePart::Frame { n: 7 }, b"1").unwrap();
        a.put(&FramePart::Sheet { cols: 8, rows: 6 }, b"2").unwrap();
        a.put(&FramePart::Guide, b"3").unwrap();
        let mut names: Vec<String> = std::fs::read_dir(&a.dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["使い方.txt", "落雷_0007.png", "落雷_コマ割り_8x6.png"]);
        // やめたら、置いたものとフォルダが消える。ほかの人が入れたものがあれば、フォルダは残す
        let kept = a.dir.clone();
        std::fs::write(b.dir.join("メモ.txt"), b"x").unwrap();
        let other = b.dir.clone();
        a.throw_away();
        b.throw_away();
        assert!(!kept.exists());
        assert!(other.join("メモ.txt").exists());
        assert!(Frames::start(&dir, "../x").unwrap().dir.parent() == Some(dir.as_path()));
    }
}
