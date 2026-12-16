// 同じキーを、ほかのキーもマウスも挟まずに、短く2回続けて押したことを見つける（ADR 0018 判断2）。

/// 1回の長さ（ミリ秒）。仮の数字。実機で直す（backlog R6）
const SHORT: u32 = 300;
/// 1回目を離してから、2回目を離すまで（ミリ秒）。仮の数字
const GAP: u32 = 400;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Move {
    Down,
    Up,
    /// ほかのキーや、マウスのボタン
    Other,
}
#[derive(Default)]
pub struct DoubleTap {
    down_at: Option<u32>,
    tapped_at: Option<u32>,
}
impl DoubleTap {
    pub const fn new() -> Self {
        Self { down_at: None, tapped_at: None }
    }
    /// 2回そろったら true。now は、Windows が起動してからのミリ秒（約49日で0に戻る）
    pub fn feed(&mut self, m: Move, now: u32) -> bool {
        let within = |from: Option<u32>, limit: u32| from.is_some_and(|f| now.wrapping_sub(f) < limit);
        match m {
            Move::Down => {
                self.down_at = Some(now);
                false
            }
            Move::Up => {
                let short = within(self.down_at.take(), SHORT);
                let twice = short && within(self.tapped_at, GAP);
                self.tapped_at = (short && !twice).then_some(now);
                twice
            }
            Move::Other => {
                *self = Self::new();
                false
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{DoubleTap, Move::*};
    fn run(list: &[(super::Move, u32)]) -> usize {
        let mut t = DoubleTap::new();
        list.iter().filter(|(m, at)| t.feed(*m, *at)).count()
    }
    #[test]
    fn two_short_taps() {
        assert_eq!(run(&[(Down, 0), (Up, 80), (Down, 200), (Up, 280)]), 1);
        assert_eq!(run(&[(Down, 0), (Up, 80), (Down, 200), (Up, 280), (Down, 400), (Up, 480)]), 1, "3回目は、次の1回目");
    }
    #[test]
    fn not_counted() {
        assert_eq!(run(&[(Down, 0), (Other, 30), (Up, 80), (Down, 200), (Other, 230), (Up, 280)]), 0, "Ctrl+C を2回");
        assert_eq!(run(&[(Down, 0), (Up, 80), (Other, 120), (Down, 200), (Up, 280)]), 0, "間に、ほかのキー");
        assert_eq!(run(&[(Down, 0), (Up, 80), (Down, 200), (Up, 700)]), 0, "2回目が長い");
        assert_eq!(run(&[(Down, 0), (Up, 80), (Down, 600), (Up, 680)]), 0, "間が長い");
    }
    #[test]
    fn clock_wraps() {
        let t = u32::MAX - 100;
        assert_eq!(run(&[(Down, t), (Up, t + 80), (Down, 60), (Up, 120)]), 1);
    }
}
