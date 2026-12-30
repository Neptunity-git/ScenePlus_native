// 「いま、これを使う」という頼みを、窓ごとに覚えて、合わせる。透明な画面が2枚あり（ADR 0058 判断3）、別々に言ってくるため。
use std::sync::atomic::{AtomicU32, AtomicU8, Ordering::Relaxed};
use windows::Win32::System::SystemInformation::GetTickCount;

/// 使う間は、1秒ごとに言い直してくる。これだけ途切れたら（ミリ秒）、その窓は固まったとみて、頼みを無かったことにする
pub const SILENT: u32 = 3000;
/// 言ってくる窓。画面を変えるエフェクトの窓・パネル・ほかのエフェクトの窓
pub fn who(label: &str) -> usize {
    ["glass", "panel"].iter().position(|w| *w == label).unwrap_or(2)
}
/// 頼みは、印（ビット）の組で表す
pub struct Asks {
    bits: [AtomicU8; 3],
    at: [AtomicU32; 3],
}
impl Asks {
    pub const fn new() -> Self {
        Self { bits: [const { AtomicU8::new(0) }; 3], at: [const { AtomicU32::new(0) }; 3] }
    }
    pub fn say(&self, who: usize, bits: u8) {
        self.at[who].store(unsafe { GetTickCount() }, Relaxed);
        self.bits[who].store(bits, Relaxed);
    }
    /// どれかの窓が使うもの。固まった窓の頼みも入る
    pub fn all(&self) -> u8 {
        self.bits.iter().fold(0, |sum, b| sum | b.load(Relaxed))
    }
    /// どれかの窓が使うもの。固まった窓の頼みは、入れない
    pub fn live(&self) -> u8 {
        self.live_at(unsafe { GetTickCount() })
    }
    fn live_at(&self, now: u32) -> u8 {
        self.bits.iter().zip(&self.at).filter(|(_, at)| now.wrapping_sub(at.load(Relaxed)) <= SILENT).fold(0, |sum, (b, _)| sum | b.load(Relaxed))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn one_window_does_not_undo_another() {
        let a = Asks::new();
        a.say(who("overlay"), 0b01);
        a.say(who("glass"), 0b10);
        assert_eq!((a.all(), a.live()), (0b11, 0b11));
        a.say(who("glass"), 0);
        assert_eq!((a.all(), a.live()), (0b01, 0b01), "片方がやめても、もう片方の頼みは残る");
    }
    #[test]
    fn a_frozen_window_is_forgotten_alone() {
        let a = Asks::new();
        a.say(0, 0b01);
        a.say(1, 0b10);
        let now = unsafe { GetTickCount() };
        a.at[0].store(now.wrapping_sub(SILENT + 1), Relaxed);
        assert_eq!((a.all(), a.live_at(now)), (0b11, 0b10), "固まった窓の分だけ、無かったことにする");
    }
    #[test]
    fn the_three_windows_are_told_apart() {
        assert_eq!(["glass", "panel", "overlay"].map(who), [0, 1, 2]);
    }
}
