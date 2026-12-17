// またたきながら流れる、たくさんの光の点
float random(float2 p) {
  return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5);
}

float4 dots(
  float2 uv,
  float3 tint,  // 色 = #ffffff：粒の色
  float count,  // 粒の数 2..20 = 6：縦横に並ぶ粒の数。大きいほど細かくなる
  float size,   // 粒の大きさ 0.05..0.5 = 0.25：粒1つの大きさ
  float speed   // のぼる速さ -2..2 = 0.5：上へ流れる速さ。マイナスで下へ流れる
) {
  float2 p = uv * count;
  p.y -= time * speed;
  // マス目ごとに違う数を作り、場所とまたたきをずらす
  float h = random(floor(p));
  float2 pos = frac(p) - 0.5;
  pos -= (float2(h, frac(h * 57.3)) - 0.5) * 0.5;
  float blink = 0.6 + 0.4 * sin(time * 3.0 + h * 40.0);
  float v = saturate(1.0 - length(pos) / size) * blink;
  return float4(tint * v, v);
}
