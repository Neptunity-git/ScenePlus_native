// 稲妻：空から落ちて、枝分かれし、しばらくのたうち回る
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// 折れ線のむら（-1〜1）。なめらかにしないので、角ばった形になる
float jag(float x, float seed) {
  float c = floor(x), f = frac(x);
  return lerp(dice(float2(c, seed)), dice(float2(c + 1.0, seed)), f) * 2.0 - 1.0;
}
// 高さ y での、稲妻の横の位置。大きな折れに、小さな折れを重ねる
float path(float y, float seed, float rough, float t, int fineness) {
  float x = 0.0, wide = 0.34 * rough, fine = 1.3;
  for (int i = 0; i < fineness; i++) {
    float k = float(i);
    // 2つの形の間を行き来して、のたうつ
    float beat = t * (1.1 + 0.5 * k) + seed, now = floor(beat), go = smoothstep(0.0, 1.0, frac(beat));
    x += wide * lerp(jag(y * fine, seed + now * 3.1 + k * 17.0), jag(y * fine, seed + now * 3.1 + 3.1 + k * 17.0), go);
    wide *= 0.52;
    fine *= 2.1;
  }
  return x;
}
// 光る線。.x は芯、.y はまわりの光
float2 glow(float d, float w) {
  d = abs(d);
  return float2(smoothstep(w, w * 0.25, d), w / (d + w) * exp(-d * 5.0) + 0.5 * exp(-d * 11.0));
}

float4 thunder(
  float2 uv,
  float3 tint,  // 光の色 = #7a5cff
  float3 hot,   // 芯の近くの色 = #8fe3ff
  float many,   // 枝の数 0..8 = 6
  float thick,  // 太さ 0.2..3 = 1
  float rough,  // 荒れぐあい 0.2..2 = 1：大きいほど、大きく折れ曲がる
  float speed,  // のたうつ速さ 0..3 = 1
  float night   // うしろの暗さ 0..1 = 0.62：明るい画面の上でも、光を見えやすくする
) {
  float hit = keyTime, seed = keyCount * 7.3 + 2.0, t = time * speed;
  // 上から下まで、いっきに走る
  float tip = 1.1 - hit * 26.0, land = saturate((hit - 0.08) * 12.0);
  float strong = 0.62 + 1.1 * exp(-hit * 5.0), w = 0.011 * thick;
  // 落ちる所。叩くたびに変わる
  float from = (dice(float2(seed, 1.0)) - 0.5) * 1.6, to = (dice(float2(seed, 2.0)) - 0.5) * 1.8;
  float down = (1.0 - uv.y) * 0.5, base = lerp(from, to, down);
  float core = 0.0, halo = 0.0;
  // 芯は細かく折れ、まわりの光は、なめらかに付いていく
  float2 g = float2(glow((uv.x - base - path(uv.y, seed, rough, t, 6)) * 0.8, w * (1.0 + 0.5 * exp(-hit * 6.0))).x, glow((uv.x - base - path(uv.y, seed, rough, t, 4)) * 0.8, w * 1.5).y);
  float reach = smoothstep(tip - 0.03, tip + 0.03, uv.y);
  core += g.x * reach;
  halo += g.y * reach;
  // 枝。幹の途中から分かれて、細くなって消える
  for (int i = 0; i < 8; i++) {
    float k = float(i);
    if (k >= many) break;
    float s = seed + k * 5.7 + 40.0, top = 0.95 - 1.35 * dice(float2(s, 3.0)), len = 0.45 + 0.75 * dice(float2(s, 4.0));
    float side = dice(float2(s, 5.0)) < 0.5 ? -1.0 : 1.0, lean = side * (0.45 + 0.75 * dice(float2(s, 6.0)));
    float go = (top - uv.y) / len;
    if (go < -0.15 || go > 1.0) continue;
    // 幹の上の、分かれる点
    float root = lerp(from, to, (1.0 - top) * 0.5) + path(top, seed, rough, t, 6);
    float x = root + lean * len * max(go, 0.0) + (path(uv.y, s, rough * 0.6, t, 6) - path(top, s, rough * 0.6, t, 6));
    float thin = saturate(1.0 - go), on = smoothstep(-0.01, 0.01, go) * smoothstep(tip - 0.03, tip + 0.03, uv.y) * (0.5 + 0.5 * smoothstep(0.35, 0.65, dice(float2(floor(t * 1.7 + k * 0.37), s)))) ;
    float2 b = glow((uv.x - x) * 0.72, w * (0.15 + 0.55 * thin));
    core += b.x * on * thin;
    halo += b.y * on * thin * 0.6;
  }
  // 落ちた所の光と、飛び散る火花
  float2 foot = float2(to + path(-1.0, seed, rough, t, 6), -1.0), v = uv - foot;
  float r = length(v * float2(0.75, 1.0));
  halo += land * (0.75 * exp(-r * 3.4) + 0.10 / (r * r * 14.0 + 0.10)) * strong;
  float spark = 0.0;
  for (int j = 0; j < 26; j++) {
    float k = float(j), born = floor(hit * 1.3 + dice(float2(k, 8.0))), age = frac(hit * 1.3 + dice(float2(k, 8.0))) * 0.77;
    float a = 0.25 + 2.65 * dice(float2(k + born * 31.0, 9.0 + seed)), fast = 1.0 + 1.9 * dice(float2(k + born * 31.0, 10.0));
    float2 go = float2(cos(a), sin(a)) * fast, p = go * age - float2(0.0, 2.2 * age * age), way = go - float2(0.0, 4.4 * age);
    float2 q = v - p, n = normalize(way);
    float along = dot(q, n);
    float d = length(q - n * clamp(along, -0.035 * fast, 0.0));
    spark += (smoothstep(0.006, 0.001, d) + 0.0016 / (d + 0.004) * exp(-d * 30.0)) * (1.0 - age / 0.77) * step(0.0, hit - 0.08);
  }
  halo *= strong;
  float3 c = tint * halo * 0.95 + hot * (halo * halo * 0.55 + spark * 1.3) + (0.75 + 0.25 * hot) * core * 1.6;
  c = 1.0 - exp(-c * 1.5);
  // 雲の下のように、上ほど暗くする
  float dark = night * smoothstep(0.0, 0.07, hit) * (0.72 + 0.28 * uv.y);
  c += tint * 0.05 * dark;
  return float4(c, max(dark, max(c.r, max(c.g, c.b))));
}
