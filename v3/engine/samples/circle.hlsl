// 魔法陣：輪・星・読めない文字が、線を引くように現れて回る
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
float2 turn(float2 p, float a) {
  float c = cos(a), s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
}
// 光る線。d は線までの距離、w は線の太さ
float neon(float d, float w) {
  d = abs(d);
  return smoothstep(w * 1.6, w * 0.4, d) + 0.30 * w / (d + w * 1.5) * exp(-d * 9.0);
}
// 線を引いている途中か。a は角度、go は進みぐあい
float drawn(float2 p, float go) {
  float a = frac(atan2(p.x, p.y) / 6.28318 + 1.0);
  return smoothstep(0.0, 0.02, go * 1.04 - a);
}
float bar(float2 p, float2 a, float2 b) {
  float2 v = p - a, w = b - a;
  return length(v - w * saturate(dot(v, w) / max(dot(w, w), 0.0001)));
}
// 角が n 個の星。skip つ飛ばしに、角を結ぶ
float star(float2 p, float n, float skip, float r) {
  float d = 9.0, inner = r * cos(3.14159 * skip / n), reach = r * sin(3.14159 * skip / n);
  for (int i = 0; i < 9; i++) {
    if (float(i) >= n) break;
    float a = 6.28318 * float(i) / n;
    float2 m = float2(sin(a), cos(a)), s = float2(m.y, -m.x);
    float along = dot(p, s);
    d = min(d, length(float2(dot(p, m) - inner, along - clamp(along, -reach, reach))));
  }
  return d;
}
// 輪に沿って並ぶ、読めない文字。3×3 の点を、でたらめな線で結ぶ
float rune(float2 p, float r, float tall, float n, float seed) {
  float a = atan2(p.x, p.y) / 6.28318 * n, id = floor(a);
  float2 q = float2((frac(a) - 0.5) * 6.28318 * r / n, length(p) - r) / tall;
  id = id - n * floor(id / n) + seed;
  float d = 9.0;
  float2 last = float2(floor(dice(float2(id, 0.5)) * 3.0) - 1.0, -1.0) * float2(0.30, 0.45);
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    float2 next = float2(floor(dice(float2(id, k + 1.3)) * 3.0) - 1.0, floor(dice(float2(id, k + 7.9)) * 3.0) - 1.0) * float2(0.30, 0.45);
    // となりの点へは、まっすぐか、かぎ形に
    if (dice(float2(id, k + 3.3)) < 0.72) d = min(d, bar(q, last, next));
    last = next;
  }
  return d * tall;
}

float4 magicCircle(
  float2 uv,
  float3 main_,  // 線の色 = #ffb347
  float3 sub,    // 文字の色 = #ff4d8d
  float3 heart,  // 真ん中の光 = #fff1cf
  float size,    // 大きさ 0.3..1.6 = 0.9
  float corners, // 星の角 5..9 = 7：5 で五芒星、7 で七芒星
  float speed,   // 回る速さ -2..2 = 0.36：マイナスで逆に回る
  float draw,    // 描く速さ 0.3..5 = 1.4：現れるのにかかる速さ
  float haze,    // もやの光 0..1 = 0.5
  float night    // うしろの暗さ 0..1 = 0.8：明るい所に出すとき、線を見えやすくする
) {
  float go = keyTime * draw, spin = time * speed, n = floor(corners + 0.5), w = 0.0045 / size;
  // 描き終わると、いちど強く光る
  float flash = exp(-abs(go - 1.5) * 5.0) + 0.35 * exp(-keyTime * 5.0);
  float2 p = uv / size;
  float r = length(p);
  float2 a = turn(p, spin), b = turn(p, -spin * 1.5), c = turn(p, spin * 0.5);
  float gold = 0.0, pink = 0.0;
  // 外がわの輪と、目もり
  gold += neon(r - 0.97, w * 1.8) * drawn(a, go);
  gold += neon(r - 0.93, w * 0.8) * drawn(-a, go);
  float tick = atan2(a.x, a.y) / 6.28318 * 72.0, long_ = step(0.5, frac(floor(tick + 0.5) / 6.0 + 0.001) * 6.0);
  gold += 0.8 * smoothstep(w * 1.7, w * 0.6, abs(frac(tick + 0.5) - 0.5) * 6.28318 * r / 72.0) * smoothstep(0.004, 0.0, abs(r - lerp(0.895, 0.905, long_)) - lerp(0.035, 0.018, long_)) * drawn(a, go);
  // 文字の輪
  pink += neon(rune(b, 0.79, 0.105, 28.0, 3.0 + keyCount * 29.0), w * 1.1) * drawn(b, go - 0.25) * smoothstep(0.11, 0.08, abs(r - 0.79));
  gold += neon(r - 0.70, w) * drawn(b, go - 0.2);
  // 星。2枚を逆向きに回す
  float show = saturate(go * 1.6 - 0.6);
  gold += neon(star(a, n, 3.0 > n * 0.5 ? 2.0 : 3.0, 0.70), w * 1.2) * smoothstep(0.0, 0.1, show * 1.1 - abs(r - 0.35));
  pink += 0.75 * neon(star(b, n, 2.0, 0.44), w) * show;
  gold += neon(r - 0.44, w * 0.9) * drawn(-b, go - 0.4);
  // 角にのる、小さな輪
  float2 k = a;
  float each = 6.28318 / n, near = floor(atan2(k.x, k.y) / each + 0.5) * each;
  float2 q = k - 0.70 * float2(sin(near), cos(near));
  float small = length(q), pop = smoothstep(0.7, 1.0, go);
  gold += neon(small - 0.085 * pop, w) * pop;
  pink += neon(small - 0.055 * pop, w * 0.8) * pop + 0.7 * neon(star(turn(q, -spin * 5.0), 3.0, 1.0, 0.055), w * 0.7) * pop;
  // 真ん中の文字と光
  pink += neon(rune(c, 0.30, 0.075, 14.0, 90.0 + keyCount * 31.0), w * 0.9) * drawn(c, go - 0.5) * smoothstep(0.08, 0.055, abs(r - 0.30));
  gold += neon(r - 0.235, w * 0.8) * drawn(c, go - 0.45) + neon(r - 0.125, w * 0.8) * pop;
  gold += 0.8 * neon(star(turn(p, spin * 3.0), 4.0, 1.0, 0.235), w * 0.8) * pop;
  float beam = exp(-r * r * 60.0) * (0.55 + 0.12 * sin(time * 5.0)) * pop;
  // 立ちのぼる光のつぶ
  float dust = 0.0;
  for (int i = 0; i < 3; i++) {
    float z = float(i), grid = 7.0 + z * 4.0;
    float2 g = float2(uv.x, uv.y - time * (0.16 + 0.10 * z)) * grid + z * 17.0, cell = floor(g);
    float seed = dice(cell);
    float2 v = g - cell - 0.5 - 0.3 * float2(sin(time * 1.3 + seed * 30.0), cos(time + seed * 50.0));
    dust += step(0.62, seed) * 0.0035 / (dot(v, v) + 0.0025) * smoothstep(0.35, 0.10, length(v)) * (0.6 + 0.4 * sin(time * 7.0 + seed * 90.0));
  }
  float mist = haze * exp(-abs(r - 0.70) * 3.2) * 0.20 * saturate(go) + haze * 0.16 * exp(-r * r * 2.5) * pop;
  // 描き終わりに広がる、光の輪
  float ring = go - 1.5, wave = step(0.0, ring) * exp(-pow((r - 0.97 - ring * 1.8) * 9.0, 2.0)) * exp(-ring * 2.0);
  float3 light = main_ * (gold * (1.0 + 1.1 * flash) + mist + wave * 0.9) + sub * (pink * (1.0 + flash) + mist * 0.8);
  light += heart * (beam + 0.35 * saturate(gold - 0.75) + flash * 0.25 * exp(-r * 3.0));
  light += main_ * dust * smoothstep(1.7, 0.4, r) * saturate(go) * 0.9;
  light = 1.0 - exp(-light * 1.35);
  // うしろを少し暗くして、線を見えやすくする
  float dark = night * smoothstep(1.55, 0.85, r) * saturate(go * 2.0);
  light += sub * 0.05 * dark;
  return float4(light, max(dark, max(light.r, max(light.g, light.b))));
}
