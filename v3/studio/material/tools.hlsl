//@ float dice(float2 p)：でたらめな数（0〜1）。同じ場所なら、いつも同じ数
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
//@ float noise(float2 p)：なめらかなむら（0〜1）。noise(float2(p.x * 40.0, p.y)) のように片方だけ細かくすると、繊維や木目になる
float noise(float2 p) {
  // frac(p) と書くと、ますの境目で、計算の細かい誤差が細い線になって見える
  float2 c = floor(p), f = p - c;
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
//@ float stars(float2 p)：またたく星空の明るさ（大小がばらばら）。脇役なので、夜空の部分にだけ足す（水や霧や、画面全体には散らさない）
float stars(float2 p) {
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float2 g = p * (9.0 + 11.0 * float(i)) + 31.7 * float(i), c = floor(g), at = 0.2 + 0.6 * float2(dice(c + 3.1), dice(c + 8.3));
    float r = length(g - c - at), big = dice(c + 15.7);
    v += step(0.55, dice(c)) * (0.2 + big * big * big) * (smoothstep(0.09, 0.0, r) + 0.05 / (0.05 + r * r * 60.0) * smoothstep(0.2, 0.0, r)) * (0.7 + 0.3 * sin(time * (1.0 + 3.0 * big) + big * 90.0));
  }
  return v;
}
//@ float sparks(float2 p, float t)：下から上へ舞う、火の粉や光のつぶの明るさ。t は時間。脇役なので、主役の上に少しだけ足す（これだけで画面を作らない）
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
//@ float2 bokeh(float2 p)：ピントの外れた、丸い明かりの集まり。.x は明るさ（0〜1。明かりの無い所は 0）、.y は明かりごとのでたらめな数（0〜1。色を変えるのに使う）。縦と横は同じ倍率で渡す（違うと、つぶれただ円になる）。city とは一緒に使わない。遠くの明かりがぼけて見える場面（ぬれた窓の向こうの街など）の、背景の一部にだけ使う。泡・雪・雲・光の粒の代わりにして、画面いっぱいに敷きつめない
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
//@ float3 skyDir(float2 p, float down)：画面の場所 p から見ている向き（長さ 1。.y が上、.z が奥）。down は地平線の高さ。山や砂漠など、見わたす景色を立体で描くときに使う
float3 skyDir(float2 p, float down) {
  return normalize(float3(p.x, p.y - down, 1.7));
}
//@ （中で使う）float3 skySun(float2 p, float down)：太陽や月の向き。skyDir と同じ計算だが、見回しても、いつも前にある
float3 skySun(float2 p, float down) {
  return normalize(float3(p - float2(0.0, down), 1.7));
}
//@ （中で使う）float2 skySpot(float3 r, float down)：skyDir の逆。向き r が見える、画面の場所
float2 skySpot(float3 r, float down) {
  return r.xy / max(r.z, 0.2) * 1.7 + float2(0.0, down);
}
//@ （中で使う）float3 skyEye(float high, float ahead)：見わたす景色を見ている、目の場所。high は高さ、ahead は前へ進んだ長さ
float3 skyEye(float high, float ahead) {
  return float3(0.0, high, ahead);
}
//@ （中で使う）float puff(float3 p)：立体のもくもく（0〜1）。丸いこぶの真ん中が 1、こぶとこぶの谷が 0
float puff(float3 p) {
  float z = floor(p.z), f = p.z - z;
  float2 q = p.xy + float2(37.0, 17.0) * z;
  return abs(2.0 * lerp(noise(q), noise(q + float2(37.0, 17.0)), f * f * (3.0 - 2.0 * f)) - 1.0);
}
//@ （中で使う）float vapor(float3 g, float amount, float heap, float fine)：雲の濃さ。g.xz は場所、g.y は雲の層の中の高さ（0 が底、1 がいちばん上）。fine が 0 なら、細かいところを省く
float vapor(float3 g, float amount, float heap, float fine) {
  // どこに雲があるか。すじ雲は、横に長く引きのばす
  float2 q = float2(g.x * lerp(0.3, 1.0, heap), g.z);
  float where = 0.60 * noise(q * 0.45) - 0.80 + 0.70 * amount;
  if (where < -0.40 || g.y < 0.0 || g.y > 1.0) return 0.0;
  float body = saturate((where + 0.40 * noise(q * 1.25 + 9.0)) * 2.4);
  // 底は平らで、濃い所ほど高く盛り上がる
  float top = lerp(0.35, 1.0, body * heap + 1.0 - heap), shape = body * smoothstep(0.0, 0.10, g.y) * smoothstep(top, top * 0.35, g.y);
  if (shape <= 0.0) return 0.0;
  float3 v = float3(q.x, g.y * lerp(0.4, 1.1, heap), q.y);
  // 大きいこぶから順に足す。もう雲にならないと分かったら、そこでやめる
  float thin = 0.80 * (1.0 - 0.45 * shape), lump = 0.50 * puff(v * 2.3);
  if (shape < thin * (0.50 - lump)) return 0.0;
  lump += 0.27 * puff(v * 5.1 + 5.0);
  if (fine < 0.5) lump += 0.10;
  else {
    if (shape < thin * (0.77 - lump)) return 0.0;
    // 細かいこぶは、斜めにずらした平らなむらで足りる（立体で計算すると、倍の重さになる）
    lump += 0.16 * abs(2.0 * noise(v.xz * 11.7 + v.y * float2(8.3, 6.1)) - 1.0) + 0.07 * noise(v.xz * 27.0 - v.y * float2(13.0, 19.0));
  }
  return saturate((shape - thin * (1.0 - lump)) * lerp(2.0, 5.0, heap));
}
//@ float3 skyColor(float2 p, float level, float3 top, float3 low, float2 sun, float3 glow)：見わたす空の色と、太陽か月。low は地平線の近くの色、top は上の色、sun は太陽か月を置く画面の場所、glow はその色。level は地平線の高さ
float3 skyColor(float2 p, float level, float3 top, float3 low, float2 sun, float3 glow) {
  float3 r = skyDir(p, level), s = skySun(sun, level);
  float near = dot(r, s), bright = max(glow.r, max(glow.g, glow.b));
  float3 c = lerp(low, top, 1.0 - exp(-max(r.y, 0.0) * 4.5));
  // 太陽の側の、地平線の近くほど、太陽の色に染まる
  c = lerp(c, glow * lerp(low, float3(1.0, 1.0, 1.0), 0.35), 0.55 * bright * pow(saturate(0.5 + 0.5 * near), 6.0) * exp(-abs(r.y) * 5.0));
  // 丸は、画面の上の近さで描く（向きで描くと、端に置いたときに、つぶれて見える）。後ろ側には出さない
  float round = length(p - sun) + step(near, 0.3) * 9.0;
  c += glow * (0.10 * pow(saturate(near), 8.0) + 0.45 * exp(-round * round * 26.0) + 2.5 * smoothstep(0.062, 0.056, round));
  // 地平線より下は、もやに沈む地面
  return c * lerp(1.0, 0.45, smoothstep(0.0, -0.35, r.y));
}
//@ float4 clouds(float2 p, float level, float high, float amount, float heap, float2 sun, float t)：見わたす空の、立体の雲。空・雲・夕焼け・月夜・雲海は、手伝いの関数 float3 back(float2 p, 色や数…) の中を return cloudy(skyColor(p, level, top, low, sun, glow), clouds(p, level, high, amount, heap, sun, time), lit, shade); とするだけで完成する（cloud や bokeh で雲を描き足さない）。level は「地平線の高さ」のつまみにする（-0.6 で空が広い、0.4 で見下ろす）。high は見る高さ（0.0 は地上、3.0 は雲の上。雲海は 3.0 で level は 0.4）、amount は量（0.45 は晴れ、0.6 は雲が多い、0.9 は曇り空）、heap は形（0.0 はすじ雲、1.0 は入道雲）。星は、skyColor(…) に + stars(p) と足す（雲の後ろに隠れる）。海に映すなら、この back を sea に渡す
float4 clouds(float2 p, float level, float high, float amount, float heap, float2 sun, float t) {
  // 雲の層の中からは何も見えないので、雲の上まで行かない高さは、層の下に収める
  float3 r = skyDir(p, level), s = skySun(sun, level), o = skyEye(high < 2.4 ? high * 0.2 : high, 0.0);
  // 雲の層は、高さ 1 から。外から見るとき、地平線の近くは、地球の丸みの分だけ、手前で層に入る
  float deep = lerp(0.25, 0.9, heap), way = r.y < 0.0 ? -1.0 : 1.0, up = way * max(abs(r.y) + (o.y < 1.0 || o.y > 1.0 + deep ? 0.03 : 0.0), 0.0005);
  float a = (1.0 - o.y) / up, b = (1.0 + deep - o.y) / up, from = max(min(a, b), 0.0), to = max(a, b);
  if (to <= 0.0 || from > 40.0) return float4(0.0, 0.0, 0.0, 0.0);
  to = min(to, from + 5.0);
  float gap = (to - from) / lerp(12.0, 20.0, heap), at = from + gap * (0.35 + 0.3 * dice(p * 913.0)), go = gap, clear = 1.0, far = 0.0;
  float3 move = float3(r.x, up / deep, r.z), g0 = float3(t * 0.10, (o.y - 1.0) / deep, t * 0.04);
  for (int i = 0; i < 28; i++) {
    if (at > to || clear < 0.08) break;
    float v = vapor(g0 + move * at, amount, heap, 1.0);
    if (v <= 0.01) { at += gap; go = gap; continue; }
    if (go > gap * 0.99) {
      // 雲に入ったところ。間をはさんで、ふちの場所を細かくさがす
      float out0 = at - gap, in0 = at;
      for (int k = 0; k < 2; k++) { float m = 0.5 * (out0 + in0); if (vapor(g0 + move * m, amount, heap, 1.0) > 0.01) in0 = m; else out0 = m; }
      at = in0;
      go = gap * 0.3;
    }
    float take = clear * (1.0 - exp(-max(v, 0.15) * go * 24.0));
    far += take * at;
    clear -= take;
    go = min(go * 1.5, gap * 0.98);
    at += go;
  }
  float cover = 1.0 - clear;
  if (cover < 0.004) return float4(0.0, 0.0, 0.0, 0.0);
  far /= cover;
  // 光は、見えているあたりの1か所で計算する。太陽の側と真上に、どれだけ雲があるか
  float3 g = g0 + move * far, l = float3(s.x, max(s.y, 0.12) / deep, s.z);
  float own = vapor(g, amount, heap, 1.0), sunny = 0.9 * vapor(g + l * 0.08, amount, heap, 1.0) + 1.8 * vapor(g + l * 0.26, amount, heap, 0.0);
  float over = vapor(g + float3(0.0, 0.20, 0.0), amount, heap, 0.0);
  float shine = 0.72 * exp(-1.5 * sunny) + 0.28 * (1.0 - 0.8 * over) * (1.0 - 0.35 * own) * saturate(0.4 + 0.8 * g.y);
  // 一面の曇り空でも、のっぺりしないように、雲の底に、厚い所と薄い所のむらを付ける
  float2 q = g.xz + 0.35 * noise(g.xz * 1.7);
  shine += 0.42 * over * (1.0 - 0.6 * saturate(g.y * 2.0)) * smoothstep(0.25, 0.85, 0.55 * abs(2.0 * noise(q * 0.9 + 3.0) - 1.0) + 0.45 * noise(q * 2.6));
  cover = saturate(cover * 1.087);
  return float4(cover, saturate(shine * 1.25), pow(saturate(dot(r, s)), 20.0) * (0.25 + 3.0 * (1.0 - cover)), exp(-far * 0.06));
}
//@ float3 cloudy(float3 c, float4 w, float3 lit, float3 shade)：clouds の仕上げ。lit は雲の日なたの色（昼は #ffffff、夕方は #ffc890、月夜は #90a8d0）、shade は日かげの色（昼は #8093b8、夕方は #6a4a7a、月夜は #0c1428）
float3 cloudy(float3 c, float4 w, float3 lit, float3 shade) {
  float3 body = lerp(shade, lit * 1.25, w.y) + lit * 0.7 * w.z;
  // 遠い雲ほど、空の色に溶ける。太陽の丸は、透けて見えないようにする
  return lerp(c, lerp(min(c, lerp(shade, lit, 0.7)), body, w.w), w.x);
}
//@ float3 city(float2 p, float3 night, float3 warm, float3 cool, float tall, float t)：高い所から見わたす、立体の夜の街の色（ビル・窓明かり・車の流れる通り・もや・夜空の全部入り）。これだけで写真として完成しているので、お願いに無いもの（bokeh・stars・雨・雲など）を上に重ねない。night・warm・cool は夜・暖かい明かり・冷たい明かりの色、tall は見る高さ（1 はビルの間、3 は展望台、4 は空の上）、t を進めると前へ飛ぶ（t は「time * 速さ + 街の番号」。街の番号は 0〜500 のどれかで、番号ごとに街並みが変わる。お願いに合わせて、毎回ちがう番号を選ぶ）。空は p.y が 0.2 * tall より上。重いので、1つの点につき2回まで
float3 city(float2 p, float3 night, float3 warm, float3 cool, float tall, float t) {
  float3 o = skyEye(0.5 + 0.8 * tall, t * 0.15), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);
  float3 lamp = lerp(warm, float3(1.0, 0.85, 0.65), 0.35);
  // 空：地平線に近いほど、街の明かりで明るい
  float up = max(r.y, 0.0);
  float3 haze = night * 0.55 + lamp * 0.13, sky = lerp(haze, night * 0.20, smoothstep(0.0, 0.45, up));
  sky += lamp * 0.10 * smoothstep(0.35, 0.9, cloud(r.xz / (up + 0.12) * 0.5 + t * 0.01)) * exp(-up * 5.0);
  float3 col = sky;
  float far = 60.0, glow = 0.0;
  // 1ますに1つ建つ建物を、手前から順に調べる
  float2 c = floor(o.xz), way = float2(r.x < 0.0 ? -1.0 : 1.0, r.z < 0.0 ? -1.0 : 1.0), inv = 1.0 / (abs(r.xz) + 0.00001), next = (way * (c - o.xz) + 0.5 + 0.5 * way) * inv;
  float3 rinv = 1.0 / (abs(r) + 0.00001), rs = float3(way.x, r.y < 0.0 ? -1.0 : 1.0, way.y);
  float hit = 0.0, dist = far;
  float2 at = c;
  float3 n = float3(0.0, 0.0, 0.0), mid = n, size = n;
  for (int i = 0; i < 56; i++) {
    float s = dice(c + 3.7), big = noise(c * 0.23 + 5.1);
    float h = 0.25 + 0.7 * s * s + 3.4 * pow(dice(c + 9.2), 2.5) * smoothstep(0.30, 0.75, big) * smoothstep(1.0, 4.0, abs(c.x + 0.5));
    // 下の広い段・上の塔・屋上の小さな箱の3段
    for (int k = 0; k < 3; k++) {
      float thin = min(float(k), 1.0), top = step(1.5, float(k));
      float2 w = float2(0.36, 0.36) - 0.10 * float2(dice(c + 1.3), dice(c + 2.9)) - thin * (0.03 + 0.12 * s * float2(dice(c + 4.1), dice(c + 6.7)));
      w = lerp(w, w * float2(0.25 + 0.4 * dice(c + 11.0), 0.25 + 0.4 * dice(c + 12.0)), top);
      float hh = h * lerp(lerp(0.45, 1.0, step(0.6, s)), 1.0, thin) + top * (0.03 + 0.05 * s);
      float2 off = top * 0.5 * (w - 0.06) * (2.0 * float2(dice(c + 14.0), dice(c + 15.0)) - 1.0);
      float3 m = float3(c.x + 0.5 + off.x, 0.5 * hh, c.y + 0.5 + off.y), b = float3(w.x, 0.5 * hh, w.y);
      float3 a = (m - o) * rs * rinv, e = b * rinv, t0 = a - e, t1 = a + e;
      float tn = max(t0.x, max(t0.y, t0.z)), tf = min(t1.x, min(t1.y, t1.z));
      if (tn < tf && tn > 0.0 && tn < dist) {
        dist = tn; hit = 1.0 + top; at = c; mid = m; size = b;
        n = t0.x >= tn ? float3(-rs.x, 0.0, 0.0) : (t0.y >= tn ? float3(0.0, -rs.y, 0.0) : float3(0.0, 0.0, -rs.z));
      }
    }
    float go = min(next.x, next.y);
    if (hit > 0.5 || go > far) break;
    if (next.x < next.y) { next.x += inv.x; c.x += way.x; } else { next.y += inv.y; c.y += way.y; }
  }
  // 地面：通りの明かりと、車の列
  float floorAt = r.y < -0.0001 ? -o.y / r.y : 1000.0;
  if (floorAt < dist && floorAt < far) {
    dist = floorAt;
    float2 g = o.xz + r.xz * dist, q = frac(g + 0.5) - 0.5;
    float2 road = float2(smoothstep(0.13, 0.09, abs(q.x)), smoothstep(0.13, 0.09, abs(q.y)));
    float wet = 0.6 + 0.8 * noise(g * 9.0);
    col = night * 0.10 + lamp * (0.06 + 0.34 * max(road.x, road.y)) * wet;
    float fade = 1.0 / (1.0 + dist * 0.10);
    // 車：右側と左側で、向きと色が違う
    float side = q.x > 0.0 ? 1.0 : -1.0, lane = abs(q.x) - 0.045, z = g.y * 7.0 + side * t * 1.5 + 7.0 * dice(float2(floor(g.x + 0.5), side));
    float car = step(0.35, dice(float2(floor(z), floor(g.x + 0.5) * 2.0 + side))) * exp(-pow((frac(z) - 0.5) * 9.0, 2.0)) * exp(-lane * lane * 6000.0);
    col += (side > 0.0 ? float3(1.0, 0.10, 0.04) : float3(1.0, 0.92, 0.75)) * car * 4.0;
    side = q.y > 0.0 ? 1.0 : -1.0; lane = abs(q.y) - 0.045; z = g.x * 7.0 + side * t * 1.5 + 7.0 * dice(float2(side, floor(g.y + 0.5)));
    car = step(0.45, dice(float2(floor(z), floor(g.y + 0.5) * 2.0 + side + 50.0))) * exp(-pow((frac(z) - 0.5) * 9.0, 2.0)) * exp(-lane * lane * 6000.0);
    col += (side > 0.0 ? float3(1.0, 0.10, 0.04) : float3(1.0, 0.92, 0.75)) * car * 3.4;
    // 街灯
    float2 l = float2(abs(q.x) - 0.11, frac(g.y * 4.0) - 0.5);
    col += lamp * 2.2 * exp(-l.x * l.x * 6000.0 - l.y * l.y * 90.0);
  } else if (hit > 0.5) {
    float3 g = o + r * dist, u = g - mid;
    float s = dice(at + 21.0), kind = dice(at + 33.0);
    float3 wall = lerp(night, float3(0.35, 0.33, 0.32), 0.35) * (0.10 + 0.10 * s);
    if (abs(n.y) > 0.5) {
      col = wall * (0.5 + 0.8 * noise(g.xz * 30.0)) + lamp * 0.012;
      float2 edge = size.xz - abs(u.xz);
      col += lerp(warm, cool, s) * 0.5 * step(0.7, kind) * step(hit, 1.5) * smoothstep(0.012, 0.004, min(edge.x, edge.y));
    } else if (hit > 1.5) {
      col = wall * 1.3;
    } else {
      float side = abs(n.x) > 0.5 ? u.z : u.x;
      float2 grid = float2(34.0 + 22.0 * s, 36.0 + 14.0 * kind), f = float2(side, g.y) * grid, id = floor(f), q = frac(f) - 0.5;
      float2 seed = id + at * 17.0 + n.xz * 5.0;
      // 階ごと・窓ごとに、ついているかを決める
      float storey = dice(float2(id.y, at.x * 7.0 + at.y * 13.0)), one = dice(seed);
      float on = kind > 0.55 ? step(0.45, storey) * step(0.25, one) : step(0.68, one);
      float blur = saturate(dist * 0.0011 * grid.y - 0.12);
      float2 pane = float2(kind > 0.55 ? 0.46 : 0.30, 0.30);
      float2 cut = smoothstep(pane + 0.08, pane - 0.08, abs(q));
      float shine = on * cut.x * cut.y * (0.25 + 1.1 * pow(dice(seed + 4.0), 2.0)) * (0.75 + 0.5 * q.y);
      float mean = kind > 0.55 ? 0.13 : 0.07;
      shine = lerp(shine, mean * (0.6 + 0.8 * one), blur);
      float3 tint = lerp(warm, cool, smoothstep(0.45, 0.75, 0.75 * s + 0.35 * dice(seed + 8.0)));
      tint = lerp(tint, float3(1.0, 0.93, 0.82), 0.35);
      col = wall * (0.6 + 0.4 * abs(n.x)) + tint * shine * 2.8;
      // 通りの明かりが、下の階を照らす
      col += lamp * 0.75 * exp(-g.y * 8.0) + lamp * 0.07 * exp(-g.y * 1.6);
      // 屋上のふちの明かり
      col += tint * 0.8 * step(0.78, dice(at + 41.0)) * smoothstep(0.020, 0.010, size.y - u.y);
    }
  }
  // 通りの上の空気も、下から照らされて光る
  float low = r.y < -0.0001 ? exp(-max(o.y + r.y * dist, 0.0) * 2.2) : 0.0;
  col += lamp * 0.10 * low * (1.0 - exp(-dist * 0.12));
  // 遠いほど、もやに溶ける
  float fog = 1.0 - exp(-dist * 0.035 - dist * dist * 0.0010);
  col = lerp(col, lerp(haze, sky, step(0.0, r.y)), dist < far ? fog : 1.0);
  return col;
}
//@ （中で使う）float3 swell(float2 q, float t, float n, float far)：水面のうねり。.x は高さ（0〜1）、.yz は q の横と奥へのかたむき。n は重ねる波の数、far は1点が水面で覆う広さ（それより細かい波は消す）
float3 swell(float2 q, float t, float n, float far) {
  float3 s = float3(0.0, 0.0, 0.0);
  float f = 0.8, a = 1.0, sum = 0.0;
  for (int i = 0; i < 26; i++) {
    float k = float(i);
    if (k >= n) break;
    // 風の向きを中心に、少しずつ向きの違う波を重ねる
    float way = 0.5 + (0.45 + 0.055 * k) * sin(k * 2.399 + 0.6);
    float2 d = float2(sin(way), cos(way));
    float x = dot(q, d) * f + t * 1.5 * sqrt(f) + k * 4.1, w = exp(sin(x) - 1.0), g = w * cos(x), keep = a / (1.0 + f * f * far * far);
    s += float3(w * keep + 0.47 * (a - keep), d * g * f * keep);
    q -= d * g * a * 0.30;
    sum += a;
    f *= 1.21;
    a *= 0.81;
  }
  return s / sum;
}
//@ float4 sea(float2 p, float level, float high, float rough, float t)：見わたす海・湖・港の水面。色ではなく、水面に映る場所を返すので、どんな空や街も映せる。空を関数 back(p, 色…) に書き、float4 w = sea(uv, level, 1.5, rough, time); float3 c = water(back(w.xy, …), w, deep); とするだけで、空と、波にゆれる映りこみの両方になる（波・光の道・泡を自分で足さない）。level は水平線の高さで、つまみにする。back の空も level から上に描く。high は見る高さ（1.5 は船の上、5 はがけの上）、rough は荒さ（0.1 は湖、0.3 は港、0.5 は海、1 は嵐）。昼や夕方の空に星は出さない。夜空の星は、水面で白いごみに見えるので、back に入れず、w.z が 0.0 の所（空）だけに足す。夜の街を映すなら、back(w.xy, …) を city(w.xy, …, 0.6, 番号) にして、level は 0.12
float4 sea(float2 p, float level, float high, float rough, float t) {
  float3 r = skyDir(p, level);
  if (r.y > -0.0008) return float4(p, 0.0, 0.0);
  float tall = 1.3 * rough * rough + 0.10 * rough + 0.01;
  float3 o = skyEye(high + tall, 0.0);
  // 波の上の面から下の面までの間を、少しずつ進んで、水面をさがす
  float from = (o.y - tall) / -r.y, to = o.y / -r.y, at = from, gap = 1.0, was = from, gapWas = 1.0;
  for (int i = 0; i < 14; i++) {
    float3 g = o + r * at;
    gap = g.y - tall * swell(g.xz, t, 9.0, at * 0.002).x;
    if (gap < 0.0) break;
    was = at; gapWas = gap;
    at += max(gap / (-r.y + 0.35), (to - from) * 0.02);
  }
  if (gap < 0.0) at = lerp(was, at, gapWas / (gapWas - gap));
  float3 g = o + r * at;
  float far = at * 0.0013 / max(-r.y, 0.03);
  float3 s = swell(g.xz, t, 26.0, far);
  float2 tip = s.yz * tall * 1.25;
  // 遠くの、見分けられないほど細かい波。映ったものを、縦に長くにじませる
  float lost = (0.02 + 0.16 * rough) * smoothstep(0.004, 0.05, far) * smoothstep(0.0, 0.03, -r.y);
  float2 fine2 = float2(r.x / max(length(r.xz), 0.01) * 60.0, log(at) * 45.0) + float2(t * 0.6, t * 1.1);
  tip += lost * float2(noise(fine2 * 1.3 + 7.0) - 0.5, 2.0 * (noise(fine2) - 0.5) + noise(fine2 * 2.7) - 0.5);
  float3 n = normalize(float3(-tip.x, 1.0, -tip.y));
  // 向こうを向いた面は見えない
  float face = dot(n, r);
  if (face > -0.02) n = normalize(n - r * (face + 0.02));
  float3 m = reflect(r, n);
  m = normalize(float3(m.x, abs(m.y) + 0.01, m.z));
  float shine = 0.02 + 0.98 * pow(1.0 - saturate(-dot(n, r)), 5.0);
  // 泡：高い波の頭と、そのまわりに、ちぎれて残る
  float white = rough * smoothstep(0.50, 0.85, s.x + 0.5 * (cloud(g.xz * 0.9 + t * 0.05) - 0.5)) * smoothstep(0.25, 0.7, rough);
  if (white > 0.0) {
    float2 q = g.xz * 2.6 + 0.8 * float2(noise(g.xz * 3.0), noise(g.xz * 3.0 + 9.0)) + s.yz * 0.6;
    float lace = min(cells(q).x, 0.6 * cells(q * 2.7 + 5.0).x + 0.05), fine = noise(g.xz * 40.0);
    white = saturate(white * 1.3 * (smoothstep(0.30 * white + 0.06, 0.0, lace) + 0.6 * smoothstep(0.55, 1.0, white)) * (0.55 + 0.6 * fine));
  }
  return float4(skySpot(m, level), shine, s.x * smoothstep(0.0, 0.4, rough) + 2.0 * floor(100.0 * white));
}
//@ float3 water(float3 c, float4 w, float3 deep)：sea の仕上げ（水の色・透ける波の頭・泡）。c は back(w.xy, …) の色、deep は水の色（昼は #0a4a5a、夜は #041824 くらい）
float3 water(float3 c, float4 w, float3 deep) {
  if (w.z <= 0.0) return c;
  float white = floor(w.w * 0.5) / 100.0, high = w.w - floor(w.w * 0.5) * 2.0, day = dot(c, float3(0.3, 0.5, 0.2));
  // 波の頭ほど、光が透けて明るい
  float3 body = deep * (0.25 + 0.5 * high + 2.2 * pow(saturate(high * 1.25 - 0.35), 2.0));
  return lerp(lerp(body, c, w.z), float3(0.85, 0.92, 0.95) * (0.25 + 0.75 * min(day, 1.0)), white);
}
