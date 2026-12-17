// 叩くたびに、次の色に変わる
float3 nextColor(
  float3 a,       // 1つ目 = #ff3366：1回目に叩いたときの色
  float3 b,       // 2つ目 = #ffd23f：2回目に叩いたときの色
  float3 c,       // 3つ目 = #14fac8：3回目に叩いたときの色
  float3 d,       // 4つ目 = #4d7cff：4回目に叩いたときの色
  float count,    // 使う色の数 2..4 = 4：この数まで使うと、1つ目に戻る
  float seconds   // 変わる秒 0.05..2 = 0.2：前の色から、次の色に変わるまでの秒
) {
  float n = floor(count);
  float k = max(keyCount - 1.0, 0.0);
  // 0 なら1つ目、3 なら4つ目。前の色から、だんだん次の色へ
  float now = k - n * floor(k / n + 0.001);
  float before = now < 0.5 ? n - 1.0 : now - 1.0;
  float3 next = now < 0.5 ? a : now < 1.5 ? b : now < 2.5 ? c : d;
  float3 old = before < 0.5 ? a : before < 1.5 ? b : before < 2.5 ? c : d;
  if (k < 0.5) return next;
  return lerp(old, next, saturate(keyTime / seconds));
}
