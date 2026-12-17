// 1つの数で、虹の中から色を選ぶ
float3 rainbow(
  float place,  // 虹のどこか 0..1 = 0：0 から 1 へ動かすと、赤・黄・緑・青・紫と変わって赤に戻る
  float pale    // 白っぽさ 0..1 = 0.1：0 で鮮やか、1 で真っ白
) {
  float3 c = saturate(abs(frac(place + float3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0);
  return lerp(c, float3(1.0, 1.0, 1.0), pale);
}
