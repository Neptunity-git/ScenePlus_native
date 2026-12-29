// 霜のついた窓。触った所だけ融けて、うしろの画面が見える。時間がたつと、氷の羽根がまた伸びてくる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
float noise(float2 p) {
  // frac(p) と書くと、ますの境目で、計算の細かい誤差が細い線になって見える
  float2 c = floor(p), f = p - c;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
float cloud(float2 p) {
  float v = 0.0, high = 0.5;
  for (int i = 0; i < 6; i++) {
    v += high * noise(p);
    p = float2(1.6 * p.x + 1.2 * p.y, 1.6 * p.y - 1.2 * p.x) + 7.3;
    high *= 0.5;
  }
  return v * 1.016;
}
float2 turn(float2 p, float a) {
  float c = cos(a), s = sin(a);
  return float2(c * p.x - s * p.y, s * p.x + c * p.y);
}
// 氷の羽根1枚。根元が (0,0) で、+x へ長さ 1 のびる。.x は氷の盛り上がり、.y は伸びる順番（0 が根元、1 が先）、.z は羽根の中か
float3 feather(float2 p, float seed) {
  float bend = (dice(float2(seed, 3.1)) - 0.5) * 1.5;
  p = turn(p, bend * length(p));
  float y = abs(p.y), up = p.y > 0.0 ? 0.0 : 0.5;
  if (p.x < -0.02 || p.x > 1.02 || y > 0.52) return float3(0.0, 0.0, 0.0);
  // 枝は、軸から斜め前へ出る
  float gap = 0.052, x0 = p.x - y * 0.62, k = floor(x0 / gap + 0.5 + up) - up, at = k * gap;
  float reach = 0.60 * pow(saturate(1.0 - at), 0.7) * smoothstep(-0.02, 0.16, at) * (0.62 + 0.5 * dice(float2(k * 2.0 + 0.5, seed)));
  float along = y * 1.177, off = (x0 - at) * 0.85, left = saturate(1.0 - along / max(reach, 0.001));
  float stem = saturate(1.0 - y / (0.011 * (1.15 - p.x))) * step(0.0, p.x);
  float branch = saturate(1.0 - abs(off) / (0.0085 * (0.35 + 0.65 * left))) * step(0.001, left);
  // 枝から出る、もっと細い枝
  float g2 = 0.0165, o = abs(off), x1 = along - o * 0.7, k2 = floor(x1 / g2 + 0.5), far = 0.024 * (0.4 + 0.6 * left);
  float twig = saturate(1.0 - abs(x1 - k2 * g2) * 0.82 / 0.0046) * saturate((far - o) / 0.006) * step(0.02, left);
  float high = max(stem, max(branch * (0.55 + 0.4 * left), twig * 0.55));
  return float3(high, saturate(at * 0.55 + along * 0.8 + o * 3.0), smoothstep(0.0, 0.12, left) * smoothstep(-0.02, 0.03, p.x));
}
// 羽根を敷きつめる。先に伸びてきた結晶が、その場所を取る（本物の霜と同じ）。.x は盛り上がり、.y は凍る順番、.z は結晶ごとのでたらめな数、.w はとなりの結晶とのさかい目
float4 feathers(float2 p, float seed) {
  float2 c = floor(p);
  float4 best = float4(0.0, 1.0, 0.5, 0.0);
  float first = 9.0, next = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    float2 g = c + float2(float(i), float(j)), r = float2(dice(g + seed), dice(g + seed + 31.0));
    float way = 6.28318 * noise(g * 0.23 + seed) * 1.7 + (r.x - 0.5) * 0.9, size = 1.75 + 0.55 * r.y;
    float3 f = feather(turn(p - g - r, -way) / size, r.x * 90.0 + seed);
    float when = f.y + 0.30 * r.y;
    if (f.z < 0.02) continue;
    if (when < first) { next = first; first = when; best = float4(f.x, when, r.x, 0.0); }
    else next = min(next, when);
  }
  best.w = smoothstep(0.05, 0.0, next - first);
  best.y = saturate(best.y * 0.95);
  return best;
}
// 水の玉。.xy は面の向き、.z は玉の中か、.w は光る点
float4 beads(float2 p, float grid, float few, float amount) {
  float2 q = p * grid, c = floor(q), r = float2(dice(c), dice(c + 17.0));
  float big = (0.12 + 0.30 * r.x * r.x) * amount;
  float2 d = q - c - 0.5 - (r - 0.5) * 0.36;
  d.y *= 0.92;
  float l = length(d) / max(big, 0.001), in1 = smoothstep(1.0, 0.82, l) * step(dice(c + 41.0), few) * step(0.05, big);
  float2 n = d / max(big, 0.001);
  return float4(n, in1, in1 * smoothstep(0.30, 0.12, length(n - float2(-0.34, 0.42))));
}

float4 frostWindow(
  float2 uv,
  sampler2D trace, // 触った跡：「触った跡」の箱をつなぐと、触った所の氷が融ける
  float3 ice,      // 氷の色 = #f2f8ff
  float3 cold,     // 氷のかげ = #6d93b8：うすい所と、へこんだ所の色
  float fine,      // 羽根の細かさ 0.6..3.0 = 1.25：大きいほど、羽根が小さくなる
  float thick,     // 氷の厚さ 0.3..1.0 = 0.8：大きいほど、うしろの画面が見えなくなる
  float dew,       // 水の玉 0.0..1.0 = 0.7：融けた所に残る、水の玉の量
  float twinkle    // きらめき 0.0..1.0 = 0.6
) {
  float4 mark = tex2D(trace, uv);
  float2 edge = screenEdge - abs(uv);
  float side = exp(-min(edge.x, edge.y) * 3.2), px = length(fwidth(uv)) * 0.7;
  // 叩くと、ふちから真ん中へ凍っていく
  float come = saturate(keyTime * 0.75 - (1.0 - side) * 0.85 + 0.35 * noise(uv * 4.0));
  float rough = noise(uv * 9.0) - 0.5, freeze = saturate(1.0 - mark.a + 0.10 * rough * smoothstep(0.0, 0.2, mark.a)) * come;
  float4 a = feathers(uv * fine * 1.5 + 3.0, 5.0), b = feathers(uv * fine * 4.6 + 20.0, 11.0);
  // 初めに羽根の軸、次に枝、最後にすき間が、白くくもる
  float growA = smoothstep(0.0, 0.08, freeze - 0.14 - 0.52 * a.y), growB = smoothstep(0.0, 0.08, freeze - 0.34 - 0.42 * b.y);
  float haze = cloud(uv * fine * 2.6 + 9.0), grain = noise(uv * 230.0) * 0.5 + noise(uv * 110.0) * 0.5, crumb = 0.55 * noise(uv * 70.0) + 0.45 * noise(uv * 28.0);
  float fog = smoothstep(0.0, 0.10, freeze - 0.40 - 0.42 * crumb), full = smoothstep(0.45, 1.0, freeze);
  float high = max(a.x * growA, 0.55 * b.x * growB) + 0.22 * fog * (0.6 * haze + 0.4 * grain) - 0.25 * a.w * growA;
  float2 slope = float2(ddx(high), ddy(high)) / px * 0.010;
  float lit = 0.5 + 0.5 * dot(normalize(float3(-slope, 0.40)), normalize(float3(-0.55, 0.7, 0.45)));
  float solid = saturate(fog * (0.52 + 0.26 * haze + 0.10 * grain + 0.25 * side) * (0.70 + 0.30 * full) + 0.70 * a.x * growA + 0.34 * b.x * growB);
  float cover = saturate(solid * (0.42 + 0.72 * thick));
  // 結晶ごとに、光の受け方が少しちがう
  float face = 0.86 + 0.28 * a.z;
  float3 c = lerp(cold, ice, saturate((0.16 + 0.50 * lit + 0.62 * a.x * growA + 0.26 * b.x * growB + 0.22 * (haze - 0.5)) * face - 0.12 * a.w));
  // きらめき：小さな結晶が、時々光る
  float2 spot = floor(uv * 130.0);
  float glint = step(0.985, dice(spot)) * pow(0.5 + 0.5 * sin(time * 1.7 + 40.0 * dice(spot + 5.0)), 12.0) * smoothstep(0.5, 0.1, length(frac(uv * 130.0) - 0.5));
  c += ice * glint * twinkle * 1.4 * solid;
  // 融けた所：ふちに水がたまり、玉が残る
  float bare = 1.0 - fog, lip = fog * smoothstep(0.24, 0.0, freeze - 0.40 - 0.42 * crumb) * smoothstep(0.02, 0.10, mark.a);
  c = lerp(c, ice * 1.06, 0.55 * lip);
  float room = smoothstep(0.03, 0.45, mark.r) * bare * come;
  float4 d1 = beads(uv + 0.006 * rough, 11.0, 0.40 * dew, room), d2 = beads(uv + 7.3, 27.0, 0.50 * dew, room), d3 = beads(uv + 3.1, 62.0, 0.45 * dew, room);
  float4 d = d1.z > 0.01 ? d1 : d2.z > 0.01 ? d2 : d3;
  float l = length(d.xy), bow = saturate(0.5 - 0.62 * d.y) * smoothstep(0.30, 0.90, l), dark = saturate(0.5 + 0.6 * d.y) * smoothstep(0.40, 1.0, l);
  float3 water = lerp(cold * 0.30, ice, saturate(bow * 1.4 + d.w * 2.0));
  float see = d.z * saturate(0.06 + 0.60 * bow + 0.55 * dark + d.w), wet = 0.07 * room * (0.4 + noise(float2(uv.x * 34.0, uv.y * 3.0)));
  float3 back = ice * wet * (1.0 - see) + water * see;
  float backA = wet * (1.0 - see) + see;
  return float4(saturate(c) * cover + back * (1.0 - cover), cover + backA * (1.0 - cover));
}
