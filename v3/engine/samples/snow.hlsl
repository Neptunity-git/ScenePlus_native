// 積もる雪。ウィンドウの上と、画面の下に積もる。ウィンドウと一緒に動き、急に動かすと振り落とされる。マウスでなぞると払える
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// i 番目の升目の場所。横も縦も n 個で、真ん中が 0,0。0.5 を足してから割るのは、割り算の小さな誤差で、1つずれないように
float2 tile(int i, float n) {
  float row = floor((float(i) + 0.5) / n);
  return float2(float(i) - row * n, row) - (n - 1.0) * 0.5;
}
float noise(float2 p) {
  float2 c = floor(p), f = p - c;
  f = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
// 降っている雪、1枚ぶん。.x は雪の濃さ、.y は右下のかげ
float2 flakes(float2 p, float grid, float speed, float big, float soft, float many, float seed) {
  float2 q = p * grid;
  q.y += time * speed * grid;
  q.x += seed * 3.7 + 0.35 * sin(time * 0.6 + seed + floor(q.y) * 1.3);
  float2 c = floor(q), r = float2(dice(c + seed), dice(c + seed + 17.0));
  float2 d = q - c - 0.5 - (r - 0.5) * 0.5;
  // 叩いたあと、画面の上から降りてくる
  float here = step(dice(c + seed + 41.0), many) * smoothstep(0.0, 0.2, p.y - screenEdge.y + (time + 0.15) * speed * 1.4 + 0.5 * r.x);
  float size = big * (0.55 + 0.6 * r.y), l = length(d) / size;
  return float2(smoothstep(1.0, 1.0 - soft, l) * here, saturate(0.5 - 0.6 * (d.y - d.x) / size));
}

float4 snowPile(
  float2 uv,
  sampler2D trace, // 積もったもの：「積もる」の箱をつなぐ
  float3 snow,     // 雪の色 = #fbfdff
  float3 shade,    // かげの色 = #7f9fc6
  float many,      // 降る量 0.0..1.0 = 0.55
  float speed,     // 降る速さ 0.2..2.0 = 0.7
  float twinkle    // きらめき 0.0..1.0 = 0.5
) {
  float dot1 = 1.0 / 180.0;
  // ふちのすぐ上は、覚えた絵がぼけて薄い。少し上を見て、ふちまでぴったり埋める
  float2 p = float2(uv.x, uv.y + max(dot1 * 1.3 - windowTop(uv), 0.0));
  float4 m = tex2D(trace, p);
  float rough = noise(uv * 90.0) * 0.6 + noise(uv * 210.0) * 0.4 - 0.5, thick = m.a - m.r;
  float body = smoothstep(0.40, 0.56, thick + 0.30 * rough);
  // 上に積もっている量（深いほど、かげになる）と、面の向き
  float deep = 0.0, lean = 0.0;
  for (int i = 0; i < 7; i++) {
    float k = float(i) + 0.4 + 0.8 * rough, far = 0.010 * k + 0.0016 * k * k;
    float2 q = p + float2(0.0, far);
    deep += saturate(tex2D(trace, q).a) / 7.0;
    if (i > 0 && i < 4) lean += (tex2D(trace, p + float2(0.012 * k, 0.4 * far)).a - tex2D(trace, p - float2(0.012 * k, 0.4 * far)).a) / 3.0;
  }
  float puff = noise(uv * 14.0) * 0.6 + noise(uv * 37.0) * 0.4 - 0.5;
  float light = saturate(1.0 - 0.72 * pow(deep, 0.8) + 0.20 * lean + 0.16 * puff * deep + 0.07 * rough);
  float3 c = lerp(shade, snow, saturate(0.34 + 0.72 * light));
  float2 spot = floor(uv * 150.0);
  c += snow * twinkle * 1.2 * step(0.984, dice(spot)) * pow(0.5 + 0.5 * sin(time * 1.6 + 40.0 * dice(spot + 5.0)), 10.0) * smoothstep(0.5, 0.1, length(frac(uv * 150.0) - 0.5));
  float4 o = float4(saturate(c) * body, body);

  // 積もった雪が、下に落とすかげ
  float4 near = tex2D(trace, uv + float2(0.003, 0.012)), over = tex2D(trace, uv + float2(0.006, 0.030));
  float under = saturate(0.6 * (near.a - near.r) + 0.4 * (over.a - over.r)) * (1.0 - body) * 0.26;
  o += float4(shade * 0.45, 1.0) * under * (1.0 - o.a);

  // 飛んでいる雪。濃い所はかたまりに、うすい所は粉に見せる
  float fly = 0.0, over2 = 0.0;
  for (int i = 0; i < 9; i++) {
    float2 at = tile(i, 3.0);
    float t = min(tex2D(trace, uv + at * dot1 * 1.4).r, 1.0);
    fly += t / 9.0;
    over2 += t * at.y / 3.0;
  }
  float grain = noise(uv * 120.0 + time * 3.0) * 0.6 + noise(uv * 260.0) * 0.4;
  float clod = smoothstep(0.40, 0.56, fly + 0.34 * (grain - 0.5)), haze = 0.75 * smoothstep(0.0, 0.35, fly) * (0.35 + 0.8 * grain);
  o = lerp(o, float4(lerp(shade, snow, saturate(0.72 - 0.30 * over2 + 0.35 * (grain - 0.5))), 1.0), max(clod, haze) * (1.0 - 0.5 * body));

  // 降っている雪。遠いものほど小さく、ゆっくり
  for (int k = 0; k < 4; k++) {
    float n = float(k), close = n < 2.5 ? n * 0.5 : 2.6;
    float2 f = flakes(uv, 14.0 / (1.0 + close * 1.4), speed * (0.42 + 0.36 * close), 0.12, n < 2.5 ? 0.85 : 0.99, many * (1.0 - 0.17 * n), 3.0 + n * 11.0);
    o = lerp(o, float4(lerp(snow, shade, 0.12 + 0.30 * f.y), 1.0), f.x * (n < 2.5 ? 0.80 + 0.10 * n : 0.45));
  }
  return o;
}
