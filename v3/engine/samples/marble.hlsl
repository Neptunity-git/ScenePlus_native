// 墨流し：水に浮かべた墨を、次の一滴が押し広げる
float dice(float n) {
  return frac(sin(n * 91.345) * 47453.5453);
}
float paper(float2 p) {
  float2 c = floor(p), f = frac(p);
  f = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(dice(c.x + c.y * 57.0), dice(c.x + 1.0 + c.y * 57.0), f.x), lerp(dice(c.x + c.y * 57.0 + 57.0), dice(c.x + c.y * 57.0 + 58.0), f.x), f.y);
}
// 何番目のしずくか（その場所で、いちばん上に見えているもの）。何も無ければ -1
float inkAt(float2 p, float t, float size, float comb) {
  // 息を吹きかけて、水面をゆらす
  p.x += comb * 0.28 * sin(p.y * 2.1 + time * 0.21) + comb * 0.09 * sin(p.y * 5.3 - time * 0.33);
  p.y += comb * 0.24 * sin(p.x * 1.7 - time * 0.17) + comb * 0.08 * sin(p.x * 6.1 + time * 0.27);
  // 叩いた一滴が、真ん中を大きく押し広げる
  float push = 0.5 * (1.0 - exp(-keyTime * 7.0)) * exp(-keyTime * 0.9);
  float d2 = dot(p, p);
  if (d2 < push * push) return -1.0;
  p *= sqrt(max(1.0 - push * push / max(d2, 0.0001), 0.0));
  // 新しいしずくから順に、「押される前は、どこにいたか」へ、さかのぼる
  float now = floor(t), part = frac(t);
  for (int i = 0; i < 64; i++) {
    float k = now - float(i);
    if (k < 0.0) break;
    float grow = i == 0 ? sqrt(part) : 1.0, old = i == 63 ? 1.0 - part : 1.0;
    // 8滴ずつ、同じ所に落とす。色の輪が重なる
    float spot = floor(k / 8.0);
    float2 at = float2((dice(spot + 0.3) - 0.5) * 3.0, (dice(spot + 7.7) - 0.5) * 1.7);
    float r = size * (0.6 + 0.7 * dice(k + 2.2)) * grow * old;
    float2 v = p - at;
    float d = dot(v, v);
    if (d < r * r) return k;
    p = at + v * sqrt(max(1.0 - r * r / d, 0.0));
  }
  return -1.0;
}

float4 suminagashi(
  float2 uv,
  float3 ink,    // 墨 = #14213d：いちばん多い色
  float3 second, // 二つ目の色 = #c8324a：差し色
  float3 third,  // 三つ目の色 = #2f8f9d：差し色
  float3 washi,  // 紙の色 = #f6efe0：何も無い所の色
  float size,    // しずくの大きさ 0.05..0.5 = 0.26：大きいほど、太いしまになる
  float comb,    // 水のゆれ 0..1.5 = 0.7：大きいほど、しまがうねる
  float speed,   // 落とす速さ 0.2..6 = 2：1秒に何滴落とすか
  float sheet    // 紙の濃さ 0..1 = 1：0 にすると、墨だけが浮かぶ
) {
  float t = 66.0 + time * speed;
  float3 c = float3(0.0, 0.0, 0.0);
  float a = 0.0, px = 0.7 * length(fwidth(uv));
  // 1つの点を4か所で見て、ふちをなめらかにする
  for (int i = 0; i < 4; i++) {
    float2 off = float2(i < 2 ? -0.25 : 0.25, (i == 0 || i == 3) ? -0.25 : 0.25) * px;
    float k = inkAt(uv + off, t, size, comb), kind = frac(k / 2.0) * 2.0;
    if (k < 0.0 || kind > 0.5) { c += washi * sheet; a += sheet; }
    else {
      float pick = dice(k + 5.5);
      float3 paint = pick < 0.56 ? ink : pick < 0.80 ? second : third;
      // 墨のうすい所と濃い所
      paint = lerp(paint, washi, 0.28 * dice(k + 9.1) * sheet);
      c += paint;
      a += 1.0;
    }
  }
  c *= 0.25;
  a *= 0.25;
  // 紙のせんい
  float grain = paper(uv * float2(210.0, 30.0)) * 0.5 + paper(uv.yx * float2(190.0, 24.0) + 9.0) * 0.5;
  c *= 0.93 + 0.12 * grain;
  // 紙が、真ん中からぬれて広がる
  float wet = smoothstep(0.0, 0.35, keyTime * 4.5 - length(uv) + 0.25 * paper(uv * 5.0));
  return float4(c, a) * wet;
}
