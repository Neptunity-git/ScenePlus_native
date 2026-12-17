// 絵の形はそのまま、色だけを塗り替える
float4 paint(
  float2 uv,
  sampler2D picture,  // 絵：色を塗り替えたい絵
  float3 inside,   // 内側の色 = #ffff00：画面の真ん中に近い所の色
  float3 outside   // 外側の色 = #ff00ff：画面の外側に近い所の色
) {
  float4 c = tex2D(picture, uv);
  return float4(lerp(inside, outside, saturate(length(uv))) * c.a, c.a);
}
