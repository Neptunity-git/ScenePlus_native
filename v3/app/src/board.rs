// キーの割り当て（ADR 0018 判断1・4）と、設定。
use crate::{keys, store::Saved};
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::BTreeMap;

/// 割り当ての組
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
pub struct KeySet {
    pub name: String,
    /// キーの名前（KeyA など）→ エフェクトの番号。2つ以上あれば、重ねて出す
    pub keys: BTreeMap<String, Vec<String>>,
}
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
pub struct Board {
    pub version: u32,
    /// いま使っているセット
    pub now: u32,
    pub sets: Vec<KeySet>,
}
impl Default for Board {
    /// 初めから入っている素材を、画面をおおう8つは Q〜I に、うしろが透ける4つは A〜F に置く。残りは空（ADR 0034）
    fn default() -> Self {
        let keys = [
            ("KeyQ", "chrome"), ("KeyW", "marble"), ("KeyE", "sand"), ("KeyR", "fractal"), ("KeyT", "riso"), ("KeyY", "water"), ("KeyU", "circle"), ("KeyI", "tube"),
            ("KeyA", "thunder"), ("KeyS", "burning"), ("KeyD", "glass"), ("KeyF", "confetti"),
        ];
        let keys = keys.map(|(k, e)| (k.to_string(), vec![format!("sample:{e}")])).into();
        Self { version: Self::VERSION, now: 0, sets: vec![KeySet { name: "セット 1".into(), keys }] }
    }
}
impl Board {
    /// 画面やファイルから来たものを、決まりに合う形にそろえる
    pub fn tidy(mut self) -> Self {
        self.version = Self::VERSION;
        for set in &mut self.sets {
            set.name = set.name.trim().chars().take(40).collect();
            if set.name.is_empty() {
                set.name = "セット".into();
            }
            for list in set.keys.values_mut() {
                let mut seen = vec![];
                list.retain(|e| !e.is_empty() && !seen.contains(e) && { seen.push(e.clone()); true });
            }
            set.keys.retain(|k, list| keys::spot_of(k).is_some() && !list.is_empty());
        }
        if self.sets.is_empty() {
            self.sets.push(KeySet { name: "セット 1".into(), keys: BTreeMap::new() });
        }
        self.now = self.now.min(self.sets.len() as u32 - 1);
        self
    }
    pub fn keys(&self) -> &BTreeMap<String, Vec<String>> {
        &self.sets[self.now as usize].keys
    }
    /// いまのセットで使うエフェクト（重なりなし）
    pub fn effects(&self) -> Vec<String> {
        let mut all = vec![];
        for e in self.keys().values().flatten() {
            if !all.contains(e) {
                all.push(e.clone());
            }
        }
        all
    }
}

/// パネルを出し入れするキー
#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ToggleKey {
    /// 左右どちらかの Ctrl を2回
    #[default]
    Ctrl,
    /// 右の Ctrl だけ。左を2回押すほかの道具とぶつかるとき用
    RightCtrl,
    /// Ctrl+Alt+スペース
    CtrlAltSpace,
    /// 使わない（タスクバーから出す）
    None,
}
/// 道具箱の、箱の分け方
#[derive(Serialize, Deserialize, Type, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ToolboxView {
    /// 絵を出す・絵を変える…
    #[default]
    Beginner,
    /// ジェネレーター・ポストプロセッシング…
    Pro,
}
impl Saved for Board {}
impl Saved for Settings {}
#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub version: u32,
    /// エフェクトを出す画面。null なら主の画面
    pub screen: Option<String>,
    pub toggle_key: ToggleKey,
    /// パネルを全画面で使っていたか
    pub full_screen: bool,
    // ここから下は、あとから足したもの。前の版の settings.json には無いので、初めの値を使う
    #[serde(default)]
    pub toolbox: ToolboxView,
    /// PC で鳴っている音を、エフェクトに使ってよい（ADR 0055）
    #[serde(default)]
    pub hear_pc: bool,
    /// マイクの音を、エフェクトに使ってよい
    #[serde(default)]
    pub hear_mic: bool,
    /// 使うマイク。null なら、Windows でいつも使うことにしているもの
    #[serde(default)]
    pub mic: Option<String>,
    /// カメラを、エフェクトに使ってよい（ADR 0057）
    #[serde(default)]
    pub see_camera: bool,
    /// 使うカメラ（ブラウザの付けた番号）。null なら、いつものカメラ
    #[serde(default)]
    pub camera: Option<String>,
}
impl Default for Settings {
    fn default() -> Self {
        Self { version: Self::VERSION, screen: None, toggle_key: ToggleKey::Ctrl, full_screen: false, toolbox: ToolboxView::Beginner, hear_pc: false, hear_mic: false, mic: None, see_camera: false, camera: None }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn first_board_has_every_material() {
        let b = Board::default().tidy();
        assert_eq!(b, Board::default());
        assert_eq!(b.effects().len(), 12);
        assert_eq!(b.keys()["KeyF"], ["sample:confetti"]);
    }
    #[test]
    fn reads_the_settings_of_older_versions() {
        let old = r#"{ "version": 1, "screen": "x", "toggleKey": "rightCtrl", "fullScreen": true }"#;
        let s: Settings = serde_json::from_str(old).unwrap();
        assert_eq!(s, Settings { screen: Some("x".into()), toggle_key: ToggleKey::RightCtrl, full_screen: true, ..Settings::default() });
        assert!(!s.hear_pc && !s.hear_mic && !s.see_camera, "音とカメラは、許すまで使わない");
    }
    #[test]
    fn tidies_what_does_not_fit() {
        let keys = [("KeyA", vec!["x", "x", "", "y"]), ("F8", vec!["x"]), ("KeyB", vec![])];
        let keys = keys.map(|(k, l)| (k.to_string(), l.into_iter().map(String::from).collect())).into();
        let b = Board { version: 0, now: 9, sets: vec![KeySet { name: "  ".into(), keys }] }.tidy();
        assert_eq!((b.now, b.sets[0].name.as_str()), (0, "セット"));
        assert_eq!(b.keys().iter().map(|(k, l)| (k.as_str(), l.join(","))).collect::<Vec<_>>(), [("KeyA", "x,y".to_string())]);
        assert_eq!(Board { version: 1, now: 3, sets: vec![] }.tidy().sets.len(), 1);
    }
}
