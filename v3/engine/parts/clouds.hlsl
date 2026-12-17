// ゆっくり形を変えながら流れる、雲や煙のようなもやもや
float random(float2 p) {
  return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5);
}

// となりのマス目の数と、なめらかにつなぐ
float cloud(float2 p) {
  float2 c = floor(p);
  float2 f = frac(p);
  f = f * f * (3.0 - 2.0 * f);
  float low = lerp(random(c), random(c + float2(1.0, 0.0)), f.x);
  float high = lerp(random(c + float2(0.0, 1.0)), random(c + float2(1.0, 1.0)), f.x);
  return lerp(low, high, f.y);
}

float4 clouds(
  float2 uv,
  float3 tint,  // 色 = #9fd8ff：もやもやの色
  float fine,   // 細かさ 0.5..8 = 2：大きいほど、小さなもやがたくさん出る
  float many,   // 広がり 0..1 = 0.5：もやのある所の広さ。0 で消えて、1 で画面をおおう
  float soft,   // ぼかし 0.05..1 = 0.4：小さいとふちがくっきりし、大きいと煙のようにぼんやりする
  float speed   // 速さ -2..2 = 0.3：上へ流れる速さ。マイナスで下へ流れる
) {
  float2 p = uv * fine;
  p.y -= time * speed;
  // 大きなもやに、細かいもやを少しずつ足す
  float v = 0.0;
  float size = 0.5;
  for (int i = 0; i < 4; i++) {
    v += cloud(p) * size;
    p = p * 2.0 + float2(3.7, time * speed * 0.4);
    size *= 0.5;
  }
  // v は、ほとんどが 0.2〜0.7 の間に入る。広がりが 1 なら、いちばん薄い所も塗る
  float edge = lerp(0.7, 0.2 - soft, many);
  v = smoothstep(edge, edge + soft, v) * saturate(many * 20.0);
  return float4(tint * v, v);
}
