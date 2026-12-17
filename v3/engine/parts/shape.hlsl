// 三角・四角・星など、角のある形
float4 shape(
  float2 uv,
  float3 tint,   // 色 = #ffff00：図形の色
  float corner,  // 角の数 3..12 = 5：3 で三角、4 で四角、5 で五角形か星
  float size,    // 大きさ 0..1.5 = 0.6：図形の大きさ
  float sharp,   // とがり 0..1 = 0.5：0 でまっすぐな辺、1 に近いほど星のようにとがる
  float turn,    // 回転 0..1 = 0：0 から 1 で、ちょうど1回転
  float hollow   // 中をぬく 0..1 = 0：0 で塗りつぶし、1 に近いほどふちだけになる
) {
  float w = 6.28318 / floor(corner);
  float a = atan2(uv.x, uv.y) + turn * 6.28318;
  a = abs(a - w * floor(a / w + 0.5));
  // 角に近いほど遠くまで塗ると、星になる
  float edge = size * lerp(cos(w * 0.5) / cos(w * 0.5 - a), 1.0 - a / w * 1.3, sharp);
  float r = length(uv);
  // 中をぬいても、細いふちは必ず残す
  float v = saturate((edge - r) * 100.0) * saturate((r - min(edge * hollow, edge - 0.02)) * 100.0 + 1.0 - saturate(hollow * 100.0));
  return float4(tint * v, v);
}
