// 2つの色がなめらかに変わる、画面いっぱいの絵
float4 gradation(
  float2 uv,
  float3 top,     // 上の色 = #ff00ff：上側の色
  float3 bottom,  // 下の色 = #14fac8：下側の色
  float turn      // 向き 0..1 = 0：色が変わる向き。0.5 で上下が逆になる
) {
  float a = turn * 6.28318;
  float t = saturate(0.5 + 0.5 * (uv.y * cos(a) + uv.x * sin(a)));
  return float4(lerp(bottom, top, t), 1.0);
}
