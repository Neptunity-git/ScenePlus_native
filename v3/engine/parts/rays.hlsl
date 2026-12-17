// マンガのように、まわりから真ん中へ向かう、たくさんの線
float random(float p) {
  return frac(sin(p * 127.1) * 43758.5);
}

float4 rays(
  float2 uv,
  float3 tint,   // 色 = #ffffff：線の色
  float count,   // 線の数 10..200 = 80：1周に並ぶ線の数
  float thick,   // 線の太さ 0.1..1 = 0.6：画面のはしでの、線の太さ
  float hole,    // 真ん中のあき 0..1.5 = 0.5：真ん中の、線が無い所の広さ。キーの「はじけ」をつなぐと、線が飛び出す
  float pattern  // もよう 0..1 = 0：変えると、線の長さと太さの並びが変わる。キーの「でたらめ」をつなぐと、叩くたびに変わる
) {
  float n = floor(count);
  float r = length(uv);
  float a = (atan2(uv.y, uv.x) / 6.28318 + 0.5) * n;
  // 線ごとに違う数を作り、長さと太さをばらばらにする
  float h = random(floor(a) + floor(pattern * 50.0) * 7.0 + 1.0);
  float start = hole * (0.7 + 0.8 * frac(h * 57.3));
  float wide = thick * 0.5 * (0.3 + 0.7 * h) * saturate((r - start) * 1.5);
  float v = saturate((wide - abs(frac(a) - 0.5)) * r / n * 1200.0);
  return float4(tint * v, v);
}
