// エフェクトの一覧のフォルダ（ADR 0027）。どれに何を入れたかだけを folders.json に持つ。
// 作ったエフェクトのファイルには触らないので、フォルダを消しても、エフェクトは消えない。
use crate::store::Saved;
use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
pub struct Folder {
    pub id: String,
    pub name: String,
    /// 入れたエフェクトの番号
    pub effects: Vec<String>,
}
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
pub struct Folders {
    pub version: u32,
    /// 並んでいる順
    pub list: Vec<Folder>,
}
impl Default for Folders {
    fn default() -> Self {
        Self { version: Self::VERSION, list: vec![] }
    }
}
impl Saved for Folders {}
impl Folders {
    /// 画面やファイルから来たものを、決まりに合う形にそろえる。1つのエフェクトが入るのは、1つのフォルダだけ
    pub fn tidy(mut self) -> Self {
        self.version = Self::VERSION;
        let (mut ids, mut seen) = (vec![], vec![]);
        self.list.retain(|f| !f.id.is_empty() && !ids.contains(&f.id) && { ids.push(f.id.clone()); true });
        for f in &mut self.list {
            f.name = f.name.trim().chars().take(40).collect();
            if f.name.is_empty() {
                f.name = "フォルダ".into();
            }
            f.effects.retain(|e| !e.is_empty() && !seen.contains(e) && { seen.push(e.clone()); true });
        }
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store;
    fn folder(id: &str, name: &str, effects: &[&str]) -> Folder {
        Folder { id: id.into(), name: name.into(), effects: effects.iter().map(|e| e.to_string()).collect() }
    }
    #[test]
    fn an_effect_is_in_one_folder() {
        let all = Folders { version: 0, list: vec![folder("a", " 配信用 ", &["my-1", "my-1", ""]), folder("b", "  ", &["my-1", "my-2"]), folder("a", "同じ番号", &[]), folder("", "番号なし", &[])] }.tidy();
        assert_eq!(all, Folders { version: 1, list: vec![folder("a", "配信用", &["my-1"]), folder("b", "フォルダ", &["my-2"])] });
    }
    #[test]
    fn keeps_empty_folders() {
        let file = std::env::temp_dir().join(format!("sceneplus-test-{}-folders", std::process::id())).join("folders.json");
        let _ = std::fs::remove_dir_all(file.parent().unwrap());
        assert_eq!(store::load::<Folders>(&file), Folders::default());
        let all = Folders { version: 1, list: vec![folder("a", "配信用", &["my-1"]), folder("b", "空", &[])] };
        store::save(&file, &all).unwrap();
        assert_eq!(store::load::<Folders>(&file), all);
    }
}
