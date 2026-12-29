// 積もる花びら。桜の花びらが舞い降りて、ウィンドウの上と、画面の下に積もる。ウィンドウを動かすと、こぼれ落ちる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// 花びら1枚。.x は花びらの中か、.y は根元（0）から先（1）、.z は筋とふちの濃さ。d は真ん中からの場所、turn は向き、thin は裏返る途中の細さ
float3 petal(float2 d, float turn, float thin, float px) {
  float c = cos(turn), s = sin(turn);
  float2 p = float2(c * d.x + s * d.y, (c * d.y - s * d.x));
  p.x /= max(thin, 0.22);
  float up = saturate(p.y * 0.5 + 0.5), wide = 0.72 * pow(up, 0.62) * pow(saturate(1.0 - up), 0.36) * 1.9;
  float notch = 0.20 * saturate(1.0 - abs(p.x) * 5.0); // 先の切れこみ
  float side = wide - abs(p.x), tip = 1.0 - notch - abs(p.y);
  float in1 = smoothstep(0.0, px * 1.5 / max(thin, 0.3), side) * smoothstep(0.0, px * 1.5, tip) * step(abs(p.y), 1.0);
  float vein = 0.5 + 0.5 * cos(p.x * 22.0 / (0.35 + up));
  return float3(in1, up, 0.35 * vein * (1.0 - up) + smoothstep(0.16, 0.0, min(side, tip)) * 0.5);
}

float4 petalPile(
  float2 uv,
  sampler2D trace, // 積もったもの：「積もる」の箱をつなぐ
  float3 tip,      // 花びらの色 = #ffe3ec
  float3 root,     // 根元の色 = #ef7fa6
  float size,      // 花びらの大きさ 0.012..0.05 = 0.022
  float many,      // 舞う量 0.0..1.0 = 0.5
  float speed      // 舞う速さ 0.2..2.0 = 0.7
) {
  float drop = 2.67 * min(time, 1.2) + 1.0 * max(time - 1.2, 0.0); // 崩れて落ちる花びらの進み。初めの、どさっと落ちる間は速い
  float px = length(fwidth(uv)) * 0.7 / size;
  float4 o = float4(0.0, 0.0, 0.0, 0.0);
  // 積もった花びら（奥から手前へ 4 枚重ね）と、いちばん手前は、崩れて落ちている花びら
  for (int k = 0; k < 5; k++) {
    float n = float(k), falls = step(3.5, n), grid = size * (falls > 0.5 ? 1.7 : 1.15);
    float2 q = uv / grid + float2(n * 0.37, n * 0.61 + falls * drop / grid), c0 = floor(q + 0.5);
    for (int j = 0; j < 9; j++) {
      float2 c = c0 + float2(fmod(float(j), 3.0) - 1.0, floor(float(j) / 3.0) - 1.0), r = float2(dice(c + n * 13.0), dice(c + n * 29.0 + 7.0));
      float2 at = (c + (r - 0.5) * 0.7 - float2(n * 0.37, n * 0.61 + falls * drop / grid)) * grid;
      // 花びらの真ん中が積もっている所にあれば、1枚まるごと出す
      float4 m = tex2D(trace, at + float2(0.0, 0.004));
      float here = falls > 0.5 ? step(0.25 + 0.5 * r.x, m.r) : step(0.45, m.a - m.r);
      if (here < 0.5) continue;
      float3 f = petal((uv - at) / size, r.x * 6.283 + falls * time * 5.0 * (r.y - 0.5), 0.55 + 0.45 * r.y, px);
      float deep = saturate(tex2D(trace, at + float2(0.0, 0.03)).a) * (1.0 - falls);
      float3 tint = lerp(root, tip, saturate(0.15 + 1.1 * f.y + 0.3 * (r.y - 0.5))) * (1.0 - 0.12 * f.z);
      tint = lerp(tint, root * 0.86, deep * (0.34 - 0.07 * n) + 0.10 * r.x);
      // 下の花びらに落ちる、うすいかげ
      float shade = petal((uv - at) / size + float2(-0.10, 0.16), r.x * 6.283, 0.55 + 0.45 * r.y, px * 6.0).x * 0.22 * (1.0 - falls);
      o.rgb *= 1.0 - shade;
      o = lerp(o, float4(tint, 1.0), f.x);
    }
  }
  // 舞っている花びら。裏返りながら、左右にゆれて降りてくる
  for (int k = 0; k < 4; k++) {
    float n = float(k), big = size * (0.75 + 0.35 * n), grid = big * (7.0 + 2.0 * n), fast = speed * (0.13 + 0.06 * n);
    float2 q = float2(uv.x + 0.10 * time * fast * 3.0, uv.y + time * fast) / grid;
    float2 c0 = floor(q);
    for (int j = 0; j < 3; j++) {
      float2 c = c0 + float2(float(j) - 1.0, 0.0), r = float2(dice(c + n * 17.0 + 3.0), dice(c + n * 5.0 + 51.0));
      if (r.x > many) continue;
      float t = time * (0.9 + r.y) + r.x * 40.0;
      float2 d = (q - c - 0.5) * grid - float2(sin(t) * 0.9 + (r.y - 0.5) * 2.0, (dice(c + 9.0) - 0.5) * grid / big * 0.55 + 0.35 * cos(t * 2.0)) * big;
      // 叩いたあと、画面の上から降りてくる
      if (uv.y - screenEdge.y + (time + 0.1) * (fast + 0.5) + 0.3 * r.y < 0.15) continue;
      float3 f = petal(d / big, t * 0.8 + r.y * 6.0, abs(cos(t * 1.3)), px * size / big);
      float3 tint = lerp(root, tip, saturate(0.25 + f.y - 0.22 * (0.5 - 0.5 * sin(t * 1.3)))) * (1.0 - 0.10 * f.z);
      o = lerp(o, float4(tint, 1.0), f.x * (n > 2.5 ? 0.85 : 1.0));
    }
  }
  return o;
}
