// 数の、使いたい所だけを取り出して、0〜1 に広げる
void range(
  float a,         // 数 0..1 = 0.5：もとの数
  float from,      // ここから 0..1 = 0.3：もとの数がこれより小さい間は、0 のまま
  float to,        // ここまで 0..1 = 0.7：もとの数がこれになると、1 になる。「ここから」より小さくすると、逆向きになる
  out float go,    // 広げた数：「ここから」で 0、「ここまで」で 1
  out float soft,  // なめらか：同じ動きで、動き始めと終わりがゆっくりになる
  out float on     // こえたら 1：もとの数が「ここから」をこえると、ぱっと 1 になる
) {
  float wide = to - from;
  // 同じ数にすると割り算ができないので、ほんの少しだけあける
  if (abs(wide) < 0.001) wide = 0.001;
  go = saturate((a - from) / wide);
  soft = go * go * (3.0 - 2.0 * go);
  on = step(from, a);
}
