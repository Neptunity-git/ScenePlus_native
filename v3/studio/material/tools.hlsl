//@ float dice(float2 p)：でたらめな数（0〜1）。同じ場所なら、いつも同じ数
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
//@ float noise(float2 p)：なめらかなむら（0〜1）。noise(float2(p.x * 40.0, p.y)) のように片方だけ細かくすると、繊維や木目になる
float noise(float2 p) {
  float2 c = floor(p), f = frac(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
//@ float cloud(float2 p)：大きなむらに細かいむらを重ねたもの（0〜1、真ん中は 0.5 くらい）。雲・煙・紙・石・サビに
float cloud(float2 p) {
  float v = 0.0, high = 0.5;
  for (int i = 0; i < 6; i++) {
    v += high * noise(p);
    p = float2(1.6 * p.x + 1.2 * p.y, 1.6 * p.y - 1.2 * p.x) + 7.3;
    high *= 0.5;
  }
  return v * 1.016;
}
//@ float2 flow(float2 p, float t)：場所 p を、液体のように流してゆがめた場所。cloud(flow(p, time * 0.2)) のように、ほかの道具に渡す前に使う。cells や hexes のような、はっきりした線や区切りに使うと、引きのばされて筋に見えるので、cloud か noise だけに使う
float2 flow(float2 p, float t) {
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    p += 0.45 * sin(p.yx * 1.4 + float2(t + k * 1.7, 1.3 * k - t * 0.8));
  }
  return p;
}
//@ float3 cells(float2 p)：割れたガラスのような区切り。.x は区切りの線までの距離（線の上が 0、真ん中は 0.4 くらい）、.y はかけらの真ん中までの距離、.z はかけらごとのでたらめな数（0〜1）
float3 cells(float2 p) {
  float2 c = floor(p), f = frac(p), best = float2(0.0, 0.0), bestAt = float2(0.0, 0.0);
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
//@ float3 hexes(float2 p)：六角形のます目。.x はふちまでの距離（ふちが 0、真ん中が 0.5）、.y は真ん中までの距離、.z はますごとのでたらめな数（0〜1）
float3 hexes(float2 p) {
  float2 s = float2(1.0, 1.7320508), a = p - s * floor(p / s + 0.5), b = p - s * (floor(p / s) + 0.5);
  float2 v = dot(a, a) < dot(b, b) ? a : b, q = abs(v);
  return float3(0.5 - max(q.x, 0.5 * q.x + 0.8660254 * q.y), length(v), dice(floor((p - v) * 2.0 + 0.5)));
}
//@ float2 turn(float2 p, float a)：場所 p を、角度 a（ラジアン）だけ回した場所
float2 turn(float2 p, float a) {
  float c = cos(a), s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
}
//@ float stroke(float2 p, float2 a, float2 b)：点 a と点 b を結ぶ線までの距離
float stroke(float2 p, float2 a, float2 b) {
  float2 v = p - a, w = b - a;
  return length(v - w * saturate(dot(v, w) / max(dot(w, w), 0.0001)));
}
//@ float neon(float d, float w)：線までの距離 d と、線の太さ w（0.005 くらい）から、にじんで光る線の明るさ
float neon(float d, float w) {
  d = abs(d);
  return smoothstep(w * 1.6, w * 0.4, d) + 0.3 * w / (d + w * 1.5) * exp(-d * 9.0);
}
//@ float studio(float3 d)：向き d に見える、撮影スタジオの明かり（数1つ）。light の中でも使っている
float studio(float3 d) {
  float up = d.y * 0.5 + 0.5;
  float v = 0.03 + 0.34 * smoothstep(0.46, 1.0, up);
  v += 1.15 * smoothstep(0.60, 0.65, up) * smoothstep(0.88, 0.80, up) * smoothstep(-0.95, -0.2, d.x + 0.4 * d.y);
  v += 0.75 * smoothstep(0.05, 0.0, abs(d.x - 0.55 + 0.2 * d.y)) * smoothstep(-0.7, 0.3, d.y);
  return v + 0.30 * smoothstep(0.44, 0.30, up) * smoothstep(0.10, 0.26, up);
}
//@ float3 rainbow(float x)：x が 1 進むと一周する虹の色。シャボン玉・油・ホログラムに
float3 rainbow(float x) {
  return 0.5 + 0.5 * cos(6.28318 * (x + float3(0.0, 0.33, 0.67)));
}
//@ float3 film(float3 c)：明るすぎる色を、写真のようになめらかに収めた色。最後に1回通す
float3 film(float3 c) {
  c = max(c, 0.0);
  float m = max(c.r, max(c.g, max(c.b, 0.0001)));
  // 色ごとに収めると白っぽくなるので、いちばん明るい色に合わせて収めたものを、多めに混ぜる
  return lerp(1.0 - exp(-c * 1.5), c * (1.0 - exp(-m * 1.5)) / m, 0.65);
}
//@ float spread(float2 uv)：叩いた瞬間から、真ん中から画面いっぱいに広がる形（0〜1）。不透明度 a にだけ使う
float spread(float2 uv) {
  return smoothstep(0.0, 0.05, keyTime * 4.0 + 0.05 - length(uv) + 0.25 * (noise(uv * 3.0 + keyCount * 7.0) - 0.5));
}
//@ float3 tilt(float h, float hx, float hy, float deep)：でこぼこの面の向き。h は高さ、hx は右へ 0.01 ずらした高さ、hy は上へ 0.01 ずらした高さ。deep はでこぼこの深さ（0.05〜0.5）
float3 tilt(float h, float hx, float hy, float deep) {
  return normalize(float3((h - hx) * deep, (h - hy) * deep, 0.01));
}
//@ float3 light(float3 n, float3 base, float gloss)：面の向き n と、もとの色 base から、光・影・つや・映りこみまで付けた色。gloss はつや（0 は布や紙、0.5 はぬれた石、1 は金属やガラス）
float3 light(float3 n, float3 base, float gloss) {
  float3 key = normalize(float3(-0.5, 0.65, 0.6)), mid = normalize(key + float3(0.0, 0.0, 1.0));
  float3 c = base * (float3(0.10, 0.12, 0.18) + float3(1.10, 1.02, 0.90) * saturate(dot(n, key)) + float3(0.14, 0.18, 0.30) * saturate(dot(n, normalize(float3(0.7, -0.3, 0.4)))));
  float shine = pow(saturate(dot(n, mid)), lerp(5.0, 180.0, gloss)) * lerp(0.04, 1.3, gloss);
  float room = studio(reflect(float3(0.0, 0.0, -1.0), n)) * gloss;
  return c * (1.0 - 0.4 * gloss) + shine + room * (0.25 + 0.75 * base);
}
//@ float3 blend3(float3 a, float3 b, float3 c, float x)：x が 0 で a、0.5 で b、1 で c になる、なめらかな3色の移り変わり
float3 blend3(float3 a, float3 b, float3 c, float x) {
  x = saturate(x);
  return x < 0.5 ? lerp(a, b, smoothstep(0.0, 1.0, x * 2.0)) : lerp(b, c, smoothstep(0.0, 1.0, x * 2.0 - 1.0));
}
//@ float stars(float2 p)：またたく星空の明るさ（大小がばらばら）
float stars(float2 p) {
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float2 g = p * (9.0 + 11.0 * float(i)) + 31.7 * float(i), c = floor(g), at = 0.2 + 0.6 * float2(dice(c + 3.1), dice(c + 8.3));
    float r = length(g - c - at), big = dice(c + 15.7);
    v += step(0.55, dice(c)) * (0.2 + big * big * big) * (smoothstep(0.09, 0.0, r) + 0.05 / (0.05 + r * r * 60.0) * smoothstep(0.2, 0.0, r)) * (0.7 + 0.3 * sin(time * (1.0 + 3.0 * big) + big * 90.0));
  }
  return v;
}
//@ float sparks(float2 p, float t)：下から上へ舞う、火の粉や光のつぶの明るさ。t は時間
float sparks(float2 p, float t) {
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float2 g = float2(p.x + 0.10 * sin(p.y * 3.0 + t + k * 2.0), p.y - t * (0.25 + 0.15 * k)) * (5.0 + 4.0 * k) + k * 17.3, c = floor(g);
    float s = dice(c);
    float2 q = g - c - 0.5 - 0.28 * float2(sin(t * 1.7 + s * 40.0), cos(t * 1.3 + s * 70.0));
    v += step(0.55, s) * (smoothstep(0.07, 0.0, length(q)) + 0.012 / (0.02 + dot(q, q)) * smoothstep(0.22, 0.0, length(q))) * (0.6 + 0.4 * sin(t * 5.0 + s * 90.0));
  }
  return v;
}
//@ float2 bokeh(float2 p)：ピントの外れた、丸い明かりの集まり。.x は明るさ（0〜1。明かりの無い所は 0）、.y は明かりごとのでたらめな数（0〜1。色を変えるのに使う）。縦と横は同じ倍率で渡す（違うと、つぶれただ円になる）
float2 bokeh(float2 p) {
  float sum = 0.0, best = 0.0, id = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    // 大きさの違う明かりを、3段重ねる
    float2 g = turn(p, 0.7 * k + 0.4) * (0.8 + 0.75 * k) + k * 19.7, c = floor(g);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      float2 n = c + float2(float(x), float(y));
      float s = dice(n + 21.0), size = 0.20 + 0.30 * dice(n + 33.0), r = length(g - n - 0.5 - 0.6 * (float2(dice(n + 4.4), dice(n + 9.2)) - 0.5)) / size;
      // ふちが少しだけ明るい、やわらかい円
      float v = step(0.5, s) * smoothstep(1.0, 0.82, r) * (0.55 + 0.45 * smoothstep(0.3, 0.95, r)) * (0.15 + 0.85 * pow(dice(n + 47.0), 2.0));
      sum += v;
      if (v > best) { best = v; id = frac(s * 13.7); }
    }
  }
  return float2(1.0 - exp(-1.3 * sum), id);
}
//@ float3 drops(float2 p, float t)：ガラスに付いた水のしずくと、流れ落ちるしずく。.xy は、しずくを通して見える場所のずれ、.z は、しずくのある所（0〜1）。うしろの絵を関数 back(p) に書いて、back(uv + d.xy) とすると、しずくに景色が逆さに映る。そのあと必ず wet を通す
float3 drops(float2 p, float t) {
  float3 o = float3(0.0, 0.0, 0.0);
  // 止まっているしずく：小さいものほど多い
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    float2 g = p * (4.5 + 5.0 * k + 1.6 * k * k) + k * 23.7, c = floor(g);
    float s = dice(c + 1.7), life = frac(t * 0.03 + s * 9.0);
    float r = (0.10 + 0.30 * pow(dice(c + 6.6), 2.0)) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.85, life);
    float2 v = g - c - 0.5 - (0.44 - r) * (2.0 * float2(dice(c + 1.2), dice(c + 7.7)) - 1.0);
    // 少しゆがんだ形
    v *= 1.0 + 0.35 * (noise(v * 4.0 / max(r, 0.05) * 0.5 + c * 3.1) - 0.5);
    v.y *= 0.88 + 0.2 * step(0.0, v.y);
    float d = length(v) / max(r, 0.001), on = step(0.42 + 0.04 * k, s) * step(0.02, r) * smoothstep(1.0, 0.86, d);
    o = lerp(o, float3(-v / max(r, 0.001) * (0.35 + 0.65 * d * d) * 0.45, 1.0), on);
  }
  // 流れ落ちるしずく：止まったり、すべったりしながら落ちて、小さな粒の跡を残す
  for (int j = 0; j < 2; j++) {
    float k = float(j), wide = 2.6 + 1.9 * k, x = p.x * wide + k * 7.3, col = floor(x), s = dice(float2(col, 2.0 + k));
    float fall = t * (0.10 + 0.12 * s) + s * 11.0, y = p.y * 0.42 + fall + 0.05 * sin(fall * 21.0), row = floor(y), q = dice(float2(col, row + 40.0));
    float yy = (frac(y) - 0.2) / 0.42, sway = 0.10 * sin(p.y * 7.0 + s * 30.0) + 0.05 * sin(p.y * 17.0 + q * 20.0);
    float xx = (frac(x) - 0.5 - 0.22 * (2.0 * q - 1.0) - sway) / wide, r = 0.030 + 0.020 * q, live = step(0.35, q);
    // 跡：しずくの上に、途切れた粒が並ぶ
    float bead = frac(p.y * 13.0) - 0.5, br = r * (0.20 + 0.45 * dice(float2(col + k * 9.0, floor(p.y * 13.0)))) * smoothstep(1.5, 0.1, yy);
    float2 b = float2(xx, bead / 13.0) / max(br, 0.001);
    o = lerp(o, float3(-b * 0.35, 1.0), live * step(0.03, yy) * step(0.004, br) * smoothstep(1.0, 0.8, length(b)));
    float2 h = float2(xx, yy * (yy > 0.0 ? 0.55 : 0.95)) / r;
    float e = length(h);
    o = lerp(o, float3(-h * (0.35 + 0.65 * e * e) * 0.45, 1.0), live * smoothstep(1.0, 0.88, e));
  }
  return o;
}
//@ float3 wet(float3 c, float3 d)：しずくに、影・ふち・きらめきを付けた色。c は back(uv + d.xy) の色、d は drops の結果。これを通さないと、しずくがただの丸に見える
float3 wet(float3 c, float3 d) {
  float2 n = -d.xy / 0.45;
  float e = saturate(length(n));
  // 上は暗く、下は明るい（景色が逆さに入るため）。ふちは細く暗い
  float3 v = c * (1.0 - 0.55 * smoothstep(0.55, 1.0, e)) * (1.0 - 0.45 * n.y) + 0.05 * smoothstep(0.3, 0.9, -n.y);
  v += 0.9 * smoothstep(0.30, 0.12, length(n - float2(-0.38, 0.46))) + 0.25 * smoothstep(0.28, 0.0, length((n - float2(0.30, -0.62)) * float2(0.7, 1.6)));
  return lerp(c, v, d.z);
}
