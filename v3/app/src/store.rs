// 設定とキーの割り当てを、ファイルに残す（ADR 0016 判断3）。読み書きするのは、ここだけ。
// 別の名前で書き終えてから入れ替え、前の1つも残す。読めないファイルは、消さずによけておく。
use serde::{de::DeserializeOwned, Serialize};
use std::path::{Path, PathBuf};

/// ファイルに残すもの。形を変えたら VERSION を1つ増やし、古い形からの直し方を upgrade に足す。
/// 版の番号は、ファイルの種類ごとに数える（エフェクトの形を変えても、設定や割り当ての番号は変わらない）
pub trait Saved: Serialize + DeserializeOwned {
    const VERSION: u32 = 1;
    /// 版 from の中身を、いまの形に直す。直せなければ None
    fn upgrade(_from: u64, _old: serde_json::Value) -> Option<serde_json::Value> {
        None
    }
}

fn beside(path: &Path, end: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(end);
    name.into()
}
fn read<T: Saved>(path: &Path) -> Result<T, String> {
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    match v.get("version").and_then(|v| v.as_u64()) {
        Some(n) if n == T::VERSION as u64 => Ok(v),
        Some(n) if n < T::VERSION as u64 => T::upgrade(n, v).ok_or(format!("版 {n} から直せません")),
        n => Err(format!("版が違います: {n:?}")),
    }
    .and_then(|v| serde_json::from_value(v).map_err(|e| e.to_string()))
}
/// 読めなければ、よけてから、前の1つを試す。それも無ければ、初めの値
pub fn load<T: Saved + Default>(path: &Path) -> T {
    read_or_old(path).unwrap_or_default()
}
pub fn read_or_old<T: Saved>(path: &Path) -> Option<T> {
    let old = beside(path, ".old");
    if path.exists() {
        match read(path) {
            Ok(v) => return Some(v),
            Err(e) => {
                eprintln!("{} を読めません: {e}", path.display());
                let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
                let _ = std::fs::rename(path, beside(path, &format!(".broken-{at}")));
            }
        }
    }
    read(&old).ok()
}
pub fn save<T: Saved>(path: &Path, value: &T) -> Result<(), String> {
    let write = || -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let new = beside(path, ".new");
        std::fs::write(&new, serde_json::to_vec_pretty(value)?)?;
        std::fs::File::options().write(true).open(&new)?.sync_all()?;
        if path.exists() {
            std::fs::rename(path, beside(path, ".old"))?;
        }
        std::fs::rename(&new, path)
    };
    write().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;
    #[derive(Serialize, Deserialize, Default, PartialEq, Debug)]
    struct Memo {
        version: u32,
        text: String,
    }
    impl Saved for Memo {}
    fn memo(text: &str) -> Memo {
        Memo { version: Memo::VERSION, text: text.into() }
    }
    fn fresh(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("memo.json")
    }
    #[test]
    fn keeps_what_was_saved() {
        let p = fresh("keep");
        assert_eq!(load::<Memo>(&p), Memo::default());
        save(&p, &memo("a")).unwrap();
        save(&p, &memo("b")).unwrap();
        assert_eq!(load::<Memo>(&p), memo("b"));
        assert_eq!(read::<Memo>(&beside(&p, ".old")).unwrap(), memo("a"));
    }
    #[test]
    fn puts_a_broken_file_aside() {
        let p = fresh("broken");
        save(&p, &memo("a")).unwrap();
        save(&p, &memo("b")).unwrap();
        std::fs::write(&p, "{ \"version\": 1, ").unwrap();
        assert_eq!(load::<Memo>(&p), memo("a"), "前の1つに戻る");
        let aside = std::fs::read_dir(p.parent().unwrap()).unwrap().flatten().any(|f| f.file_name().to_string_lossy().contains(".broken-"));
        assert!(aside, "壊れたファイルも残る");
    }
    #[test]
    fn does_not_lose_a_newer_version() {
        let p = fresh("newer");
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, r#"{ "version": 99, "text": "未来" }"#).unwrap();
        assert_eq!(load::<Memo>(&p), Memo::default());
        save(&p, &memo("a")).unwrap();
        let kept = std::fs::read_dir(p.parent().unwrap()).unwrap().flatten().any(|f| std::fs::read_to_string(f.path()).unwrap().contains("未来"));
        assert!(kept);
    }
}
