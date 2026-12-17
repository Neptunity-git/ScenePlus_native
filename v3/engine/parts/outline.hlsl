// 絵のまわりに、ふちと影を付ける。どんな画面の上でも、形がはっきり見えるようになる
float4 outline(
  float2 uv,
  sampler2D picture,  // 絵：ふちを付けたい絵。まわりがすけている絵が向いている
  float3 tint,  // ふちの色 = #ffffff：ふちの色
  float thick,  // ふちの太さ 0..0.1 = 0.025：0 で、ふちが無くなる
  float drop,   // 影のずれ 0..0.4 = 0.07：影が、右下へどれだけ離れるか。大きいほど、浮いて見える
  float dark    // 影の濃さ 0..1 = 0.5：0 で、影が無くなる
) {
  float4 c = tex2D(picture, uv);
  // まわりの16点のどこかに絵があれば、そこはふち
  float edge = 0.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.3927;
    edge = max(edge, tex2D(picture, uv + float2(cos(a), sin(a)) * thick).a);
  }
  edge = saturate(edge) * saturate(thick * 500.0);
  float shade = saturate(tex2D(picture, uv + float2(-drop, drop)).a) * dark;
  // 手前から、絵・ふち・影の順に重ねる
  float left = 1.0 - saturate(c.a);
  float4 near = c + float4(tint, 1.0) * edge * left;
  return near + float4(0.0, 0.0, 0.0, shade) * (1.0 - saturate(near.a));
}
