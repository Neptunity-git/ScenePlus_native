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
/// エクスプローラーに頼んで開く。名前に空白や , があっても1つの名前として渡るように、" で囲む（名前に " は入らない）
pub fn open(path: &Path, how: OpenHow) -> Result<(), String> {
    if !path.exists() {
        return Err("ファイルが見つかりません（動かしたか、消したようです）".into());
    }
    let at = path.display();
    let arg = match how {
        OpenHow::Browser => format!("\"{at}\""),
        OpenHow::Folder => format!("/select,\"{at}\""),
    };
    std::process::Command::new("explorer.exe").raw_arg(arg).spawn().map(|_| ()).map_err(|e| e.to_string())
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
}
