// 真ん中から輪が広がる絵
float4 ripple(
  float2 uv,
  float3 tint,  // 色 = #14fac8：輪の色
  float count,  // 輪の数 1..12 = 4：画面の中に並ぶ輪の数。大きいほど細かい
  float thick,  // 輪の太さ 0.02..1 = 0.2：小さいと細い線、大きいとぼんやりした帯になる
  float wide,   // 広がり 0.2..2 = 1.2：中心からどこまで見えるか
  float speed   // 速さ 0..5 = 1：輪が外へ広がる速さ。0 で止まる
) {
  float r = length(uv);
  float wave = 0.5 + 0.5 * sin((r * count - time * speed) * 6.28);
  float v = pow(wave, 1.0 / thick) * saturate((wide - r) * 2.0);
  return float4(tint * v, v);
}
