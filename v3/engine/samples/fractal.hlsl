// どこまでも続く、折り紙のような回廊を飛ぶ
float2 turn(float2 p, float a) {
  float c = cos(a), s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
}
// いちばん近い壁までの距離（x）と、色を決める数（y）
float2 hall(float3 p, float fold, float bend) {
  p.xy = turn(p.xy, p.z * bend);
  float tunnel = length(p.xy);
  p.z = p.z - 2.0 * floor(p.z / 2.0) - 1.0;
  float size = 1.0, trap = 9.0;
  // 空間を鏡で折って、縮める。これをくり返すと、細かい形が勝手に生まれる
  for (int i = 0; i < 6; i++) {
    p = abs(p) - float3(0.62, 0.78, 0.44);
    if (p.x < p.y) p.xy = p.yx;
    if (p.x < p.z) p.xz = p.zx;
    p.xy = turn(p.xy, fold);
    p = p * 1.62 - float3(0.32, 0.0, 0.12);
    size *= 1.62;
    trap = min(trap, abs(p.y) + 0.35 * abs(p.z));
  }
  float3 q = abs(p) - float3(0.9, 0.16, 0.9);
  float d = (length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0)) / size;
  return float2(max(d, 0.42 - tunnel), trap);
}

float4 foldedHall(
  float2 uv,
  float3 near,   // 手前の光 = #ff5a1f
  float3 far,    // 奥の光 = #3d5bff
  float3 line_,  // すじの光 = #b8fff1：形のさかい目を流れる光
  float fold,    // 折り方 -1..1.5 = 0.42：少し変えるだけで、まったく違う建物になる
  float bend,    // ねじれ 0..1 = 0.22：進むほど、回廊がねじれる
  float speed,   // 進む速さ 0..3 = 0.7
  float shine    // 光の強さ 0..3 = 1.2
) {
  // 叩くと、ぐっと前に進む
  float z = time * speed + keyCount * 1.2 * (1.0 - exp(-keyTime * 3.5)) + keyCount * 0.8, kick = exp(-keyTime * 3.0);
  float3 from = float3(0.10 * sin(time * 0.4), 0.10 * cos(time * 0.33), z);
  float3 dir = normalize(float3(uv, 1.35 - 0.55 * kick));
  dir.xy = turn(dir.xy, 0.15 * sin(time * 0.21));
  float t = 0.02, steps = 0.0;
  float3 glow = float3(0.0, 0.0, 0.0);
  float2 hit = float2(1.0, 0.0);
  for (int i = 0; i < 84; i++) {
    float3 p = from + dir * t;
    hit = hall(p, fold, bend);
    // すじのそばを通るたびに、光を足す
    float wave = pow(0.5 + 0.5 * cos(p.z * 2.2 - time * 3.0), 10.0) + 2.0 * exp(-abs(t - keyTime * 9.0) * 1.6) * step(0.5, keyCount) * exp(-keyTime * 0.7);
    glow += lerp(line_, lerp(near, far, saturate(t / 5.0)), 0.35) * exp(-hit.x * 26.0) * exp(-hit.y * 9.0) * (0.10 + 0.9 * wave) * exp(-t * 0.28) * 0.11;
    if (hit.x < 0.0008 * (1.0 + t) || t > 12.0) break;
    t += hit.x * 0.82;
    steps += 1.0;
  }
  float3 c = float3(0.0, 0.0, 0.0);
  if (t < 12.0) {
    float3 p = from + dir * t;
    float e = 0.0012 * (1.0 + t);
    float3 n = normalize(float3(
      hall(p + float3(e, 0.0, 0.0), fold, bend).x - hall(p - float3(e, 0.0, 0.0), fold, bend).x,
      hall(p + float3(0.0, e, 0.0), fold, bend).x - hall(p - float3(0.0, e, 0.0), fold, bend).x,
      hall(p + float3(0.0, 0.0, e), fold, bend).x - hall(p - float3(0.0, 0.0, e), fold, bend).x));
    float dark = pow(saturate(1.0 - steps / 84.0), 1.6), front = saturate(dot(n, -dir));
    float3 paint = 0.5 + 0.5 * cos(6.28318 * (hit.y * 0.55 + p.z * 0.06 + float3(0.0, 0.18, 0.36)));
    paint = lerp(paint, float3(1.0, 1.0, 1.0), 0.35);
    c = paint * (near * front * 1.5 / (1.0 + t * t * 0.30) + far * (0.35 + 0.65 * saturate(n.y * 0.5 + 0.5)) * 0.75) * dark;
    c += line_ * pow(saturate(dot(reflect(dir, n), -dir)), 24.0) * 0.6 / (1.0 + t);
  }
  // 遠くは、奥の光にとける
  c = lerp(far * 0.55 + near * 0.12, c, exp(-t * t * 0.022));
  c += glow * shine;
  c = 1.0 - exp(-c * 1.5);
  // 真ん中から、穴が開くように出る
  float a = smoothstep(0.0, 0.05, keyTime * keyTime * 9.0 + keyTime * 1.2 - length(uv));
  return float4(c * a, a);
}
