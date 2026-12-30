// カメラに映ったものを、鏡のように左右を逆にして出す
float4 cameraPicture(
  float2 uv,
  sampler2D cameraImage,  // いま、カメラに映っている絵
  float size,             // 大きさ 0.1..3 = 1：2 で、画面の高さと同じ
  float fill,             // 画面いっぱい 0..1 = 1：1 で、画面をすきまなくおおう大きさになる
  float corner            // 角の丸さ 0..1 = 0：1 で、いちばん丸くなる
) {
  // カメラの絵の中では、上下のはしが ±1、左右のはしが ±wide
  float wide = cameraImageWide, cover = max(screenEdge.x / wide, 1.0);
  float2 p = uv / max(lerp(size * 0.5, cover, fill), 0.001);
  float4 c = tex2D(cameraImage, p);
  if (corner <= 0.0) return c;
  float r = corner * min(wide, 1.0);
  float2 q = abs(p) - float2(wide, 1.0) + r;
  float far = length(max(q, 0.0)) - r;
  return c * (1.0 - smoothstep(-0.01, 0.0, far));
}
