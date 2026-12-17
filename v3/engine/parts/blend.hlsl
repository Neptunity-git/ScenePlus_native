// 2枚の絵を、1枚に重ねる
void blend(
  float2 uv,
  sampler2D front,    // 手前の絵：上にのせる絵
  sampler2D back,     // うしろの絵：下に敷く絵
  float deep,         // 手前の濃さ 0..1 = 1：手前の絵の濃さ。下げると、うしろがすけて見える
  out float4 over,    // 重ねた絵：手前の絵が、うしろを隠す。ふつうの重ね方
  out float4 light    // 光を足した絵：2枚の光を足す。重なった所が明るくなる
) {
  float4 a = tex2D(front, uv) * deep;
  float4 b = tex2D(back, uv);
  over = a + b * (1.0 - saturate(a.a));
  light = a + b;
}
