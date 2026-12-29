// コケの生えた石。触った所にコケが広がり、花が咲く。時間がたつと、石のすき間へもどっていく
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
float2 turn(float2 p, float a) {
  float c = cos(a), s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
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
// 石の高さ。.x は高さ、.y は石のすき間までの距離、.z は石ごとのでたらめな数
float3 rock(float2 p) {
  float2 q = p + 0.16 * (float2(noise(p * 2.3), noise(p * 2.3 + 40.0)) - 0.5) + 0.03 * (float2(noise(p * 11.0), noise(p * 11.0 + 9.0)) - 0.5);
  float3 c = cells(q);
  float dome = smoothstep(0.0, 0.16, c.x) * 0.75 + 0.25 * smoothstep(0.0, 0.45, c.x);
  return float3(dome * (0.75 + 0.35 * c.z), c.x, c.z);
}
float skin(float2 p) {
  return 0.55 * cloud(p * 3.1) + 0.12 * noise(p * 34.0) + 0.05 * noise(p * 90.0);
}
// コケのかたまりの、まるい盛り上がり
float cushion(float2 p) {
  float2 c = floor(p), f = p - c;
  float v = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    float2 g = float2(float(i), float(j)), r = float2(dice(c + g), dice(c + g + 23.0)), d = g + r - f;
    v = max(v, (1.0 - dot(d, d) * (1.1 + 0.9 * r.y)) * (0.75 + 0.35 * r.x));
  }
  return max(v, 0.0);
}
float bed(float2 p) {
  return 0.62 * cushion(p * 5.0) + 0.38 * cushion(p * 12.0 + 7.0);
}
// 小さな花。.x は花の中か、.y は真ん中からの距離、.z は花びらの影、.w は花ごとのでたらめな数
float4 bloom(float2 p, float grow, float seed) {
  float2 c = floor(p), r = float2(dice(c + seed), dice(c + seed + 9.0));
  float when = 0.42 + 0.42 * dice(c + seed + 77.0), size = (0.20 + 0.12 * r.x) * smoothstep(when, when + 0.14, grow) * step(dice(c + seed + 51.0), 0.55);
  float2 d = p - c - 0.32 - 0.36 * r;
  if (size < 0.01) return float4(0.0, 0.0, 0.0, 0.0);
  float a = atan2(d.y, d.x) + r.y * 6.28318 + 0.15 * sin(time * 0.8 + r.x * 9.0), l = length(d) / size;
  float leafs = 0.66 + 0.34 * abs(cos(a * 2.5)), shade = length(d + float2(-0.03, 0.045)) / size;
  return float4(smoothstep(leafs, leafs - 0.14, l), l, smoothstep(1.35, 0.4, shade), r.x);
}

float4 mossyRock(
  float2 uv,
  sampler2D trace,  // 触った跡：「触った跡」の箱をつなぐと、触った所にコケが生える
  float3 stoneDark, // 石の暗い色 = #2c3038
  float3 stoneLight,// 石の明るい色 = #9a958c
  float3 moss,      // コケの色 = #6c8f24
  float3 deepMoss,  // コケの奥の色 = #12290c
  float3 flower,    // 花の色 = #fff4fa
  float fine,       // 石の細かさ 0.6..4.0 = 1.5：大きいほど、石が小さくなる
  float fur,        // コケの長さ 0.2..2.0 = 1.0
  float base,       // 初めのコケ 0.0..1.0 = 0.3：触る前から、すき間に生えている量
  float bare        // 石を消す 0.0..1.0 = 0.0：1 にすると、コケだけが画面に生える
) {
  float2 p = uv * fine;
  // 跡のふちを、でこぼこにする。まるい筆の形のままだと、生えたように見えない
  float2 stray = float2(cloud(uv * 5.0 + 3.0), cloud(uv * 5.0 + 60.0)) - 0.5;
  float4 mark = tex2D(trace, uv + 0.26 * stray + 0.025 * (float2(noise(uv * 38.0), noise(uv * 38.0 + 21.0)) - 0.5));
  float e = 0.004;
  float3 s = rock(p), sx = rock(p + float2(e, 0.0)), sy = rock(p + float2(0.0, e));
  float h = s.x * 0.22 + 0.05 * skin(p), hx = sx.x * 0.22 + 0.05 * skin(p + float2(e, 0.0)), hy = sy.x * 0.22 + 0.05 * skin(p + float2(0.0, e));
  float3 n = normalize(float3(h - hx, h - hy, e * 1.15)), key = normalize(float3(-0.55, 0.62, 0.55));
  float tone = cloud(p * 1.7 + s.z * 20.0), speck = noise(p * 75.0);
  float3 stone = lerp(stoneDark, stoneLight, saturate(0.20 + 0.45 * s.z + 0.75 * (tone - 0.45) + 0.30 * (speck - 0.5)));
  // 地衣：石につく、うすい色のしみ
  float spot = smoothstep(0.60, 0.68, cloud(p * 4.2 + 50.0)) * smoothstep(0.25, 0.6, noise(p * 26.0));
  stone = lerp(stone, stoneLight * float3(0.98, 1.04, 0.86), 0.45 * spot);
  float hollow = smoothstep(0.0, 0.14, s.y);
  float3 c = stone * (0.16 + 1.15 * saturate(dot(n, key))) * (0.25 + 0.75 * hollow);
  c += 0.10 * stoneLight * pow(saturate(dot(n, normalize(key + float3(0.0, 0.0, 1.0)))), 22.0);
  // コケの厚さ：すき間ほど、初めから生えている。触った所は、まわりへ広がりながら厚くなる
  float patchy = cloud(p * 3.4 + 13.0), seam = base * (smoothstep(0.13, 0.0, s.y) * (0.5 + 0.7 * patchy) + 0.45 * smoothstep(0.54, 0.72, patchy));
  float grow = smoothstep(0.06, 0.62, max(mark.a, 1.3 * mark.b) + 0.75 * (patchy - 0.5) * (1.0 - mark.a) - 0.22 * hollow * (1.0 - mark.a));
  float full = saturate(max(seam, grow)), over = smoothstep(0.04, 0.55, full);
  float mound = bed(p / fine * 1.6), mx = bed((p + float2(0.012, 0.0)) / fine * 1.6), my = bed((p + float2(0.0, 0.012)) / fine * 1.6);
  float3 mn = normalize(float3((mound - mx) * over, (mound - my) * over, 0.05));
  // 毛の1本ずつ。上の層から順に探して、初めに当たったものを描く
  float tall = over * (0.35 + 0.75 * mound) * fur, hit = 0.0, level = 0.0, one = 0.0;
  float2 droop = float2(0.10, -0.55) + 0.9 * (float2(noise(uv * 5.0), noise(uv * 5.0 + 19.0)) - 0.5);
  // 2つの組を、向きと大きさを変えて重ねる。1組だけだと、点が並んで見える
  for (int i = 0; i < 15; i++) {
    float up = 1.0 - (float(i) + 0.5) / 15.0;
    float2 at = uv - droop * up * up * 0.030 * tall;
    for (int m = 0; m < 2; m++) {
      float w = float(m);
      float2 q = turn(at, 0.62 - 1.75 * w) * (112.0 + 37.0 * w) + 40.0 * w, k = floor(q), r = float2(dice(k), dice(k + 13.0)), d = q - k - 0.5 - 0.55 * (r - 0.5);
      float grown = tall * (0.30 + 0.85 * dice(k + 71.0));
      if (hit < 0.5 && up < grown && length(d) < 0.46 * sqrt(saturate(1.0 - up / max(grown, 0.001))) + 0.06) { hit = 1.0; level = up; one = r.x; }
    }
    if (hit > 0.5) break;
  }
  float sun = saturate(dot(mn, key)), depth = saturate(level / max(tall, 0.05));
  float3 leaf = moss * lerp(float3(0.78, 0.92, 0.80), float3(1.22, 1.02, 0.80), smoothstep(0.35, 0.68, cloud(uv * 2.6 + 80.0)));
  float3 green = lerp(deepMoss, leaf * (0.66 + 0.6 * one), smoothstep(0.05, 0.95, depth * (0.55 + 0.5 * mound)));
  green = lerp(green, leaf * float3(1.50, 1.30, 0.85) + 0.05, 0.55 * smoothstep(0.72, 1.0, depth) * sun);
  green *= 0.32 + 1.05 * sun + 0.18 * depth;
  float fall = smoothstep(0.02, 0.30, full); // コケのまわりに落ちる影
  c *= 1.0 - 0.62 * fall * (1.0 - hit);
  c = lerp(c, green, hit);
  // 花：よく触った所にだけ咲く
  float open = mark.a * over * smoothstep(0.40, 0.56, noise(uv * 2.4 + 5.0) * 0.7 + 0.3 * noise(uv * 6.0));
  float4 f = bloom(uv * 7.6 + 3.0, open, 2.0), g = bloom(uv * 13.0 + 30.0, open, 6.0);
  if (g.x > f.x) f = g;
  c *= 1.0 - 0.55 * max(f.z, g.z) * (1.0 - f.x);
  float3 petals = flower * (0.62 + 0.42 * smoothstep(0.1, 0.9, f.y)) * lerp(float3(1.0, 1.0, 1.0), float3(1.0, 0.82, 0.93), f.w);
  petals = lerp(petals, float3(1.0, 0.74, 0.12) * (1.1 - 0.5 * f.y), smoothstep(0.30, 0.22, f.y));
  c = lerp(c, petals * (0.75 + 0.35 * sun), f.x);
  float a = spread(uv) * lerp(1.0, saturate(max(hit, f.x) + 0.45 * fall * smoothstep(0.02, 0.2, mark.a)), bare);
  return float4(film(c * 1.12) * a, a);
}
