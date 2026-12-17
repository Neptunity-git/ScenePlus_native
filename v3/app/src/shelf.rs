// 使う人が作ったもの（エフェクト・道具箱の箱）の棚。1つに1フォルダ：<棚>/<番号>/<ファイル>（ADR 0016 判断3・ADR 0023）。
use crate::store::{self, Saved};
use std::path::{Path, PathBuf};

pub trait Item: Saved {
    /// 棚のフォルダの名前
    const PLACE: &str;
    const FILE: &str;
    /// フォルダの名前にもなる番号。画面の側が、作った順に並ぶように付ける
    fn id(&self) -> &str;
    fn set_id(&mut self, id: String);
}

/// しまう場所。番号はフォルダの名前になるので、決まった文字だけを許す（`..` などで、ほかの場所に書かせない）
fn home<T: Item>(dir: &Path, id: &str) -> Result<PathBuf, String> {
    let ok = id.len() <= 40 && id.strip_prefix("my-").is_some_and(|r| !r.is_empty() && r.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
    if ok { Ok(dir.join(T::PLACE).join(id)) } else { Err(format!("番号が正しくありません: {id}")) }
}
/// しまってあるものを、番号の順に返す。読めないものは、よけて飛ばす
pub fn load_all<T: Item>(dir: &Path) -> Vec<T> {
    let Ok(list) = std::fs::read_dir(dir.join(T::PLACE)) else { return vec![] };
    let mut all: Vec<T> = list
        .flatten()
        .filter_map(|f| {
            let id = f.file_name().into_string().ok()?;
            let mut item: T = store::read_or_old(&home::<T>(dir, &id).ok()?.join(T::FILE))?;
            item.set_id(id);
            Some(item)
        })
        .collect();
    all.sort_by(|a, b| a.id().cmp(b.id()));
    all
}
pub fn save<T: Item>(dir: &Path, item: &T) -> Result<(), String> {
    store::save(&home::<T>(dir, item.id())?.join(T::FILE), item)
}
pub fn remove<T: Item>(dir: &Path, id: &str) -> Result<(), String> {
    let home = home::<T>(dir, id)?;
    if home.exists() { std::fs::remove_dir_all(home).map_err(|e| e.to_string()) } else { Ok(()) }
}
/// 番号の順に並んだ一覧に入れる。同じ番号のものは、入れ替える
pub fn put<T: Item>(all: &mut Vec<T>, item: T) {
    match all.binary_search_by(|e| e.id().cmp(item.id())) {
        Ok(i) => all[i] = item,
        Err(i) => all.insert(i, item),
    }
}
