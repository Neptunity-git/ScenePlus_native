// 使う人が作ったエフェクト（ADR 0016 判断3）。1つに1フォルダ：effects/<番号>/effect.json。
// 見本は画面の側が持っていて、ここには入らない。見本を変えると、そのコピーが、ここに残る（ADR 0018 判断1）。
use crate::store;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Once,
    Hold,
    Toggle,
    #[serde(rename = "self")]
    Own,
}
/// 使う人が選んだ出し方（ADR 0012 判断1）。null のものは、コードを見て決める
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq, Default)]
pub struct Show {
    pub mode: Option<Mode>,
    pub seconds: Option<f64>,
    pub out: Option<f64>,
}
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum Value {
    Number(#[specta(type = specta_typescript::Number)] f64),
    Text(String),
}
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
pub struct Effect {
    pub version: u32,
    /// フォルダの名前にもなる番号。画面の側が、作った順に並ぶように付ける
    pub id: String,
    pub name: String,
    pub code: String,
    pub show: Show,
    /// コードに書いてある初めの値から、変えたものだけ
    pub values: BTreeMap<String, Value>,
    /// 一覧の絵にする時刻（秒）
    #[specta(type = specta_typescript::Number)]
    pub shot: f64,
}

/// しまう場所。番号はフォルダの名前になるので、決まった文字だけを許す（`..` などで、ほかの場所に書かせない）
fn home(dir: &Path, id: &str) -> Result<PathBuf, String> {
    let ok = id.len() <= 40 && id.strip_prefix("my-").is_some_and(|r| !r.is_empty() && r.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
    if ok { Ok(dir.join("effects").join(id)) } else { Err(format!("エフェクトの番号が正しくありません: {id}")) }
}
/// しまってあるものを、番号の順に返す。読めないものは、よけて飛ばす
pub fn load_all(dir: &Path) -> Vec<Effect> {
    let Ok(list) = std::fs::read_dir(dir.join("effects")) else { return vec![] };
    let mut all: Vec<Effect> = list
        .flatten()
        .filter_map(|f| {
            let id = f.file_name().into_string().ok()?;
            let effect: Effect = store::read_or_old(&home(dir, &id).ok()?.join("effect.json"))?;
            Some(Effect { id, ..effect })
        })
        .collect();
    all.sort_by(|a, b| a.id.cmp(&b.id));
    all
}
pub fn save(dir: &Path, effect: &Effect) -> Result<(), String> {
    store::save(&home(dir, &effect.id)?.join("effect.json"), effect)
}
pub fn remove(dir: &Path, id: &str) -> Result<(), String> {
    let home = home(dir, id)?;
    if home.exists() { std::fs::remove_dir_all(home).map_err(|e| e.to_string()) } else { Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn effect(id: &str, name: &str) -> Effect {
        let values = [("many".to_string(), Value::Number(12.5)), ("color".to_string(), Value::Text("#ff0000".into()))].into();
        Effect { version: store::VERSION, id: id.into(), name: name.into(), code: "function draw(ctx) {}".into(), show: Show { mode: Some(Mode::Own), ..Show::default() }, values, shot: 0.5 }
    }
    fn fresh(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-effects-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }
    #[test]
    fn keeps_and_removes() {
        let dir = fresh("keep");
        assert!(load_all(&dir).is_empty());
        let (a, b) = (effect("my-a1", "あ"), effect("my-b2", "い"));
        save(&dir, &b).unwrap();
        save(&dir, &a).unwrap();
        assert_eq!(load_all(&dir), [a.clone(), b]);
        remove(&dir, "my-b2").unwrap();
        remove(&dir, "my-b2").unwrap();
        assert_eq!(load_all(&dir), [a]);
    }
    #[test]
    fn one_broken_effect_does_not_hide_the_rest() {
        let dir = fresh("broken");
        for id in ["my-a", "my-b"] {
            save(&dir, &effect(id, id)).unwrap();
        }
        std::fs::write(dir.join("effects/my-a/effect.json"), "{").unwrap();
        assert_eq!(load_all(&dir).iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["my-b"]);
    }
    #[test]
    fn writes_only_inside_its_folder() {
        let dir = fresh("inside");
        for id in ["", "my-", "..", "my-../x", "my-a/b", "my-a\\b", "my-A", "sample:impact", "C:my-a"] {
            assert!(save(&dir, &effect(id, "x")).is_err(), "{id}");
            assert!(remove(&dir, id).is_err(), "{id}");
        }
    }
}
