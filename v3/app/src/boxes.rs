// 道具箱に入れた、自分の箱（ADR 0023）。1つに1フォルダ：boxes/<番号>/box.json。
// エフェクトの中の箱とは別の写しなので、ここを変えても消しても、作ったエフェクトは変わらない。
use crate::effects::{Kind, Value};
use crate::shelf::Item;
use crate::store::Saved;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize, Type, Clone, Debug, PartialEq)]
pub struct MyBox {
    pub version: u32,
    pub id: String,
    pub name: String,
    /// もとにした箱の番号。無ければ空
    pub base: String,
    pub kind: Kind,
    pub code: String,
    /// コードに書いてある初めの値から、変えたものだけ
    pub values: BTreeMap<String, Value>,
    /// ★ を付けた
    pub star: bool,
    /// 最後に使った（入れた）時刻。1970年からのミリ秒
    #[specta(type = specta_typescript::Number)]
    pub used: f64,
}
impl Saved for MyBox {}
impl Item for MyBox {
    const PLACE: &str = "boxes";
    const FILE: &str = "box.json";
    fn id(&self) -> &str {
        &self.id
    }
    fn set_id(&mut self, id: String) {
        self.id = id;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shelf;
    #[test]
    fn keeps_and_removes() {
        let dir = std::env::temp_dir().join(format!("sceneplus-test-{}-boxes", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let values = [("tall".to_string(), Value::Number(0.2)), ("tint".to_string(), Value::Text("#e83b32".into()))].into();
        let b = MyBox { version: MyBox::VERSION, id: "my-a1".into(), name: "びっくり箱".into(), base: String::new(), kind: Kind::Hlsl, code: "float4 f(float2 uv) { return 0.0; }".into(), values, star: true, used: 1.5e12 };
        shelf::save(&dir, &b).unwrap();
        assert!(dir.join("boxes/my-a1/box.json").exists());
        assert_eq!(shelf::load_all::<MyBox>(&dir), [b]);
        shelf::remove::<MyBox>(&dir, "my-a1").unwrap();
        assert!(shelf::load_all::<MyBox>(&dir).is_empty());
    }
}
