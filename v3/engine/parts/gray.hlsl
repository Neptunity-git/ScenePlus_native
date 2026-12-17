// 絵から色を抜いて、白黒にする
float4 gray(
  float2 uv,
  sampler2D picture,  // 絵：白黒にしたい絵
  float rate,   // 色を抜く量 0..1 = 1：0 で元の色、1 で白黒。キーの「はじけ」をつなぐと、叩いた瞬間だけ色が抜ける
  float hard    // くっきり 0..1 = 0：大きいほど、灰色が減って、白と黒だけに近づく
) {
  float4 c = tex2D(picture, uv);
  // 人の目には、緑が明るく、青が暗く見える
  float v = dot(c.rgb, float3(0.3, 0.59, 0.11)) / max(c.a, 0.001);
  v = saturate((v - 0.5) * (1.0 + hard * 12.0) + 0.5);
  return float4(lerp(c.rgb, float3(v, v, v) * c.a, rate), c.a);
}
