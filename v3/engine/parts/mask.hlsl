// 「型」の形で、絵をクッキーのように切りぬく
void mask(
  float2 uv,
  sampler2D picture,  // 絵：切りぬかれる絵
  sampler2D cutter,   // 型：形に使う絵。色は関係なく、何か描いてある所が型になる
  out float4 inside,  // 型の内側：型の中だけが残った絵
  out float4 outside  // 型の外側：型の所に穴があいた絵
) {
  float4 c = tex2D(picture, uv);
  float m = saturate(tex2D(cutter, uv).a);
  inside = c * m;
  outside = c * (1.0 - m);
}
