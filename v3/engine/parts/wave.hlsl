// 何もしなくても、ひとりでに動き続ける数
void wave(
  float speed,      // 速さ 0..5 = 0.5：1秒に何回くり返すか
  out float soft,   // なめらか：0 と 1 の間を、波のように行ったり来たりする
  out float saw,    // くり返し：0 から 1 へ進み、1 まで来たら 0 に戻る。ぐるぐる回す・虹色を流す、に使う
  out float square  // オンオフ：0 と 1 が、ぱっと切り替わる。点滅に使う
) {
  float t = time * speed;
  soft = 0.5 + 0.5 * sin(t * 6.28318);
  saw = frac(t);
  square = step(0.5, frac(t));
}
