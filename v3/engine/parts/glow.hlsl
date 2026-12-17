// まわりに光がにじむ、ネオンのような絵にする
float4 glow(
  float2 uv,
  sampler2D picture,  // 絵：光らせたい絵
  float size,   // 広がり 0..0.2 = 0.06：光がどこまで届くか
  float power   // 強さ 0..4 = 1.2：光の明るさ。0 で光らない
) {
  float4 sum = float4(0, 0, 0, 0);
  // まわりの20点の色を集める。遠いほど弱く
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.4;
    float far = (float(i) + 0.5) / 20.0;
    sum += tex2D(picture, uv + float2(cos(a), sin(a)) * size * far) * (1.0 - far);
  }
  return tex2D(picture, uv) + sum / 10.0 * power;
}
