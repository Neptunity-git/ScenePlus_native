// いま、画面に映っているもの。「砕ける」「渦」「モザイク」などにつなぐと、デスクトップが、そのまま変わる
float4 desktopPicture(
  float2 uv,
  sampler2D screenImage  // いま、画面に映っている絵
) {
  return tex2D(screenImage, uv);
}
