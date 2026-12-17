// まっすぐな帯が並んだ、しま模様。帯の間は、すけて見える
float4 stripes(
  float2 uv,
  float3 tint,  // 色 = #14fac8：帯の色
  float count,  // 帯の数 1..30 = 5：大きいほど、細い帯がたくさん並ぶ
  float thick,  // 帯の太さ 0.05..0.95 = 0.5：0.5 で、帯とすき間が同じ太さになる
  float turn,   // 向き 0..1 = 0.125：帯の傾き。0 でたて、0.25 で横になる
  float speed   // 流れる速さ -3..3 = 0.4：帯が流れる速さ。0 で止まり、マイナスで逆へ流れる
) {
  float a = turn * 6.28318;
  float p = (uv.x * cos(a) + uv.y * sin(a)) * count - time * speed;
  float v = saturate((thick * 0.5 - abs(frac(p) - 0.5)) / count * 400.0);
  return float4(tint * v, v);
}
