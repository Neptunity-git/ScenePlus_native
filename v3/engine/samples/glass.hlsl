// ひび割れ：画面のガラスに、ひびが走る。かけらごとに傾いて、光がすべる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
float noise(float2 p) {
  float2 c = floor(p), f = frac(p);
  f = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
// かけらの角の1つ。真ん中から、輪 ring 番目・向き way 番目
float2 corner(float ring, float way, float ways, float seed) {
  float w = way - ways * floor(way / ways);
  float a = (w + 0.75 * (dice(float2(w, seed)) - 0.5) + 0.35 * (dice(float2(w + ring * 13.0, seed + 5.0)) - 0.5)) / ways * 6.28318;
  float r = ring <= 0.0 ? 0.0 : 0.055 * pow(1.75, ring) * (1.0 + 0.55 * (dice(float2(w + ring * 7.0, seed + 9.0)) - 0.5));
  return float2(cos(a), sin(a)) * r;
}
// 線 a-b の、どちらがわか（距離つき）
float beside(float2 p, float2 a, float2 b) {
  float2 v = b - a;
  return ((p.x - a.x) * v.y - (p.y - a.y) * v.x) / max(length(v), 0.0001);
}

float4 crackedGlass(
  float2 uv,
  float3 shine,  // 光の色 = #dff4ff
  float3 deep,   // かげの色 = #06121f
  float ways,    // ひびの数 7..19 = 13：真ん中から走る、ひびの本数
  float thick,   // ひびの太さ 0.3..3 = 1
  float tilt,    // かけらの傾き 0..1 = 0.55：大きいほど、かけらごとの明るさが変わる
  float prism,   // 虹 0..1 = 0.6：ひびの切り口に出る色
  float speed    // 光のすべる速さ 0..2 = 0.5
) {
  ways = floor(ways + 0.5);
  float seed = keyCount * 3.7 + 1.0, t = time * speed;
  // 当たった所。叩くたびに、少しずれる
  float2 at = keyCount < 1.5 ? float2(0.0, 0.0) : (float2(dice(float2(seed, 1.0)), dice(float2(seed, 2.0))) - 0.5) * float2(1.9, 1.0);
  float2 p = uv - at;
  // ひびは、まっすぐでなく、少しよれる
  p += 0.020 * (float2(noise(uv * 7.0 + seed), noise(uv * 7.0 + seed + 31.0)) - 0.5) * smoothstep(0.0, 0.5, length(p));
  float r = length(p), a = atan2(p.y, p.x) / 6.28318 * ways, reach = 0.05 + keyTime * 15.0;
  // どのかけらの中かを、まわりのかけらから探す
  float inside = -9.0, edge = 9.0, id = 0.0;
  float2 cut = float2(1.0, 0.0);
  float ring0 = floor(log(max(r, 0.03) / 0.055) / log(1.75));
  for (int j = -1; j <= 1; j++) for (int i = -2; i <= 1; i++) {
    float ring = max(ring0 + float(j), 0.0), way = floor(a) + float(i);
    float2 q0 = corner(ring, way, ways, seed), q1 = corner(ring + 1.0, way, ways, seed), q2 = corner(ring + 1.0, way + 1.0, ways, seed), q3 = corner(ring, way + 1.0, ways, seed);
    // 四角いかけらは、対角線でもう1回割れることがある
    float name = dice(float2(ring * 17.0 + way - ways * floor(way / ways), seed + 21.0)), across = beside(p, q0, q2);
    float d1 = -beside(p, q0, q1), d2 = -beside(p, q1, q2), d3 = -beside(p, q2, q3), d4 = ring <= 0.0 ? 9.0 : -beside(p, q3, q0);
    float d = min(min(d1, d2), min(d3, d4));
    if (d > inside) {
      inside = d;
      id = name;
      edge = d;
      cut = d == d1 ? q1 - q0 : d == d2 ? q2 - q1 : d == d3 ? q3 - q2 : q0 - q3;
      if (name < 0.55) {
        if (abs(across) < edge) { edge = abs(across); cut = q2 - q0; }
        id = frac(name + (across > 0.0 ? 0.37 : 0.0));
      }
    }
  }
  edge = max(edge, 0.0);
  float come = smoothstep(0.0, 0.10, reach - r), px = length(fwidth(uv)) * 0.7;
  // 真ん中に近いひびほど太く、遠いひびは、ところどころ細くなる
  float w = thick * (0.0013 + 0.0032 * exp(-r * 2.2)) * (0.45 + 0.9 * noise(p * 5.0 + 9.0)) + px * 0.5;
  float crack = smoothstep(w + px, w - px * 0.5, edge), face = smoothstep(w * 5.0 + 0.004, w, edge) * (1.0 - crack);
  float2 n = normalize(float2(-cut.y, cut.x) + 0.0001);
  // かけら1枚ずつの傾き。光の帯が、かけらごとに、ちがう時にすべる
  float lean = (id - 0.5) * 2.0, lean2 = frac(id * 7.13) * 2.0 - 1.0;
  float band = dot(uv, normalize(float2(0.8, 0.55))) * 0.55 + lean * 0.75 * tilt - t * 0.55 + 0.2;
  float sweep = pow(0.5 + 0.5 * cos(band * 6.28318), 6.0), soft = pow(0.5 + 0.5 * cos((band + 0.31) * 6.28318), 3.0);
  // 1枚の中でも、少しだけ明るさが移る
  float grade = 0.75 + 0.5 * saturate(0.5 + dot(p, float2(cos(id * 40.0), sin(id * 40.0))) * 1.5);
  float light = grade * tilt * (0.62 * sweep + 0.20 * soft) * (0.6 + 0.4 * lean2), dark = tilt * (0.10 + 0.52 * saturate(-lean) * (0.4 + 0.6 * lean2 * lean2)) * (1.0 - 0.8 * sweep);
  // 切り口。光の来るがわが白く、反対がわが暗い
  float toward = dot(n, normalize(float2(-0.5, 0.8)));
  float glint = pow(saturate(0.5 + 0.5 * sin(dot(p, n) * 3.0 + id * 40.0 + t * 2.5)), 4.0);
  float3 rainbow = 0.5 + 0.5 * cos(6.28318 * (id * 3.0 + r * 1.7 + t * 0.2 + float3(0.0, 0.33, 0.67)));
  float3 edgeLight = lerp(shine, rainbow * 1.25, prism * 0.75);
  float3 c = shine * light;
  float shade = dark;
  c += edgeLight * face * (0.22 + 0.55 * glint) * (0.6 + 0.4 * toward);
  shade = max(shade, face * 0.38 * saturate(0.35 - toward));
  c = lerp(c, shine * (0.62 + 0.38 * glint), crack * (0.55 + 0.35 * abs(toward)));
  shade = max(shade, crack * 0.85);
  // 当たった所は、白く粉々になる
  float dust = smoothstep(0.17, 0.02, r + 0.09 * (noise(p * 38.0) - 0.5)) * (0.45 + 0.55 * noise(p * 120.0));
  c = lerp(c, shine * (0.72 + 0.28 * noise(p * 70.0)), dust * 0.9);
  shade = max(shade, dust * 0.85);
  // ひびの先が走る光
  float front = exp(-pow(abs(reach - r) * 7.0, 2.0)) * exp(-keyTime * 5.0);
  c += shine * front * crack * 1.2;
  c = saturate(c);
  float cover = max(shade, max(c.r, max(c.g, c.b)));
  return float4(c + deep * (cover - max(c.r, max(c.g, c.b))), cover) * come;
}
