// 自分でコードを書くための、からっぽの箱。この1行が、箱の説明になる
float4 myBox(
  float2 uv,
  sampler2D picture,  // 絵：つないだ絵が入る
  float amount  // 量 0..1 = 1：0 で見えなくなる
) {
  return tex2D(picture, uv) * amount;
}
