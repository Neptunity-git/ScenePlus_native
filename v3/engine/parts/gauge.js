// 連打するとたまり、放っておくと減る数
let power = 0, last = 0; // draw の外の変数は、次のコマまで覚えている
function draw(
  dt, keyCount,
  up,    // たまる量 0.02..0.5 = 0.15：1回叩くと、どれだけたまるか
  down   // 減る早さ 0..1 = 0.25：1秒で、どれだけ減るか。0 なら減らない
) {
  power = Math.max(power - down * dt, 0);
  power = Math.min(power + (keyCount - last) * up, 1);
  last = keyCount;
  return {
    power,                       // ゲージ：からで 0、いっぱいで 1。大きさや光の強さにつなぐ
    full: power > 0.9 ? 1 : 0    // いっぱい：ほとんどいっぱいの間だけ 1。たまったときにだけ何かを出すのに使う
  };
}
