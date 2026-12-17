// 絵を、四角いマス目にする。昔のゲームのような絵になる
float4 mosaic(
  float2 uv,
  sampler2D picture,  // 絵：マス目にしたい絵
  float size,   // マスの大きさ 0.01..0.5 = 0.1：大きいほど、何の絵か分からなくなる
  float gap     // すき間 0..0.8 = 0：マスとマスの間をあける。電光掲示板のようになる
) {
  // マス目の真ん中の色で、マス全体を塗る
  float2 p = uv / size;
  float2 q = abs(frac(p) - 0.5);
  float inside = step(max(q.x, q.y), 0.5 - gap * 0.5);
  return tex2D(picture, (floor(p) + 0.5) * size) * inside;
}
