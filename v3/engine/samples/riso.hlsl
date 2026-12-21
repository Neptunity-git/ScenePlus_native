// 版画：3つの版を、少しずつずらして、ガシャンと刷り重ねる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// 絵のもと。x・y・z が、3つの版の濃さ
float3 plan(float2 p) {
  float t = time * 0.6;
  // 夕方の空。上は桃色、下は黄色
  float sky = saturate(0.55 + 0.5 * p.y);
  float3 v = float3(0.06 + 0.62 * sky * sky, 0.75 - 0.62 * sky, 0.42 * sky * sky * sky);
  // 大きな月。叩くと、ぷるんとゆれる
  float2 s = p - float2(0.45 * sin(t * 0.7), 0.16 + 0.08 * sin(t));
  float r = length(s), size = 0.56 + 0.05 * sin(keyTime * 24.0) * exp(-keyTime * 4.0);
  float ball = saturate(0.45 + 0.8 * dot(s, float2(0.72, -0.72)) / size);
  float2 hole = s - float2(-0.17, 0.12), hole2 = s - float2(0.16, 0.24), hole3 = s - float2(0.05, -0.10);
  float pit = max(smoothstep(0.125, 0.115, length(hole)), max(smoothstep(0.075, 0.065, length(hole2)), smoothstep(0.055, 0.045, length(hole3))));
  float3 moon = float3(0.10 + 0.95 * ball * ball, 0.95 - 0.30 * ball, 0.75 * ball * ball * ball);
  moon.x = saturate(moon.x + 0.30 * pit);
  v = lerp(v, moon, smoothstep(0.004, -0.004, r - size));
  // 流れる雲。丸をつなげて、下を平らに切る
  for (int j = 0; j < 3; j++) {
    float k = float(j), wide = 3.6 + k, x = p.x + t * (0.22 + 0.12 * k) + k * 1.9;
    float2 q = float2(x - wide * floor(x / wide + 0.5), p.y - 0.52 + 0.34 * k - 0.05 * sin(k * 5.0));
    float puff = min(min(length(q) - 0.17, length(q - float2(0.22, -0.03)) - 0.12), min(length(q + float2(0.23, 0.03)) - 0.13, length(q - float2(0.40, -0.08)) - 0.07));
    float on = smoothstep(0.004, -0.004, max(puff, -q.y - 0.09));
    v = lerp(v, float3(0.30 * saturate(0.35 - q.y * 4.0), 0.0, 0.30 * saturate(0.2 - q.y * 4.0)), on);
  }
  // 手前の波。3枚重ねる
  for (int i = 0; i < 3; i++) {
    float k = float(i), y = -0.22 - 0.27 * k + 0.11 * sin(p.x * (2.6 - 0.4 * k) + t * (1.4 + 0.5 * k) + k * 2.1) + 0.035 * sin(p.x * 7.0 - t * 2.0 + k);
    float on = smoothstep(0.004, -0.004, p.y - y), top = saturate((y - p.y) * 2.6);
    float foam = smoothstep(0.045, 0.035, y - p.y);
    v = lerp(v, lerp(float3(0.04 + 0.30 * top * k, 0.22 * (2.0 - k) * (1.0 - top), 0.45 + 0.55 * top), float3(0.0, 0.0, 0.0), foam), on);
  }
  return saturate(v);
}
// 1つの版。ななめに並べた点の大きさで、濃さを表す。濃い所は、点がくっついて面になる
float dots(float2 uv, float angle, float fine, int which, float2 slip) {
  float c = cos(angle), s = sin(angle);
  float2 p = uv + slip, q = float2(c * p.x + s * p.y, c * p.y - s * p.x) * fine, f = frac(q) - 0.5;
  float3 v = plan(p);
  float dark = which == 0 ? v.x : which == 1 ? v.y : v.z;
  float r = sqrt(dark) * 0.74, w = max(fwidth(q.x) + fwidth(q.y), 0.02) * 0.6;
  return smoothstep(r + w, r - w, length(f)) * step(0.03, dark);
}
// 版が落ちてくる動き。0 で宙に浮いていて、1 で刷り終わる
float press(float late) {
  return smoothstep(0.0, 0.11, keyTime - late);
}

float4 risograph(
  float2 uv,
  float3 one,    // 1つ目のインク = #ff4f6d：夕焼けと、かげ
  float3 two,    // 2つ目のインク = #ffd23f：月と、空の下のほう
  float3 three,  // 3つ目のインク = #1f6fd0：波
  float3 sheet,  // 紙の色 = #fbf6ea
  float fine,    // 点の細かさ 8..70 = 32：小さいほど、点が大きく見える
  float miss,    // 版ずれ 0..1 = 0.35：大きいほど、色がずれて刷られる
  float rough    // インクのかすれ 0..1 = 0.45
) {
  float3 on = float3(press(0.05), press(0.17), press(0.29));
  float2 dir = float2(cos(keyCount * 2.4), sin(keyCount * 2.4)) * (0.035 * miss);
  float fall = 0.35;
  float a1 = dots(uv, 0.26, fine, 0, dir + fall * (1.0 - on.x) * float2(0.0, -1.0));
  float a2 = dots(uv, 1.31, fine, 1, -dir.yx + fall * (1.0 - on.y) * float2(1.0, 0.0));
  float a3 = dots(uv, 0.79, fine, 2, float2(-dir.x, dir.y) + fall * (1.0 - on.z) * float2(-1.0, 0.0));
  // かすれと、ごま塩のような抜け
  float2 g = floor(uv * 260.0);
  float3 dry = 1.0 - rough * float3(step(0.86, dice(g)), step(0.86, dice(g + 31.0)), step(0.86, dice(g + 77.0))) * 0.8;
  float3 ink = float3(a1, a2, a3) * on * dry;
  // インクは光をさえぎるので、重なるほど暗くなる（掛け算）
  float3 white = float3(1.0, 1.0, 1.0);
  float3 c = sheet * (0.97 + 0.03 * dice(g + 5.0)) * lerp(white, one, ink.x) * lerp(white, two, ink.y) * lerp(white, three, ink.z);
  float a = smoothstep(0.0, 0.05, keyTime);
  // 版が当たるたびに、少し光る
  c += 0.10 * (exp(-abs(keyTime - 0.16) * 40.0) + exp(-abs(keyTime - 0.28) * 40.0) + exp(-abs(keyTime - 0.40) * 40.0));
  return float4(saturate(c) * a, a);
}
