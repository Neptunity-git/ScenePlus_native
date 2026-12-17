// 絵を小さくして、タイルのように、たてよこにたくさん並べる
float4 tile(
  float2 uv,
  sampler2D picture,  // 絵：並べたい絵。真ん中の、正方形の所が使われる
  float count,  // 並べる数 1..10 = 3：たてに並ぶ数
  float shift,  // 段のずれ 0..1 = 0.5：1段おきに横へずらす量。0.5 で、レンガのようになる
  float speed   // 流れる速さ -2..2 = 0.3：横へ流れる速さ。0 で止まる
) {
  // 1マスの中が、真ん中 0、はし ±0.5 になるように数える
  float2 p = uv * count * 0.5;
  float row = floor(p.y + 0.5);
  p.x += shift * frac(row * 0.5) * 2.0 - time * speed;
  return tex2D(picture, (frac(p + 0.5) - 0.5) * 2.0);
}
