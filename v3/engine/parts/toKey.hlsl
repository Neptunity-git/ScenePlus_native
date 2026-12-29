// 絵を、叩いたキーの所に出す。左のキーなら画面の左、右のキーなら画面の右
float4 toKey(
  float2 uv,
  sampler2D picture,  // 絵：叩いたキーの所に出したい絵
  float wide,   // 散らばり 0..1 = 0.8：1 で画面の端から端まで使う。0 で、いつも真ん中
  float size    // 大きさ 0.1..2 = 0.5：1 で元のまま、2 で倍の大きさ
) {
  // keyPlace は、最後に叩いたキーの場所。左下が 0, 0、右上が 1, 1
  float2 at = (keyPlace * 2.0 - 1.0) * screenEdge * wide;
  return tex2D(picture, (uv - at) / size);
}
