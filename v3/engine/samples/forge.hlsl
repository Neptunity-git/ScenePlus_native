// みがいた鉄板。触った所が、赤く焼けて溶ける。冷めると、焼き色を残して固まる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
float noise(float2 p) {
  // frac(p) と書くと、ますの境目で、計算の細かい誤差が細い線になって見える
  float2 c = floor(p), f = p - c;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
float cloud(float2 p) {
  float v = 0.0, high = 0.5;
  for (int i = 0; i < 6; i++) {
    v += high * noise(p);
    p = float2(1.6 * p.x + 1.2 * p.y, 1.6 * p.y - 1.2 * p.x) + 7.3;
    high *= 0.5;
  }
  return v * 1.016;
}
float2 flow(float2 p, float t) {
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    p += 0.45 * sin(p.yx * 1.4 + float2(t + k * 1.7, 1.3 * k - t * 0.8));
  }
  return p;
}
float3 cells(float2 p) {
  float2 c = floor(p), f = p - c, best = float2(0.0, 0.0), bestAt = float2(0.0, 0.0);
  float near = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    float2 g = float2(float(i), float(j)), r = g + 0.1 + 0.8 * float2(dice(c + g), dice(c + g + 57.3)) - f;
    if (dot(r, r) < near) { near = dot(r, r); best = r; bestAt = g; }
  }
  float edge = 9.0;
  for (int n = -2; n <= 2; n++) for (int m = -2; m <= 2; m++) {
    float2 g = bestAt + float2(float(m), float(n)), r = g + 0.1 + 0.8 * float2(dice(c + g), dice(c + g + 57.3)) - f;
    if (dot(r - best, r - best) > 0.0001) edge = min(edge, dot(0.5 * (best + r), normalize(r - best)));
  }
  return float3(edge, sqrt(near), dice(c + bestAt + 11.7));
}
float studio(float3 d) {
  float up = d.y * 0.5 + 0.5;
  float v = 0.03 + 0.34 * smoothstep(0.46, 1.0, up);
  v += 1.15 * smoothstep(0.60, 0.65, up) * smoothstep(0.88, 0.80, up) * smoothstep(-0.95, -0.2, d.x + 0.4 * d.y);
  v += 0.75 * smoothstep(0.05, 0.0, abs(d.x - 0.55 + 0.2 * d.y)) * smoothstep(-0.7, 0.3, d.y);
  return v + 0.30 * smoothstep(0.44, 0.30, up) * smoothstep(0.10, 0.26, up);
}
float3 film(float3 c) {
  c = max(c, 0.0);
  float m = max(c.r, max(c.g, max(c.b, 0.0001)));
  // 色ごとに収めると白っぽくなるので、いちばん明るい色に合わせて収めたものを、多めに混ぜる
  return lerp(1.0 - exp(-c * 1.5), c * (1.0 - exp(-m * 1.5)) / m, 0.65);
}
float spread(float2 uv) {
  return smoothstep(0.0, 0.05, keyTime * 4.0 + 0.05 - length(uv) + 0.25 * (noise(uv * 3.0 + keyCount * 7.0) - 0.5));
}
// 熱い金属の色。0 は光らない、0.4 は赤、0.7 はだいだい、1 は黄白
float3 heat(float t, float3 glow) {
  t = saturate(t);
  float3 c = glow * float3(1.0, 0.55, 0.40) * smoothstep(0.02, 0.45, t) * 0.55;
  c += glow * float3(1.0, 1.15, 0.8) * smoothstep(0.30, 0.75, t) * 0.95;
  return c + float3(1.5, 1.45, 0.62) * smoothstep(0.55, 1.05, t) * 1.5;
}
// 焼き色：熱くなった鉄にのこる、わら色・紫・青
float3 temper(float x) {
  float3 straw = float3(1.00, 0.70, 0.28), plum = float3(0.62, 0.22, 0.55), blue = float3(0.16, 0.34, 0.85), pale = float3(0.55, 0.72, 0.80);
  float3 c = lerp(float3(1.0, 1.0, 1.0), straw, smoothstep(0.02, 0.22, x));
  c = lerp(c, plum, smoothstep(0.22, 0.42, x));
  c = lerp(c, blue, smoothstep(0.40, 0.62, x));
  return lerp(c, pale, smoothstep(0.66, 0.95, x));
}
// 溶けた面の高さ
float melt(float2 p, float t) {
  float2 q = flow(p * 1.5, t);
  return 0.65 * noise(q * 1.8) + 0.35 * noise(q * 4.1 + 7.0);
}

float4 forge(
  float2 uv,
  sampler2D trace, // 触った跡：「触った跡」の箱をつなぐと、触った所が熱くなって溶ける
  float3 metal,    // 金属の色 = #8d929c
  float3 glow,     // 焼けた色 = #ff5a10
  float fine,      // 磨いた跡の細かさ 0.3..3.0 = 1.0
  float tint,      // 焼き色 0.0..1.0 = 0.85：冷めたあとに残る、虹のような色
  float hole,      // 穴 0.0..1.0 = 0.0：大きいほど、いちばん熱い所に穴があいて、うしろの画面が見える
  float speed      // 溶けた所の流れ 0.0..2.0 = 0.6
) {
  float4 mark = tex2D(trace, uv);
  float e = 0.006, t = time * speed;
  float wob = 0.12 * (cloud(uv * 7.0) - 0.5), T = mark.a + wob * smoothstep(0.02, 0.3, mark.a) * smoothstep(1.0, 0.7, mark.a), old = saturate(mark.r), warm = saturate(mark.b);
  float2 dT = float2(tex2D(trace, uv + float2(e, 0.0)).a - tex2D(trace, uv - float2(e, 0.0)).a, tex2D(trace, uv + float2(0.0, e)).a - tex2D(trace, uv - float2(0.0, e)).a) / (2.0 * e);
  float liquid = smoothstep(0.40, 0.58, T), crust = smoothstep(0.08, 0.26, T) * (1.0 - liquid);
  // 固まっている面：横に磨いた鉄板。光は、磨いた向きと直角の、縦の帯になる
  float brush = noise(float2(uv.x * 3.0, uv.y * 260.0) * fine) * 0.5 + noise(float2(uv.x * 9.0 + 7.0, uv.y * 610.0) * fine) * 0.5, stain = cloud(uv * 1.7 + 4.0);
  float bandAt = uv.x + 0.10 * (brush - 0.5) + 0.12 * sin(time * 0.17), band = exp(-pow(abs(bandAt + 0.55) * 1.9, 2.0)) + 0.55 * exp(-pow(abs(bandAt - 0.95) * 3.2, 2.0));
  float scratch = smoothstep(0.985, 1.0, noise(float2(uv.x * 1.6 + 0.12 * uv.y, uv.y * 95.0 + uv.x * 4.0))) * noise(uv * 3.0 + 60.0);
  // 溶けた面と、固まったあとのうねり
  float m0 = melt(uv * 2.2, t);
  float2 wave = float2(melt(uv * 2.2 + float2(0.02, 0.0), t) - m0, melt(uv * 2.2 + float2(0.0, 0.02), t) - m0) / 0.02;
  float scar = smoothstep(0.10, 0.5, old) * (1.0 - liquid);
  float2 slope = wave * (0.40 * liquid + 0.07 * scar) + dT * 0.085 * smoothstep(0.02, 0.3, T);
  float3 n = normalize(float3(-slope, 1.0)), r = reflect(normalize(float3(uv * 0.30, -1.0)), n);
  float room = studio(r), side = dot(n, normalize(float3(-0.55, 0.7, 0.45)));
  float3 steel = metal * (0.17 + 0.62 * band * (1.0 - 0.5 * scar)) * (0.80 + 0.40 * lerp(brush, 0.5 + 0.35 * (noise(uv * 60.0) - 0.5), 0.75 * scar)) * (0.78 + 0.44 * stain);
  steel += metal * (0.16 * room * scar + 0.10 * scar * (m0 - 0.4) + 0.30 * scratch * (1.0 - scar)) + metal * 0.9 * (side - 0.45) * smoothstep(0.0, 0.15, abs(side - 0.4495));
  // 焼き色：熱が伝わったまわりに、輪になって出る。冷めたあとは、溶けた所に残る
  float burnt = saturate(max(warm * 1.55, old * 0.95) + 0.26 * (stain - 0.5) + 0.14 * scar * (m0 - 0.5));
  steel *= lerp(float3(1.0, 1.0, 1.0), temper(burnt) * 1.25 + 0.22, 0.80 * tint * smoothstep(0.03, 0.12, burnt));
  steel += temper(saturate(burnt + 0.25 * (side - 0.45))) * 0.09 * scar * tint * (0.5 + 0.5 * band);
  // 冷めかけ：黒い皮が張って、すき間だけが光る
  float3 plates = cells(uv * 8.0 + 0.7 * float2(noise(uv * 6.0), noise(uv * 6.0 + 30.0)));
  float seam = smoothstep(0.03 + 0.16 * saturate(T * 2.0 - 0.1), 0.0, plates.x) * smoothstep(9.0, 3.0, length(dT));
  float3 skin = metal * (0.07 + 0.30 * room) * (0.55 + 0.8 * plates.z), c = lerp(steel, skin, 0.85 * crust);
  // 溶けた面：流れのむらで、白い芯から赤いふちまで変わる
  float hot = lerp(T * (0.55 + 0.75 * seam), 0.28 + 0.42 * smoothstep(0.42, 0.95, T) + 1.25 * (m0 - 0.47) + 0.10 * (noise(flow(uv * 5.0, t * 1.4) * 2.6) - 0.5), liquid);
  float shine = lerp(crust * (0.16 + 1.0 * seam) * smoothstep(0.10, 0.45, T), 1.0, liquid);
  c = lerp(c, float3(0.03, 0.01, 0.01), liquid) + heat(hot, glow) * shine;
  c += liquid * float3(1.0, 0.86, 0.66) * 0.22 * room * room;
  // まわりの鉄板も、照らされる
  c += glow * (0.55 * warm * warm + 0.10 * warm) * (1.0 - liquid) * (0.45 + 0.75 * brush) * smoothstep(0.10, 0.75, max(warm, T)) * (1.0 - 0.7 * crust);
  float melted = T + 0.10 * (m0 - 0.5), at = 1.02 - 0.42 * hole, open = step(0.01, hole) * smoothstep(at, at + 0.025, melted), lip = step(0.01, hole) * smoothstep(at - 0.13, at, melted) * (1.0 - open);
  c += float3(1.0, 0.72, 0.30) * lip * 0.8;
  float a = spread(uv) * (1.0 - open);
  return float4(film(c) * a, a);
}
