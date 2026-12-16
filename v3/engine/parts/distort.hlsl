// 水の中のように、絵をゆらゆらさせる
float4 distort(
  float2 uv,
  sampler2D picture,  // 絵：ゆらしたい絵
  float power,  // ゆがむ量 0..0.5 = 0.12：大きいほど、ぐにゃぐにゃになる
  float fine,   // 細かさ 1..20 = 5：波の細かさ。大きいほど細かくふるえる
  float speed   // 速さ 0..5 = 1.5：ゆれる速さ。0 で、ゆがんだまま止まる
) {
  uv.x += sin(uv.y * fine + time * speed) * power;
  uv.y += cos(uv.x * fine + time * speed) * power;
  // ずらした場所の色を取ると、絵がゆがむ
  return tex2D(picture, uv);
}
