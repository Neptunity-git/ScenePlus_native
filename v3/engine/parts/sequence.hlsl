// 叩いてから、決めた秒の間に、0 から 1 へ進む数。始まる秒をずらして2つ使うと、順番に動かせる
void sequence(
  float start,      // 始まる秒 0..5 = 0：叩いてから、動き出すまでの秒
  float seconds,    // かかる秒 0.05..5 = 0.6：動き出してから、1 になるまでの秒
  out float go,     // すすみ：0 から 1 へ進んで、1 のまま止まる。はじめは速く、終わりはゆっくり
  out float hill,   // 行って戻る：0 から 1 へ上がって、0 に戻る。飛び出して引っこむ動きに使う
  out float on      // 最中：進んでいる間だけ 1、ほかは 0。その間だけ何かを出すのに使う
) {
  float t = saturate((keyTime - start) / seconds);
  go = 1.0 - (1.0 - t) * (1.0 - t);
  hill = sin(t * 3.14159);
  on = step(start, keyTime) * step(keyTime, start + seconds);
}
