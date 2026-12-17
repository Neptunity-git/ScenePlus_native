// もう1枚の絵の形に合わせて、レンズのように絵を押し出す
float4 push(
  float2 uv,
  sampler2D picture,  // 絵：ゆがめられる絵
  sampler2D map,      // ゆがませる絵：レンズになる絵。描いてある所だけがゆがむ
  float power         // ゆがむ量 -1..1 = 0.3：プラスでふくらみ、マイナスでへこむ
) {
  // 「ゆがませる絵」が明るい所ほど、中心から押し出す
  float m = saturate(tex2D(map, uv).a);
  return tex2D(picture, uv * (1.0 - m * power));
}
