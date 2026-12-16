// 2つの色を、好きな割合でまぜる
float3 mixColor(
  float3 a,    // 色 A = #14fac8：割合が 0 のときの色
  float3 b,    // 色 B = #ff00ff：割合が 1 のときの色
  float rate   // B の割合 0..1 = 0.5：0 で色 A、1 で色 B、間ならまざった色
) {
  return lerp(a, b, rate);
}
