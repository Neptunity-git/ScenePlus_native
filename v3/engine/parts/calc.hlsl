// 2つの数から、新しい数を作る
void calc(
  float a,          // A 0..1 = 0：1つ目の数
  float b,          // B 0..1 = 0.5：2つ目の数
  out float add,    // A + B：足し算。どちらかが大きければ大きくなる（1 で止まる）
  out float times,  // A × B：かけ算。どちらも大きいときだけ大きくなる
  out float flip    // A の逆：0 と 1 を入れ替える。「叩くと消える」のように、逆の動きにできる
) {
  add = saturate(a + b);
  times = a * b;
  flip = 1.0 - a;
}
