// カメラの前で動いた所が、白く残る絵。手を振ると、手の通った跡が付く。「触った跡」の代わりに、素材につなげる
float4 cameraTrace(
  float2 uv,
  sampler2D cameraImage,   // いま、カメラに映っている絵
  sampler2D cameraBefore,  // その1つ前に映った絵
  sampler2D lastFrame,     // 1コマ前の、この箱の絵
  float back,   // 消えるまでの秒 0.1..10 = 1：動いた跡が、消えるまでの長さ
  float sense,  // 感じやすさ 0..1 = 0.5：大きいほど、小さな動きでも跡が付く。暗い部屋でちらつくときは、小さくする
  float blur    // にじみ 0..1 = 0.3：大きいほど、跡のふちが、まわりへ広がる
) {
  float wide = cameraImageWide, cover = max(screenEdge.x / wide, 1.0);
  float moved = 0.0, beside = 0.0;
  for (int i = 0; i < 4; i++) {
    // まわりの4点の平均で比べて、カメラのざらつきを消す
    float a = 1.5708 * float(i) + 0.785;
    float2 way = float2(cos(a), sin(a));
    float2 p = uv / cover + way * 0.012;
    float3 change = abs(tex2D(cameraImage, p).rgb - tex2D(cameraBefore, p).rgb);
    moved += (change.r + change.g + change.b) / 12.0;
    beside += tex2D(lastFrame, uv + way * 0.02).a / 4.0;
  }
  float least = lerp(0.14, 0.015, sense);
  float now = smoothstep(least, least * 2.5, moved);
  float was = lerp(tex2D(lastFrame, uv).a, beside, blur * 0.3);
  float left = saturate(was - 1.0 / (60.0 * max(back, 0.05)));
  float a = max(now, left);
  return float4(a, a, a, a);
}
