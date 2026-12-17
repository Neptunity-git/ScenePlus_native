// 1つの数で、3つの色を順番にたどる
float3 trail(
  float3 a,     // 初めの色 = #ffe66d：数が 0 のときの色
  float3 b,     // 真ん中の色 = #ff3366：数が 0.5 のときの色
  float3 c,     // 終わりの色 = #3b1c8c：数が 1 のときの色
  float place   // どこまで 0..1 = 0：0 から 1 へ動かすと、初め・真ん中・終わりの順に、なめらかに変わる
) {
  float t = saturate(place) * 2.0;
  return lerp(lerp(a, b, saturate(t)), c, saturate(t - 1.0));
}
