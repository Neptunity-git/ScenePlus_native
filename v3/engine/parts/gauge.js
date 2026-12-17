// 連打するとたまり、いっぱいになると放たれて、空に戻る数
let power = 0, last = 0, go = 0; // draw の外の変数は、次のコマまで覚えている
function draw(
  dt, keyCount,
  up,    // たまる量 0.02..0.5 = 0.15：1回叩くと、どれだけたまるか
  down,  // 減る早さ 0..1 = 0.25：1秒で、どれだけ減るか。0 なら減らない
  long   // 放つ秒 0.5..5 = 1.5：いっぱいになってから、空に戻るまでの秒
) {
  if (go > 0) {
    // 放っている間は、叩いてもたまらない
    go += dt / long;
    if (go >= 1) go = 0;
    power = go > 0 ? 1 - go : 0;
  } else {
    power = Math.max(power - down * dt, 0);
    power = Math.min(power + (keyCount - last) * up, 1);
    if (power > 0.999) go = 0.001;
  }
  last = keyCount;
  return {
    power,                // ゲージ：からで 0、いっぱいで 1。大きさや光の強さにつなぐ
    go,                   // 進み：ふだんは 0。いっぱいになった瞬間から 0 → 1 へ進み、0 に戻る。爆発など、たまってから始まる絵につなぐ
    full: go > 0 ? 1 : 0  // いっぱい：放っている間だけ 1。その間だけ何かを出すのに使う
  };
}
