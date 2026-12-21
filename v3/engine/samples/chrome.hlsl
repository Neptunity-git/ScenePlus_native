// 溶けた金属が、画面をおおって、うねる
float swell(float2 p, float t, float shake) {
  float2 q = p;
  // 曲げた場所を、また曲げる。くり返すほど、流れたような形になる
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    q += 0.62 * sin(q.yx * 1.35 + float2(t + k * 1.7, 1.3 * k - t * 0.8));
  }
  float h = sin(q.x * 1.2) * cos(q.y * 1.1) + 0.35 * sin(q.x * 2.3 + q.y * 1.7);
  // 叩いた所（真ん中）から広がる波
  float r = length(p), gap = r - shake * 5.0;
  return h + 0.55 * sin(gap * 9.0) * exp(-gap * gap * 1.6) * exp(-shake * 1.1);
}
// 映りこむスタジオ。白い板の明かりと、暗い床
float studio(float3 d) {
  float up = d.y * 0.5 + 0.5;
  float v = 0.03 + 0.34 * smoothstep(0.46, 1.0, up);
  v += 1.15 * smoothstep(0.60, 0.65, up) * smoothstep(0.88, 0.80, up) * smoothstep(-0.95, -0.2, d.x + 0.4 * d.y);
  v += 0.75 * smoothstep(0.05, 0.0, abs(d.x - 0.55 + 0.2 * d.y)) * smoothstep(-0.7, 0.3, d.y);
  v += 0.30 * smoothstep(0.44, 0.30, up) * smoothstep(0.10, 0.26, up);
  return v;
}

float4 liquidChrome(
  float2 uv,
  float3 tint,   // 金属の色 = #e6ecff：銀・金・銅など
  float3 shade,  // かげの色 = #2a1a6e：暗い所に少しまざる色
  float fine,    // うねりの細かさ 0.4..4 = 1.3：大きいほど、細かく波打つ
  float bump,    // うねりの深さ 0.1..2 = 0.75：大きいほど、映りこみが大きくゆがむ
  float prism,   // 虹 0..1 = 0.45：光が、赤・緑・青に分かれる強さ
  float speed    // 速さ 0..2 = 0.45：0 で止まる
) {
  float2 p = uv * fine;
  float t = time * speed + 3.0, e = 0.012, shake = keyTime;
  float h = swell(p, t, shake);
  float2 slope = float2(swell(p + float2(e, 0.0), t, shake) - h, swell(p + float2(0.0, e), t, shake) - h) / e;
  // 真ん中から、しずくが広がって画面をおおう
  float front = keyTime * 4.2 - 0.05 + 0.22 * h, r = length(uv), inside = front - r;
  float rim = exp(-max(inside, 0.0) * 9.0);
  slope -= uv / max(r, 0.001) * rim * 5.0;
  float3 n = normalize(float3(-slope * bump, 1.0));
  float3 look = normalize(float3(uv * 0.22, -1.0)), m = reflect(look, n);
  float3 side = float3(0.11, 0.05, 0.0) * prism;
  float3 c = float3(studio(normalize(m - side)), studio(m), studio(normalize(m + side)));
  float edge = pow(1.0 - saturate(n.z), 1.5);
  c = c * tint + shade * (0.22 + 0.5 * edge);
  c += prism * edge * 0.35 * (0.5 + 0.5 * cos(6.28318 * (n.x * 0.7 + n.y * 0.5 + float3(0.0, 0.33, 0.67))));
  c = 1.0 - exp(-c * 1.7);
  float a = smoothstep(0.0, 0.02, inside);
  return float4(c * a, a);
}
