// 絵を、赤・緑・青の3枚に分ける。少しずつずらして重ねると、昔のテレビのような色ずれになる
void split(
  float2 uv,
  sampler2D picture,  // 絵：分けたい絵。白い絵だと、違いが分かりやすい
  out float4 red,     // 赤だけ：赤い光だけを取り出した絵
  out float4 green,   // 緑だけ：緑の光だけを取り出した絵
  out float4 blue     // 青だけ：青い光だけを取り出した絵
) {
  float4 c = tex2D(picture, uv);
  red   = float4(c.r, 0.0, 0.0, c.r);
  green = float4(0.0, c.g, 0.0, c.g);
  blue  = float4(0.0, 0.0, c.b, c.b);
}
