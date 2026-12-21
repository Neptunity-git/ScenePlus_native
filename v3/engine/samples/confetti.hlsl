// 紙吹雪：はじけて舞い上がり、くるくる裏返りながら降ってくる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
float2 turn(float2 p, float a) {
  float c = cos(a), s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float4 confetti(
  float2 uv,
  float3 gold,   // 金の色 = #ffc53d
  float3 red,    // 色 1 = #ff3d6e
  float3 blue,   // 色 2 = #28b8ff
  float3 green,  // 色 3 = #7be05a
  float many,    // 紙の多さ 0..1 = 0.62
  float size,    // 紙の大きさ 0.4..2 = 1
  float fall,    // 落ちる速さ 0..2 = 0.7
  float spin     // 裏返る速さ 0..3 = 1
) {
  float t = keyTime, seed = keyCount * 11.0, px = length(fwidth(uv)) * 0.8;
  float4 sum = float4(0.0, 0.0, 0.0, 0.0);
  // はじめに下からはじけて広がり、あとは、ゆっくり落ちる
  float burst = 1.0 - exp(-t * 4.6), up = 1.15 * (1.0 - exp(-t * 3.2)) - fall * 0.62 * t;
  // 奥の紙から順に描いて、手前の紙を重ねる
  for (int i = 0; i < 6; i++) {
    float k = float(i), depth = k / 5.0, grid = lerp(4.6, 1.7, depth), near = lerp(0.75, 1.5, depth);
    float2 from = float2(0.0, -1.25);
    float2 q = (uv - from) / max(burst, 0.02) + from - float2(0.0, (up - 1.15) * near);
    q.x += 0.10 * near * sin(q.y * 1.7 + time * 0.8 + k * 1.9);
    float2 g = q * grid + float2(k * 13.7, k * 5.1 + seed), c = floor(g);
    for (int s = 0; s < 2; s++) {
      // となりのますから、はみ出した紙も見る
      float2 cell = c + (s == 0 ? float2(0.0, 0.0) : float2(frac(g.x) < 0.5 ? -1.0 : 1.0, 0.0));
      float a = dice(cell + 0.7), b = dice(cell + 5.3), d = dice(cell + 9.1);
      if (dice(cell + 17.0) > many * lerp(1.0, 0.72, depth)) continue;
      // もとの置き場所が遠い紙は、出さない。はじめは、ひとかたまりで飛び出す
      float2 home = (cell + 0.5 - float2(k * 13.7, k * 5.1 + seed)) / grid;
      if (length((home - from) * float2(0.85, 1.0)) > 2.7 + 0.9 * dice(cell + 23.0)) continue;
      float2 v = g - cell - 0.5 - 0.46 * (float2(b, d) - 0.5);
      v.x -= 0.16 * sin(time * (1.0 + b) + a * 40.0);
      float whirl = a * 6.28318 + time * spin * (1.6 + 2.6 * d) * (b < 0.5 ? -1.0 : 1.0), flip = d * 6.28318 + time * spin * (3.0 + 4.5 * a) + 7.0 * exp(-t * 2.5);
      v = turn(v, whirl * 0.45);
      // 傾いた紙は、つぶれて見える。少し反った形にする
      float open = cos(flip), wide = 0.155 * size, high = wide * lerp(0.55, 1.25, b);
      v.y += 0.05 * sin(flip) * cos(v.x / wide * 1.4);
      float soft = grid * px + lerp(0.0, 0.012, saturate(depth * 2.5 - 1.5)) + 0.012 * saturate(1.0 - depth * 4.0);
      float2 far = abs(v) - float2(wide, high * max(abs(open), 0.06));
      float body = d > 0.80 ? length(v / float2(1.0, max(abs(open), 0.06))) - wide * 0.85 : max(far.x, far.y);
      float on = smoothstep(soft, -soft, body);
      // うしろの画面に落ちる、うすい影
      float2 low = abs(v + float2(-0.04, 0.07)) - float2(wide, high * max(abs(open), 0.06));
      float shadow = smoothstep(0.09, -0.05, max(low.x, low.y)) * 0.20;
      float3 paint = a < 0.40 ? gold : a < 0.62 ? red : a < 0.83 ? blue : green;
      // 裏は少し暗い。光を向いた瞬間に、きらっと光る
      float face = 0.62 + 0.38 * open * (open > 0.0 ? 1.0 : -0.55), shine = pow(saturate(cos(flip - 0.6 + v.x * 2.2)), 26.0) * (a < 0.40 ? 1.0 : 0.55);
      float3 col = saturate(paint * (face + 0.16 * v.y / max(high, 0.001) * abs(open)) * lerp(0.72, 1.06, depth) + shine);
      sum = sum * (1.0 - shadow) + float4(0.0, 0.0, 0.0, shadow);
      sum = lerp(sum, float4(col, 1.0), on);
    }
  }
  return sum * saturate(t * 14.0);
}
