// 絵を、うず巻きのようにねじる
float4 swirl(
  float2 uv,
  sampler2D picture,  // 絵：ねじりたい絵
  float power,  // ねじる量 -3..3 = 0.8：真ん中が何回転するか。0 で元のまま、マイナスで逆向き
  float wide    // 広さ 0.1..2 = 1.2：真ん中からどこまでねじるか
) {
  // 真ん中に近いほど、たくさん回す
  float near = saturate(1.0 - length(uv) / wide);
  float a = near * near * power * 6.28318;
  float2 p = float2(uv.x * cos(a) + uv.y * sin(a), uv.y * cos(a) - uv.x * sin(a));
  return tex2D(picture, p);
}
