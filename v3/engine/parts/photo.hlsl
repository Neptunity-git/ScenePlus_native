// 自分の画像（ロゴ・イラスト・写真）を出す
float4 photo(
  float2 uv,
  sampler2D myImage,  // 画像：出したい画像。透けているところは、透けたまま出る
  float size,         // 大きさ 0.1..3 = 1.2：2 で、画面の高さと同じ
  float fill,         // 画面いっぱい 0..1 = 0：1 で、画面をすきまなくおおう大きさになる
  float corner        // 角の丸さ 0..1 = 0：1 で、いちばん丸くなる。正方形の画像なら、円になる
) {
  // 画像の中では、上下のはしが ±1、左右のはしが ±wide
  float wide = myImageWide, cover = max(screenEdge.x / wide, 1.0);
  float2 p = uv / max(lerp(size * 0.5, cover, fill), 0.001);
  float4 c = tex2D(myImage, p);
  if (corner <= 0.0) return c;
  float r = corner * min(wide, 1.0);
  float2 q = abs(p) - float2(wide, 1.0) + r;
  float far = length(max(q, 0.0)) - r;
  return c * (1.0 - smoothstep(-0.01, 0.0, far));
}
