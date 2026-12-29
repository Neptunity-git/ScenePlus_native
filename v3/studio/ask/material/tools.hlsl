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
//@ float2 flow(float2 p, float t)：場所 p を、液体のように流してゆがめた場所。cloud(flow(p, time * 0.2)) のように使う。cloud か noise だけに使う（cells や hexes は、筋に見える）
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
//@ （中で使う）float studio(float3 d)：向き d に見える、撮影スタジオの明かり（数1つ）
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
//@ float taper(float2 p, float2 a, float2 b, float ra, float rb)：点 a から点 b へ、太さ（半径）が ra から rb に変わる、先の丸い棒の、ふちまでの距離（中がマイナス）。しずく・角・手足・しっぽ・炎に。ハートは、左右の上から、下の先へ細くなる2本
float taper(float2 p, float2 a, float2 b, float ra, float rb) {
  p -= a;
  b -= a;
  // 棒を、大きさの変わる円の並びと見て、いちばん近い円（場所 b * t、半径 r）を選ぶ
  float h = max(dot(b, b), 0.0001), k = ra - rb, side = abs(dot(p, float2(b.y, -b.x))) / h;
  float t = saturate(dot(p, b) / h - side * k / sqrt(max(h - k * k, 0.0001))), r = max(ra - k * t, 0.001), d = length(p - b * t);
  // ふちの近くは d - r と同じで、真ん中だけなめらかにする。そのままだと、棒の軸の上で、面が折れて見える
  return 1.1662 * (sqrt(d * d + 0.36 * r * r) - 1.1662 * r);
}
//@ float fuse(float a, float b, float k)：2つの形の、ふちまでの距離を、とろけたようになめらかにつないだ距離。k はとろけ具合（0.15〜0.3。小さいと、つなぎ目が折れて見える）。床で平らに切るなら -fuse(-d, p.y, 0.12)
float fuse(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
//@ float3 plump(float2 p, float d, float fat)：ふちまでの距離 d（中がマイナス）の形を、ぷっくりふくらませた面の向き。どんな形にも使える。p は d を作るのに使った場所、fat はふちの丸みの幅（0.1 でクッキー、0.4 でまんじゅう。いちばん小さい出っぱりの半径より大きくすると、そこが角ばる）
float3 plump(float2 p, float d, float fat) {
  // d がいちばん増える向き。p が回っていても、裏返っていても合うように、p の変わり方で割り戻す
  float2 px = ddx(p), py = ddy(p);
  float area = px.x * py.y - px.y * py.x;
  float2 g = float2(ddx(d) * py.y - ddy(d) * px.y, ddy(d) * px.x - ddx(d) * py.x) / (abs(area) < 0.0000000001 ? 0.0000000001 : area);
  // 奥ほど早く平らにする。まっすぐ増やすと、両側から来た面が真ん中でぶつかって、折れ目が見える。つなぎ目の、d がほとんど増えない所も、平らにする
  float slope = length(g), s = 0.98 * pow(saturate(1.0 + d / fat), 1.7) * smoothstep(0.0, 0.7, slope);
  return float3(g / max(slope, 0.0001) * s, sqrt(1.0 - s * s));
}
//@ float3 gel(float3 n, float3 base, float clear)：光が中を通りぬけるもの（スライム・ゼリー・グミ・あめ・水玉）の色。light の代わりに使う。つやも付く。clear は透きとおり（0 で餅、1 で水あめ）
float3 gel(float3 n, float3 base, float clear) {
  float lit = dot(n, normalize(float3(-0.5, 0.65, 0.6))), side = length(n.xy), away = dot(n.xy, float2(0.5, -0.8));
  float3 deep = base * lerp(float3(0.75, 0.75, 0.75), base, 0.85);
  // 餅のような、やわらかい影 → 光が通りぬけて、光の反対側のふちが明るくなる
  float3 soft = lerp(deep * 0.7, base * 1.15, smoothstep(-0.5, 0.9, lit));
  float3 glow = lerp(deep * 0.5, base * 1.7 + 0.05, smoothstep(-0.65, 0.95, away)) + base * 0.35 * smoothstep(0.8, 0.0, side);
  float3 c = lerp(soft, glow, clear) * (1.0 - 0.45 * smoothstep(0.75, 0.97, side) * smoothstep(0.6, -0.2, away));
  // つや：大きな窓の光と、その横の小さな光と、反対側のふちの照り返し。ふちは、面の変わり方に合わせてぼかす
  float blur = 0.05 + 1.5 * length(fwidth(n.xy));
  float2 w = turn(n.xy - float2(-0.36, 0.60), 0.55) * float2(0.55, 1.0), v = turn(n.xy - float2(-0.70, 0.18), 1.3) * float2(0.6, 1.0);
  float shine = smoothstep(0.12 + blur, 0.12 - blur, length(w)) + 0.55 * smoothstep(0.045 + blur, 0.045 - blur, length(v));
  shine += 0.4 * smoothstep(0.70, 0.90, side) * smoothstep(0.98, 0.92, side) * smoothstep(0.5, 0.9, away);
  return c + shine * lerp(0.35, 0.95, clear);
}
//@ float2 jello(float2 p, float power, float quick)：場所 p を、プリンのようにぷるぷるゆらした場所。叩くとつぶれて、のびて、上のほうほど遅れてゆれる。形を描く前に p = jello(p, ゆれ, 18.0) のように使う。p の (0,0) は、床に付いた所にする。power はゆれの強さ（叩いた瞬間に 1 で、止まると 0 の数）、quick は速さ
float2 jello(float2 p, float power, float quick) {
  float up = saturate(p.y * 0.7), t = max(keyTime * quick - 1.6 * up, 0.0);
  float tall = 1.0 - 0.42 * power * sin(t) + 0.015 * sin(time * 2.6 - 2.0 * up);
  p.x -= up * (0.22 * power * sin(t * 0.62) * (frac(keyCount * 0.5) < 0.25 ? 1.0 : -1.0) + 0.012 * sin(time * 1.7));
  p.x += 0.025 * power * sin(p.y * 11.0 - keyTime * quick * 1.4) * up;
  return float2(p.x * sqrt(tall), p.y / tall);
}
//@ float3 blend3(float3 a, float3 b, float3 c, float x)：x が 0 で a、0.5 で b、1 で c になる、なめらかな3色の移り変わり
float3 blend3(float3 a, float3 b, float3 c, float x) {
  x = saturate(x);
  return x < 0.5 ? lerp(a, b, smoothstep(0.0, 1.0, x * 2.0)) : lerp(b, c, smoothstep(0.0, 1.0, x * 2.0 - 1.0));
}
//@ float stars(float2 p)：またたく星空の明るさ（大小がばらばら）。地面や水に散らばらないように、必ず stars(uv) * smoothstep(地平線の高さ, 地平線の高さ + 0.3, uv.y) のように、空だけに掛けて足す
float stars(float2 p) {
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float2 g = p * (9.0 + 11.0 * float(i)) + 31.7 * float(i), c = floor(g), at = 0.2 + 0.6 * float2(dice(c + 3.1), dice(c + 8.3));
    float r = length(g - c - at), big = dice(c + 15.7);
    big = 0.12 + 0.88 * pow(big, 7.0);
    v += step(0.60, dice(c)) * big * (smoothstep(0.05 + 0.03 * big, 0.0, r) + 0.05 * big / (0.05 + r * r * 90.0) * smoothstep(0.2, 0.0, r)) * (0.7 + 0.3 * sin(time * (1.0 + 3.0 * big) + big * 90.0));
  }
  return v;
}
//@ float sparks(float2 p, float t)：下から上へ舞う、火の粉や光のつぶの明るさ。t は時間。画面じゅうに散らばらないように、必ず sparks(uv, time) * exp(-6.0 * uv.x * uv.x) のように、炎や主役の上の細い所だけに掛けて足す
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
//@ float2 bokeh(float2 p)：ピントの外れた、丸い明かりの集まり。.x は明るさ（0〜1。明かりの無い所は 0）、.y は明かりごとのでたらめな数（0〜1。色を変えるのに使う）。縦と横は同じ倍率で渡す（違うと、つぶれただ円になる）。遠くの明かりがぼけて見える場面（ぬれた窓の向こうの街など）の、背景の一部にだけ使う。泡・雪・雲・光の粒の代わりにして、画面いっぱいに敷きつめない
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
//@ （中で使う）float3 skyDir(float2 p, float down)：画面の場所 p から見ている向き（長さ 1。.y が上、.z が奥）。down は地平線の高さ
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
//@ （中で使う）float cityHigh(float2 c)：ます c に建つビルの高さ
float cityHigh(float2 c) {
  float s = dice(c + 3.7), big = noise(c * 0.23 + 5.1);
  return 0.25 + 0.7 * s * s + 3.4 * pow(dice(c + 9.2), 2.5) * smoothstep(0.30, 0.75, big) * smoothstep(1.0, 4.0, abs(c.x + 0.5));
}
//@ （中で使う）float3 cityBox(float2 c, float k, float h)：ビルの1段の大きさ。k は 0 が下の広い段、1 が上の塔、2 が屋上の小さな箱。.xy は横と奥の幅の半分、.z はてっぺんの高さ
float3 cityBox(float2 c, float k, float h) {
  float s = dice(c + 3.7), thin = min(k, 1.0), top = step(1.5, k);
  float2 w = float2(0.36, 0.36) - 0.10 * float2(dice(c + 1.3), dice(c + 2.9)) - thin * (0.03 + 0.12 * s * float2(dice(c + 4.1), dice(c + 6.7)));
  w = lerp(w, w * float2(0.25 + 0.4 * dice(c + 11.0), 0.25 + 0.4 * dice(c + 12.0)), top);
  return float3(w, h * lerp(lerp(0.45, 1.0, step(0.6, s)), 1.0, thin) + top * (0.03 + 0.05 * s));
}
//@ float4 cityAt(float2 p, float tall, float t)：画面の場所 p に見えている、街の中の場所。.x は横（0 が大通りで、通りは 1 ごと）、.y は地面からの高さ（ビルは 0.3〜4）、.z は奥へ（手前 1、遠く 20）。.w は中で使う。tall は見る高さのつまみ（0.5..4.0 で、初めは 2.4 くらい。1 はビルの間、3 は展望台）、t は「time * 0.4 + 街の番号」
float4 cityAt(float2 p, float tall, float t) {
  float3 o = skyEye(0.5 + 0.8 * tall, t * 0.15), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);
  // 1ますに1つ建つビルを、手前から順に調べる
  float2 c = floor(o.xz), way = float2(r.x < 0.0 ? -1.0 : 1.0, r.z < 0.0 ? -1.0 : 1.0), inv = 1.0 / (abs(r.xz) + 0.00001), next = (way * (c - o.xz) + 0.5 + 0.5 * way) * inv;
  float3 rinv = 1.0 / (abs(r) + 0.00001), rs = float3(way.x, r.y < 0.0 ? -1.0 : 1.0, way.y);
  // 当たった面：0 は空、1 は地面、2 は屋上、3 と 4 は壁。段（0〜2）ごとに 5 を足す
  float face = 0.0, dist = 60.0;
  for (int i = 0; i < 56; i++) {
    float h = cityHigh(c);
    for (int j = 0; j < 3; j++) {
      float k = float(j);
      float3 w = cityBox(c, k, h);
      float2 off = step(1.5, k) * 0.5 * (w.xy - 0.06) * (2.0 * float2(dice(c + 14.0), dice(c + 15.0)) - 1.0);
      float3 m = float3(c.x + 0.5 + off.x, 0.5 * w.z, c.y + 0.5 + off.y), b = float3(w.x, 0.5 * w.z, w.y);
      float3 a = (m - o) * rs * rinv, e = b * rinv, t0 = a - e, t1 = a + e;
      float tn = max(t0.x, max(t0.y, t0.z)), tf = min(t1.x, min(t1.y, t1.z));
      if (tn < tf && tn > 0.0 && tn < dist) { dist = tn; face = 5.0 * k + (t0.x >= tn ? 3.0 : (t0.y >= tn ? 2.0 : 4.0)); }
    }
    float go = min(next.x, next.y);
    if (face > 0.5 || go > 60.0) break;
    if (next.x < next.y) { next.x += inv.x; c.x += way.x; } else { next.y += inv.y; c.y += way.y; }
  }
  float down = r.y < -0.0001 ? -o.y / r.y : 1000.0;
  if (down < dist) { dist = down; face = 1.0; }
  return float4(r.x * dist, o.y + r.y * dist, r.z * dist, dist + 100.0 * face);
}
//@ float3 cityLit(float2 p, float4 g, float3 night, float3 warm, float3 cool, float tall, float t)：cityAt の仕上げ。窓明かり・車・もや・夜空まで入った、街の色。night は夜、warm は多いほうの明かり、cool は少ないほうの明かりの色
float3 cityLit(float2 p, float4 g, float3 night, float3 warm, float3 cool, float tall, float t) {
  float3 o = skyEye(0.5 + 0.8 * tall, t * 0.15), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);
  float3 lamp = lerp(warm, float3(1.0, 0.85, 0.65), 0.35);
  float code = floor(g.w / 100.0), dist = g.w - 100.0 * code, step3 = floor((code - 0.5) / 5.0), face = code - 5.0 * step3;
  // 空：地平線に近いほど、街の明かりで明るい
  float up = max(r.y, 0.0);
  float3 haze = night * 0.55 + lamp * 0.13, sky = lerp(haze, night * 0.20, smoothstep(0.0, 0.45, up));
  sky += lamp * 0.10 * smoothstep(0.35, 0.9, cloud(r.xz / (up + 0.12) * 0.5 + t * 0.01)) * exp(-up * 5.0) * smoothstep(-0.10, 0.0, r.y);
  if (code < 0.5) return sky;
  float3 col, u = float3(g.x, g.y, g.z + o.z);
  float2 c = floor(u.xz);
  if (code < 1.5) {
    // 地面：通りの明かりと、車の列
    float2 q = frac(u.xz + 0.5) - 0.5, road = float2(smoothstep(0.13, 0.09, abs(q.x)), smoothstep(0.13, 0.09, abs(q.y)));
    float wet = 0.6 + 0.8 * noise(u.xz * 9.0);
    col = night * 0.10 + lamp * (0.06 + 0.34 * max(road.x, road.y)) * wet;
    // 車：右側と左側で、向きと色が違う
    float side = q.x > 0.0 ? 1.0 : -1.0, lane = abs(q.x) - 0.045, z = u.z * 7.0 + side * t * 1.5 + 7.0 * dice(float2(floor(u.x + 0.5), side));
    float car = step(0.35, dice(float2(floor(z), floor(u.x + 0.5) * 2.0 + side))) * exp(-pow((frac(z) - 0.5) * 9.0, 2.0)) * exp(-lane * lane * 6000.0);
    col += (side > 0.0 ? float3(1.0, 0.10, 0.04) : float3(1.0, 0.92, 0.75)) * car * 4.0;
    side = q.y > 0.0 ? 1.0 : -1.0; lane = abs(q.y) - 0.045; z = u.x * 7.0 + side * t * 1.5 + 7.0 * dice(float2(side, floor(u.z + 0.5)));
    car = step(0.45, dice(float2(floor(z), floor(u.z + 0.5) * 2.0 + side + 50.0))) * exp(-pow((frac(z) - 0.5) * 9.0, 2.0)) * exp(-lane * lane * 6000.0);
    col += (side > 0.0 ? float3(1.0, 0.10, 0.04) : float3(1.0, 0.92, 0.75)) * car * 3.4;
    // 街灯
    float2 l = float2(abs(q.x) - 0.11, frac(u.z * 4.0) - 0.5);
    col += lamp * 2.2 * exp(-l.x * l.x * 6000.0 - l.y * l.y * 90.0);
  } else {
    float s = dice(c + 21.0), kind = dice(c + 33.0);
    float3 wall = lerp(night, float3(0.35, 0.33, 0.32), 0.35) * (0.10 + 0.10 * s), box = cityBox(c, step3, cityHigh(c));
    if (face < 2.5) {
      col = wall * (0.5 + 0.8 * noise(u.xz * 30.0)) + lamp * 0.012;
      float2 edge = box.xy - abs(u.xz - c - 0.5);
      col += lerp(warm, cool, s) * 0.5 * step(0.7, kind) * step(step3, 1.5) * smoothstep(0.012, 0.004, min(edge.x, edge.y));
    } else if (step3 > 1.5) {
      col = wall * 1.3;
    } else {
      float flank = step(face, 3.5), side = flank > 0.5 ? u.z - c.y - 0.5 : u.x - c.x - 0.5;
      float2 n = flank > 0.5 ? float2(r.x < 0.0 ? 1.0 : -1.0, 0.0) : float2(0.0, r.z < 0.0 ? 1.0 : -1.0);
      float2 grid = float2(34.0 + 22.0 * s, 36.0 + 14.0 * kind), f = float2(side, u.y) * grid, id = floor(f), q = frac(f) - 0.5;
      float2 seed = id + c * 17.0 + n * 5.0;
      // 階ごと・窓ごとに、ついているかを決める
      float storey = dice(float2(id.y, c.x * 7.0 + c.y * 13.0)), one = dice(seed);
      float on = kind > 0.55 ? step(0.45, storey) * step(0.25, one) : step(0.68, one);
      float blur = saturate(dist * 0.0011 * grid.y - 0.12);
      float2 pane = float2(kind > 0.55 ? 0.46 : 0.30, 0.30);
      float2 cut = smoothstep(pane + 0.08, pane - 0.08, abs(q));
      float shine = on * cut.x * cut.y * (0.25 + 1.1 * pow(dice(seed + 4.0), 2.0)) * (0.75 + 0.5 * q.y);
      float mean = kind > 0.55 ? 0.13 : 0.07;
      shine = lerp(shine, mean * (0.6 + 0.8 * one), blur);
      float3 tint = lerp(warm, cool, smoothstep(0.45, 0.75, 0.75 * s + 0.35 * dice(seed + 8.0)));
      tint = lerp(tint, float3(1.0, 0.93, 0.82), 0.35);
      col = wall * (0.6 + 0.4 * flank) + tint * shine * 2.8;
      // 通りの明かりが、下の階を照らす
      col += lamp * 0.75 * exp(-u.y * 8.0) + lamp * 0.07 * exp(-u.y * 1.6);
      // 屋上のふちの明かり
      col += tint * 0.8 * step(0.78, dice(c + 41.0)) * smoothstep(0.020, 0.010, box.z - u.y);
    }
  }
  // 通りの上の空気も、下から照らされて光る
  col += lamp * 0.10 * (r.y < -0.0001 ? exp(-max(u.y, 0.0) * 2.2) : 0.0) * (1.0 - exp(-dist * 0.12));
  // 遠いほど、もやに溶ける
  return lerp(col, lerp(haze, sky, step(0.0, r.y)), 1.0 - exp(-dist * 0.035 - dist * dist * 0.0010));
}
//@ float3 city(float2 p, float3 night, float3 warm, float3 cool, float tall, float t)：高い所から見わたす、立体の夜の街の色（ビル・窓明かり・車の流れる通り・もや・夜空の全部入り）。これだけで写真として完成しているので、お願いに無いもの（bokeh・stars・雨・雲など）を上に重ねない。night・warm・cool は夜・暖かい明かり・冷たい明かりの色、tall は見る高さ（1 はビルの間、3 は展望台、4 は空の上）、t を進めると前へ飛ぶ（t は「time * 速さ + 街の番号」。街の番号は 0〜500 のどれかで、番号ごとに街並みが変わる。お願いに合わせて、毎回ちがう番号を選ぶ）。空は p.y が 0.2 * tall より上。重いので、1つの点につき2回まで
float3 city(float2 p, float3 night, float3 warm, float3 cool, float tall, float t) {
  return cityLit(p, cityAt(p, tall, t), night, warm, cool, tall, t);
}
//@ （中で使う）float3 citySpot(float3 at, float tall)：画面の場所 at.xy の、奥へ at.z だけ進んだ所。目の真下の地面が (0,0,0)
float3 citySpot(float3 at, float tall) {
  float3 m = skySun(at.xy + float2(0.25, 0.0), 0.2 * tall);
  return skyEye(0.5 + 0.8 * tall, 0.0) + m / max(m.z, 0.2) * at.z;
}
//@ float3 holo(float2 p, float4 g, float3 at, float lie, float tall)：街の空中に浮かぶ、見えない板。.xy は板の上の場所（uv と同じ数え方で、真ん中が 0）、.z は見えている量（ビルに隠れると 0）。at は板の真ん中（.xy は画面の場所、.z は奥行き）。lie は寝かせ方（0.0 は立てる、1.0 は地面と平行）
float3 holo(float2 p, float4 g, float3 at, float lie, float tall) {
  float3 m = citySpot(at, tall), o = skyEye(0.5 + 0.8 * tall, 0.0), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);
  float a = lie * 1.5707963, far = g.w - 100.0 * floor(g.w / 100.0);
  float3 v = float3(0.0, cos(a), sin(a)), n = float3(0.0, sin(a), -cos(a));
  float k = dot(m - o, n) / (abs(dot(r, n)) < 0.0001 ? 0.0001 : dot(r, n));
  if (k <= 0.0) return float3(9.0, 9.0, 0.0);
  float3 q = o + r * k - m;
  return float3(float2(q.x, dot(q, v)) * 1.7 / at.z, saturate((far - k) * 12.0) * exp(-k * 0.03));
}
//@ float cityGlow(float2 p, float4 g, float3 at, float wide, float tall)：at に浮かぶ光が、まわりのビル・ぬれた通り・もやを照らす明るさ。wide は届く広さ
float cityGlow(float2 p, float4 g, float3 at, float wide, float tall) {
  float3 m = citySpot(at, tall), o = skyEye(0.5 + 0.8 * tall, 0.0), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall), l = m - g.xyz;
  float code = floor(g.w / 100.0), far = g.w - 100.0 * code, face = code - 5.0 * floor((code - 0.5) / 5.0), w = wide * at.z / 1.7;
  // もや：目から見えている面までの間で、光のそばを通る所ほど明るい
  float3 e = o + r * clamp(dot(m - o, r), 0.0, far) - m;
  float v = 0.10 / (1.0 + 5.0 * dot(e, e) / (w * w));
  if (code < 0.5) return v;
  float3 n = face < 2.5 ? float3(0.0, 1.0, 0.0) : (face < 3.5 ? float3(r.x < 0.0 ? 1.0 : -1.0, 0.0, 0.0) : float3(0.0, 0.0, r.z < 0.0 ? 1.0 : -1.0));
  float near = 1.0 / (1.0 + dot(l, l) / (w * w)), wet = face < 1.5 ? 1.0 : 0.35;
  v += near * near * (0.15 + 0.85 * saturate(dot(n, normalize(l)))) * (face < 1.5 ? 0.45 : 0.30) * (0.7 + 0.6 * noise(g.xz * 9.0 + g.y * 31.0));
  if (face < 2.5) {
    // ぬれた面に、縦に長くにじんで映る
    float3 d = reflect(r, n);
    e = g.xyz + d * max(dot(l, d), 0.0) - m;
    v += wet * 0.8 * exp(-(e.x * e.x + e.z * e.z + 0.15 * e.y * e.y) / (0.12 * w * w)) * (0.4 + 0.9 * noise(g.xz * 14.0));
  }
  return v * exp(-far * 0.02);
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
//@ float rune(float2 p)：見たことのない国の文字。1文字が1ますで、場所ごとに字が変わる。線の上が 1。看板・画面の文字の列・呪文・機械の表示に使う
float rune(float2 p) {
  float2 c = floor(p), q = frac(p) - 0.5, s = abs(q);
  float a = dice(c + 3.0), b = dice(c + 11.0), e = dice(c + 23.0);
  // 横の線を1〜3本、縦の線を1〜2本、ななめの線を0〜1本。どの字も、横と縦がつながる
  float d = s.x > 0.36 ? 9.0 : min(abs(q.y - 0.30), min(a > 0.45 ? abs(q.y) : 9.0, b > 0.5 ? abs(q.y + 0.34) : 9.0));
  float2 up = float2(a > 0.7 ? q.x : s.x - 0.28, b < 0.4 ? q.x : e > 0.6 ? q.x - 0.28 : q.x + 0.28);
  d = min(d, s.y > 0.36 ? 9.0 : abs(e < 0.5 || q.y < 0.0 ? up.y : up.x));
  d = min(d, e > 0.35 && s.y < 0.34 && q.y < 0.1 ? abs(q.x * (a > 0.5 ? 1.0 : -1.0) - q.y * 0.8 - 0.05) : 9.0);
  return smoothstep(0.085, 0.045, d);
}
//@ float4 wall(float2 p, float4 g, float wide, float many, float kind, float tall, float t)：ビルの壁に付いた看板の、中の場所。.xy は真ん中が 0、上下は -1〜1、左右は -wide〜wide。.z は看板ごとのでたらめな数（0〜1）。many は看板の付く壁の多さ（0.0〜0.36）、kind は種類の番号（0.0・1.0・2.0。種類ごとに、違う壁に付く）
float4 wall(float2 p, float4 g, float wide, float many, float kind, float tall, float t) {
  float code = floor(g.w / 100.0), far = g.w - 100.0 * code, tier = floor((code - 0.5) / 5.0), face = code - 5.0 * tier;
  if (code < 0.5 || face < 2.5 || tier > 1.5) return float4(9.0, 9.0, 0.0, 0.0);
  float3 r = skyDir(p + float2(0.25, 0.0), 0.2 * tall), u = float3(g.x, g.y, g.z + skyEye(0.0, t * 0.15).z);
  float2 c = floor(u.xz);
  float flank = step(face, 3.5), way = flank > 0.5 ? (r.x < 0.0 ? 1.0 : -1.0) : (r.z < 0.0 ? -1.0 : 1.0), h = cityHigh(c);
  float3 box = cityBox(c, tier, h);
  float x = (flank > 0.5 ? u.z - c.y - 0.5 : u.x - c.x - 0.5) * way, w = flank > 0.5 ? box.y : box.x;
  float low = tier > 0.5 ? cityBox(c, 0.0, h).z : 0.12, room = box.z - low;
  float2 seed = c * 3.0 + float2(flank * 7.0 + way * 2.0, tier * 5.0);
  float tallest = min(0.86 * w / wide, 0.44 * room) * (0.65 + 0.35 * dice(seed + kind + 5.0));
  if (tallest < 0.035 || frac(dice(seed) + kind * 0.37) > many) return float4(9.0, 9.0, 0.0, 0.0);
  float2 m = float2((w - tallest * wide) * 0.9 * (2.0 * dice(seed + kind + 1.0) - 1.0), low + 1.1 * tallest + (room - 2.2 * tallest) * lerp(0.3, 1.0, dice(seed + kind + 2.0)));
  float2 q = (float2(x, u.y) - m) / tallest, e = max(abs(q) - float2(wide, 1.0), 0.0);
  // 遠くて細かい絵が見分けられないほど、ならす。もやにも溶ける
  float soft = floor(100.0 * smoothstep(25.0, 90.0, far / tallest)), fade = 0.99 * exp(-far * 0.030 - far * far * 0.0010), off = length(e);
  return float4(clamp(q, float2(-wide, -1.0), float2(wide, 1.0)), dice(seed + kind + 3.0), 2.0 * soft + (off > 0.0 ? 0.6 * fade * exp(-off * 2.6) : 1.0 + fade));
}
//@ float3 wallLit(float3 c, float4 q, float3 col, float3 glow)：街の色 c に、wall の看板の絵の色 col を付けた色。glow は、看板とまわりの壁を照らす光の色
float3 wallLit(float3 c, float4 q, float3 col, float3 glow) {
  float soft = floor(q.w / 2.0), k = q.w - 2.0 * soft;
  if (k < 1.0) return c + glow * k * 0.55;
  float3 lit = lerp(col * (0.86 + 0.14 * sin(q.y * 160.0)), glow * 0.60, soft * 0.01) + glow * 0.10;
  return lerp(c, lit * 1.5, k - 1.0);
}
//@ float3 beam(float2 p, float4 g, float3 a, float3 b, float tall)：街の中の点 a から点 b へ伸びる、立体の線。a と b は、cityAt の .xyz と同じ数え方（横・高さ・奥へ）。.x は線のどこか（a が 0、b が 1）、.y は線までの距離、.z は見えている量（ビルに隠れると 0）。c += 色 * neon(q.y, 0.004) * q.z のように使う
float3 beam(float2 p, float4 g, float3 a, float3 b, float tall) {
  float3 o = skyEye(0.5 + 0.8 * tall, 0.0), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall), d = b - a, w = o - a;
  float far = g.w - 100.0 * floor(g.w / 100.0), m = dot(r, d);
  float s = saturate((dot(d, w) - m * dot(r, w)) / max(dot(d, d) - m * m, 0.00001));
  float3 e = a + d * s - o;
  float k = dot(e, r);
  return float3(s, length(e - r * max(k, 0.0)), step(0.05, k) * saturate((far - k) * 8.0 + 0.5) * exp(-max(k, 0.0) * 0.04));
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
//@ float fire(float2 p, float wide, float tall, float wild, float t)：写真のような炎の熱さ（炎の無い所は 0）。p は、炎の根元を (0,0)、のびる向きを +y にした場所。wide は太さ、tall は高さ（焚き火が主役なら 0.45 と 1.2）、wild は荒さ（0.1 はろうそく、0.7 は焚き火、1.2 は吹き荒れる炎）。wide を tall より大きくすると、火の壁になる。turn で回した場所を渡せば横へ吹く炎、float2(1.2 * sin(角度), length(uv) - 0.45) を渡せば火の輪になる
float fire(float2 p, float wide, float tall, float wild, float t) {
  // 炎の太さを 1 とした場所。横に長い炎は、細い炎がいくつも並ぶ
  float unit = max(min(wide, 0.36 * tall), 0.001), high = tall / unit, more = wide / unit - 1.0, heat = 0.0;
  float2 s = p / unit;
  if (s.y < -0.6 || s.y > 1.5 * high || abs(s.x) > 1.7 + more + 1.4 * wild) return 0.0;
  float z = -1.25 + 0.05 * dice(p * 713.0), calm = smoothstep(0.5, 0.1, wild);
  for (int i = 0; i < 40; i++) {
    float3 q = float3(s, z);
    float amp = wild * (0.08 + 1.05 * sqrt(saturate(q.y / high + 0.04))), f = 1.3;
    // 上へ流れる、大小のうずで、ゆがめる
    for (int j = 0; j < 6; j++) {
      float k = float(j);
      q.xz += amp * sin(float2(q.y * 0.50 - t * 2.2, q.y * 0.42 - t * 1.9) * f + q.zx * f + k * float2(1.7, 4.1)) / f;
      f *= 1.7;
    }
    // 舌の高さは、場所ごとに違い、伸び縮みする
    float tip = lerp(0.50 + 0.85 * noise(float2(q.x * 1.3 + 7.0, t * 0.9 + q.z * 0.7)), 1.0, calm), h = q.y / (high * tip);
    float r = 0.80 * smoothstep(-0.12, 0.30, h) * pow(saturate(1.0 - h), 0.8);
    float side = max(abs(q.x) - more, 0.0), d = sqrt(side * side + q.z * q.z) - r;
    // うすい膜を、真横から見る所ほど明るい
    float fold = abs(sin(q.x * 3.1 + q.z * 1.7 + 1.5 * sin(q.z * 2.3 + q.y * 0.6)));
    heat += smoothstep(0.10, -0.35, d) * smoothstep(-0.14, 0.25, h) * (0.12 + 0.20 * calm + 0.55 * pow(1.0 - fold, 3.0));
    heat += 0.010 / (0.012 + d * d) * smoothstep(-0.08, 0.10, h) * smoothstep(1.02, 0.5, h);
    z += 0.0625;
  }
  return heat * 0.115;
}
//@ float3 burn(float3 c, float x, float3 hot, float3 cool)：fire の仕上げ。うしろの色 c に、熱さ x の炎を重ねた色。hot は芯の色、cool は外の色（焚き火は #ffd070 と #ff4a08、青い炎は #c0f0ff と #2060ff）
float3 burn(float3 c, float x, float3 hot, float3 cool) {
  // うすい所は暗く濃い色、重なった所ほど、芯の色へ
  float3 v = lerp(lerp(cool * cool, cool, smoothstep(0.0, 0.55, x)), hot, smoothstep(0.45, 1.6, x));
  return c * exp(-x * 1.5) + v * (0.8 * x + 0.7 * x * x);
}
//@ （中で使う）float2 billow(float3 q, float tall, float t, float fine)：煙の濃さ（.x）と、こぶの盛り上がり（.y）。fine が 0 なら、細かいところを省く
float2 billow(float3 q, float tall, float t, float fine) {
  // 根元から上へのびる軸からの、遠さ。上へ行くほど太い
  float a = clamp(q.y, 0.0, tall), up = a / max(tall, 0.001), big = tall > 0.01 ? lerp(0.55, 1.6, sqrt(up)) : 1.0;
  float left = 1.0 - length(float3(q.x + 0.45 * up * sin(q.y * 0.8 - t * 0.5), q.y - a, q.z)) / big - 0.45 * up * up;
  if (left < -0.35) return float2(0.0, 0.0);
  // ます目が見えないように、斜めに回し、流してゆがめる
  float3 n = q / lerp(1.0, big, 0.6) - float3(0.0, t, 0.0);
  n = float3(0.80 * n.x + 0.60 * n.y, 0.80 * n.y - 0.60 * n.x, n.z);
  n = float3(n.x, 0.80 * n.y + 0.60 * n.z, 0.80 * n.z - 0.60 * n.y);
  n += 0.13 * sin(n.yzx * 2.3 + t * 0.4) + 0.035 * sin(n.zxy * 6.1 - t * 0.3);
  float lump = 0.50 * puff(n * 1.6 + 3.0);
  if (left + 0.95 * lump < 0.24) return float2(0.0, 0.0);
  lump += 0.28 * puff(n * 3.7 + 11.0);
  lump += fine > 0.5 ? 0.15 * puff(n * 8.3 + 5.0) + 0.09 * puff(n * 17.0) : 0.10;
  return float2(saturate((left + 0.95 * lump - 0.72) * 3.2), lump);
}
//@ float3 smoke(float2 p, float wide, float tall, float thick, float heat, float t)：立体の煙。p は、根元を (0,0) にした場所。tall が 0.0 なら半径 wide のかたまり（爆発・土けむり）、0.0 より大きければ上へのびる煙。thick は濃さ（0.15 は湯気、1.0 は黒煙）、heat は中の熱（ただの煙は 0.0）。重いので、1つの点につき2回まで
float3 smoke(float2 p, float wide, float tall, float thick, float heat, float t) {
  float3 q = float3(p / max(wide, 0.001), 0.0), l = normalize(float3(-0.55, 0.75, 0.45));
  float high = tall / max(wide, 0.001), clear = 1.0, shine = 0.0, glow = 0.0, gap = 0.11, go = gap;
  if (abs(q.x) > 2.4 || q.y < -1.2 || q.y > high + 1.9) return float3(0.0, 0.0, 0.0);
  q.z = 1.65 - gap * (0.4 + 0.2 * dice(p * 713.0));
  for (int i = 0; i < 44; i++) {
    if (q.z < -1.65 || clear < 0.05) break;
    float2 v = billow(q, high, t, 1.0);
    if (v.x <= 0.01) { q.z -= gap; go = gap; continue; }
    if (go > gap * 0.99) {
      // 煙に入ったところ。ふちの場所を、細かくさがす
      float out0 = q.z + gap, in0 = q.z;
      for (int k = 0; k < 3; k++) { float m = 0.5 * (out0 + in0); if (billow(float3(q.xy, m), high, t, 1.0).x > 0.01) in0 = m; else out0 = m; }
      q.z = in0;
      go = gap * 0.35;
      v = billow(q, high, t, 1.0);
    }
    float take = clear * (1.0 - exp(-max(v.x, 0.08) * go * 17.0 * thick));
    float near = billow(q + l * 0.13, high, t, 1.0).x, far = billow(q + l * 0.45, high, t, 0.0).x;
    shine += take * (0.72 * exp(-1.8 * near - 1.3 * far) + 0.28 * saturate(1.1 - 0.8 * near) * (1.0 - 0.6 * far));
    // 中のほうと、こぶの谷ほど熱い
    glow += take * pow(saturate(1.55 - length(float3(q.x, q.y - clamp(q.y, 0.0, high), q.z)) - 1.1 * v.y), 2.0);
    clear -= take;
    q.z -= go;
    go = min(go * 1.35, gap * 0.98);
  }
  float cover = 1.0 - clear;
  return float3(saturate(cover * 1.05), saturate(shine / max(cover, 0.001) * 1.3), heat * glow);
}
//@ float3 smoky(float3 c, float3 w, float3 lit, float3 shade)：smoke の仕上げ。w は smoke の結果、lit は明るい側の色、shade は影の色
float3 smoky(float3 c, float3 w, float3 lit, float3 shade) {
  return lerp(c, lerp(shade, lit, w.y), w.x);
}
//@ （中で使う）float relief(float2 q, float rocky, float n)：大地の高さ（0〜1 くらい）。n は重ねる細かさの数
float relief(float2 q, float rocky, float n) {
  // 目の前から奥へ、曲がりながら続く谷。まわりほど高い
  float way = abs(q.x - 4.0 * sin(q.y * 0.11) - 1.5 * sin(q.y * 0.27)), v = 0.0, a = 0.62, w = 1.0;
  // 先に、ゆるく曲げておく（ます目が見えないように）
  float2 x = q * 0.17 + 0.16 * sin(q.yx * 0.31 + float2(1.0, 4.0)) + 0.06 * sin(q.yx * 0.83 + float2(3.0, 0.5));
  for (int i = 0; i < 11; i++) {
    if (float(i) >= n) break;
    float r = 1.0 - abs(2.0 * noise(x) - 1.0);
    r *= r;
    v += a * r * w;
    // 尾根ほど、細かく荒い。砂丘は、大きな形だけ
    w = lerp(0.5, saturate(r * 1.5 + 0.15), rocky);
    x = float2(1.62 * x.x + 1.24 * x.y, 1.62 * x.y - 1.24 * x.x) + 5.7;
    a *= lerp(0.20, 0.50, rocky);
  }
  return v * lerp(lerp(0.50, 0.16, rocky), 1.0, smoothstep(0.3, 5.0, way));
}
//@ float4 land(float2 p, float level, float high, float steep, float rocky, float snow, float2 sun, float t)：見わたす、立体の大地。level は地平線の高さで、「地平線の高さ」のつまみにする。high は見る高さ（0.3 は地上、2.0 は空の上）、steep はけわしさ（0.3 は丘、0.5 は砂丘、1.0 は高い山）、rocky は岩らしさ（0.0 は砂丘、0.2 は雪原や草原、1.0 は岩山）、snow は雪や草が積もり始める高さ（0.0 は全部、0.3 は山の上のほう、2.0 は積もらない）、sun は太陽か月の場所、t は「time * 0.2 + 0〜500 の番号」（番号ごとに地形が変わる）。重いので、1つの点につき1回だけ
float4 land(float2 p, float level, float high, float steep, float rocky, float snow, float2 sun, float t) {
  float3 r = skyDir(p, level), s = skySun(sun, level), l = normalize(float3(s.x, max(s.y, 0.10), 0.4 * s.z)), o = skyEye(high, t);
  float tall = 3.2 * steep, few = rocky < 0.2 ? 3.0 : 5.0;
  o.x += 4.0 * sin(o.z * 0.11) + 1.5 * sin(o.z * 0.27);
  o.y += tall * relief(o.xz, rocky, 3.0) + 0.25;
  // いちばん高い所より上は、とばす
  float at = r.y < 0.0 ? max((tall * 1.2 - o.y) / r.y, 0.3) : 0.3, was = at, on = 1.0, near = 9.0, best = at;
  for (int i = 0; i < 60; i++) {
    float3 u = o + r * at;
    if ((u.y > tall * 1.2 && r.y > 0.0) || at > 70.0) { on = 0.0; break; }
    float gap = u.y - tall * relief(u.xz, rocky, few);
    if (gap < 0.001 * at) break;
    if (gap / at < near) { near = gap / at; best = at; }
    was = at;
    at += max(gap * lerp(0.9, 0.62, rocky), 0.010 * at);
  }
  // 当たらなければ、空か、遠くのもやの中。稜線をかすめた所は、うすく描いて、なめらかにする
  float miss = 1.0 - on;
  if (miss > 0.5 && r.y < 0.0) return float4(1.0, 50.0, 0.0, 0.0);
  if (miss > 0.5) { on = smoothstep(0.004, 0.0, near); at = best; was = best; }
  if (on <= 0.0) return float4(0.0, 0.0, 0.0, 0.0);
  for (int k = 0; k < 4; k++) {
    float m = 0.5 * (was + at);
    float3 u = o + r * m;
    if (u.y < tall * relief(u.xz, rocky, few)) at = m; else was = m;
  }
  float3 g = o + r * at;
  float e = 0.0022 * at + 0.002, n = clamp(11.0 - log2(at + 1.0) * 1.3, 5.0, 11.0), h = relief(g.xz, rocky, n), sand = saturate(1.0 - rocky * 8.0);
  // 砂の上の、風の筋
  float wind = sand * 0.05 * exp(-at * 0.25) * cos(dot(g.xz + 0.12 * noise(g.xz * 3.0), float2(17.0, 31.0)) + 3.0 * noise(g.xz * 2.0));
  float3 m = normalize(float3((h - relief(g.xz + float2(e, 0.0), rocky, n)) * tall / e + wind * 0.5, 1.0, (h - relief(g.xz + float2(0.0, e), rocky, n)) * tall / e + wind));
  // 影：太陽のほうへ進んで、さえぎるものをさがす
  float lit = 1.0, spot = lerp(0.65 + 0.7 * cloud(g.xz * 5.0), 1.0, sand);
  for (int j = 1; j <= 8; j++) {
    float far = 0.03 + 0.05 * float(j * j);
    float3 u = g + l * far;
    lit = min(lit, 0.5 + 3.0 * (u.y - tall * relief(u.xz, rocky, 3.0)) / far);
  }
  lit = saturate(lit) * saturate(dot(m, l) * 1.2) * lerp(1.0, spot, 0.5);
  // へこんだ所と、下を向いた所は暗い
  float dim = saturate(0.45 + 1.1 * (h - relief(g.xz, rocky, 3.0)) + 0.5 * h) * (0.5 + 0.5 * m.y) * spot;
  float top = snow <= 0.0 ? 1.0 : smoothstep(snow - 0.10, snow + 0.10, h + 0.12 * (noise(g.xz * 2.5) - 0.5));
  return float4(on, floor(saturate(dim) * 100.0) + min(lit, 0.99), top * smoothstep(0.50, 0.75, m.y + 0.16 * noise(g.xz * 6.0)), exp(-at * 0.05));
}
//@ float3 ground(float3 c, float4 g, float3 rock, float3 cover, float3 glow, float3 haze, float fog)：land の仕上げ。c はうしろの空の色、rock は岩や砂の色、cover は積もるもの（雪・草・砂）の色、glow は日の光の色、haze は遠くのもやの色（skyColor の low と同じ色にする）、fog はもやの濃さ（1.0 は晴れ、4.0 は霧や水の中）
float3 ground(float3 c, float4 g, float3 rock, float3 cover, float3 glow, float3 haze, float fog) {
  float dim = floor(g.y) / 100.0;
  float3 v = lerp(rock * (0.6 + 0.6 * dim), cover, g.z) * (haze * 0.7 * dim + glow * frac(g.y) * 1.6);
  return lerp(c, lerp(haze, v, pow(g.w, fog)), g.x);
}
//@ float4 drift(float2 p, float k, float size, float many, float2 go, float t)：たくさん舞うものの、1枚の中の場所。k は層（0.0 がいちばん奥、5.0 がいちばん手前）、size は大きさ（花びらは 0.08、雪は 0.03）、many は量（0〜1）、go は流れる向きと速さ（降るなら float2(0.1, -0.25)、昇るなら float2(0.0, 0.2)）。.xy は1枚の中の場所（真ん中が 0、ふちが ±1）、.z は1枚ごとのでたらめな数、.w は光の当たり方（0〜1）
float4 drift(float2 p, float k, float size, float many, float2 go, float t) {
  // 奥（k が 0）は小さくたくさん、手前ほど大きく、速い
  float big = size * (0.45 + 0.17 * k + 0.055 * k * k), room = 3.4;
  // 層ごとに向きを変え、列ごとにずらす（ます目が見えないように）
  float2 g = turn(p - go * t * (0.55 + 0.22 * k), 0.35 + 0.5 * k) / (big * room) + k * 19.3;
  float col = floor(g.x);
  g.y += 7.0 * dice(float2(col, k + 3.0));
  float2 c = float2(col, floor(g.y));
  float s = dice(c + k * 7.1), u = dice(c + 31.7), w = dice(c + 57.9);
  if (u * 0.999 >= many) return float4(9.0, 9.0, 0.0, 0.0);
  float2 at = 0.11 * (2.0 * float2(dice(c + 3.3), dice(c + 8.8)) - 1.0) + 0.05 * float2(sin(t * (0.9 + s) + s * 40.0), cos(t * (0.7 + u) + u * 40.0));
  float2 v = turn((g - c - 0.5 - at) * room / (0.65 + 0.35 * dice(c + 77.1)), w * 6.283 + t * 1.6 * (s - 0.5) + 0.6 * sin(t * 1.1 + s * 20.0));
  // ひらひらと、ひっくり返る
  float flip = s * 9.0 + t * (0.7 + 1.2 * u);
  v.x /= max(abs(cos(flip)), 0.18);
  return float4(v, w, 0.35 + 0.65 * abs(sin(flip * 0.5 + 0.8)));
}
//@ float2 petal(float2 q, float soft)：桜の花びら。.x は形（0〜1）、.y は色に掛ける濃さ。q は drift の .xy、soft はふちのぼけ
float2 petal(float2 q, float soft) {
  // 根元は細く、先に切れこみがある
  float y = saturate(q.y * 0.5 + 0.5), wide = 0.80 * pow(y, 0.65) * sqrt(saturate(1.10 - y)) * 1.45;
  float d = max(abs(q.x) - wide, q.y - 0.72 - 0.75 * abs(q.x) + 0.9 * q.x * q.x);
  float vein = 0.5 + 0.5 * cos(q.x * 15.0 / (0.30 + y));
  return float2(smoothstep(soft, -soft, d) * smoothstep(-1.0, -0.9, q.y), 0.72 + 0.36 * y - 0.05 * vein * saturate(1.1 - y));
}
//@ float2 leaf(float2 q, float points, float soft)：葉。points が 1.0 なら木の葉、7.0 ならもみじ。返すものは petal と同じ
float2 leaf(float2 q, float points, float soft) {
  float a = atan2(q.x, q.y + 0.25), r = length(q + float2(0.0, 0.25)), d, vein;
  if (points < 2.0) {
    // 先のとがっただ円と、まん中の筋、ななめの筋
    d = abs(q.x) - 0.48 * pow(saturate(1.0 - pow(abs(q.y - 0.1) / 0.88, 1.7)), 0.8) * (1.0 + 0.05 * sin(q.y * 40.0));
    vein = max(smoothstep(0.045, 0.0, abs(q.x)), 0.6 * smoothstep(0.16, 0.0, abs(frac((q.y - 0.7 * abs(q.x)) * 5.0) - 0.5)));
  } else {
    // もみじのように、指を広げた形。まん中の指ほど長い
    float wide = 4.9 / points, id = clamp(floor(a / wide + 0.5), 0.5 - 0.5 * points, 0.5 * points - 0.5), b = abs(a / wide - id);
    float far = 1.18 - 0.62 * pow(abs(id * wide) / 2.4, 1.5);
    d = 0.55 * (r - 0.30 - (far - 0.30) * pow(saturate(1.0 - 2.0 * b), 1.5) * (1.0 + 0.10 * sin(r * 38.0)));
    vein = smoothstep(0.035, 0.0, r * abs(sin(a - id * wide)));
  }
  // じく
  float stem = max(abs(q.x - 0.10 * q.y * q.y) - 0.022, max(q.y + 0.2, -0.98 - q.y));
  return float2(smoothstep(soft, -soft, min(d, stem)), 0.95 - 0.35 * vein + 0.30 * (noise(q * 4.0) - 0.5));
}
//@ float2 flake(float2 q, float id, float soft)：雪の結晶。id は drift の .z。soft を 0.25 より大きくすると、丸い雪の粒になる。返すものは petal と同じ
float2 flake(float2 q, float id, float soft) {
  // 六つに折りたたんで、枝を描く。ぼけるほど、丸い粒になる
  float r = length(q), a = abs(frac(atan2(q.x, q.y) / 1.0471976 + 0.5) - 0.5) * 1.0471976, d = r - 0.10, blur = saturate(soft * 5.0 - 0.5);
  float2 v = r * float2(cos(a), sin(a));
  d = min(d, max(v.y - 0.035, v.x - 0.92));
  for (int i = 0; i < 3; i++) {
    float k = float(i), at = 0.28 + 0.24 * k + 0.10 * (dice(float2(id * 91.0, k)) - 0.5);
    float2 b = float2(0.5 * (v.x - at) + 0.866 * v.y, 0.5 * v.y - 0.866 * (v.x - at));
    d = min(d, max(abs(b.y) - 0.028, max(-b.x, b.x - (0.34 - 0.07 * k) * (0.5 + dice(float2(id * 57.0, k + 4.0))))));
  }
  return float2(smoothstep(soft, -soft, lerp(d, r - 0.5, blur)), 1.0);
}
