// 絵が割れて落ちる。叩いた所からひびが走り、かけらになって落ちていく。「画面を撮る」をつなぐと、デスクトップが割れる
float2 dice2(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * float3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return frac((q.xx + q.yz) * q.zy);
}
// いちばん近い点（かけらの中心）と、となりとの境目までの長さ
float4 piece(float2 p) {
  float2 c = floor(p), best = float2(0.0, 0.0), to = float2(0.0, 0.0);
  float near = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    float2 g = c + float2(float(i), float(j)), d = g + 0.12 + 0.76 * dice2(g) - p;
    float l = dot(d, d);
    if (l < near) { near = l; best = g; to = d; }
  }
  float edge = 9.0;
  for (int n = -1; n <= 1; n++) for (int m = -1; m <= 1; m++) {
    float2 g = c + float2(float(m), float(n)), d = g + 0.12 + 0.76 * dice2(g) - p, w = d - to;
    if (dot(w, w) > 0.0001) edge = min(edge, dot(0.5 * (d + to), normalize(w)));
  }
  return float4(best, edge, 0.0);
}

float4 smashScreen(
  float2 uv,
  sampler2D picture, // 絵：割りたい絵
  float3 dark,   // 向こうの色 = #05070d
  float3 shine,  // 切り口の色 = #d8f1ff
  float size,    // かけらの大きさ 0.15..0.6 = 0.3
  float wait,    // 落ち始めるまで 0..1.5 = 0.45：ひびが走ってから、落ち始めるまでの秒
  float fall,    // 落ちる速さ 0.3..3 = 1
  float spin,    // 回る速さ 0..3 = 1
  float behind   // 向こうの濃さ 0..1 = 1：「画面を撮る」なら 1。ほかの絵なら、0 にすると、かけらの向こうに本物の画面が見える
) {
  float2 at = (keyPlace * 2.0 - 1.0) * screenEdge, seed = float2(17.0, 43.0) * floor(keyCount);
  float2 e = screenEdge;
  float4 found = float4(0.0, 0.0, 0.0, 0.0);
  float top = -1.0;
  float2 here = floor(uv / size);
  // このかけらは、上のどこかから落ちてきたのかもしれない。縦に1列ずつ調べる
  for (int j = -1; j <= 14; j++) {
    if (float(j) * size > 2.0 * e.y + size) break;
    for (int i = -1; i <= 1; i++) {
      float2 id = here + float2(float(i), float(j)) + seed, r = dice2(id + 7.0);
      float2 middle = (id - seed + 0.12 + 0.76 * dice2(id)) * size;
      float t = max(keyTime - wait - 0.42 * length(middle - at) - 0.30 * r.x, 0.0);
      float2 drop = middle + float2((r.y - 0.5) * 0.5 * t + normalize(middle - at + 0.001).x * 0.16 * min(t, 1.0), 0.10 * min(t * 5.0, 1.0) * (1.0 - min(t, 1.0)) * r.x - 1.9 * fall * t * t);
      float2 q = uv - drop;
      if (dot(q, q) > size * size * 1.7) continue;
      // 横を向いたり、正面を向いたりしながら落ちる
      float a = (r.x - 0.5) * 3.4 * spin * t, c = cos(a), s = sin(a), flip = cos((r.y - 0.5) * 5.0 * spin * t);
      q = float2(c * q.x + s * q.y, c * q.y - s * q.x);
      q.x /= abs(flip) < 0.06 ? 0.06 : flip;
      float2 home = middle + q;
      float4 k = piece(home / size + seed);
      if (abs(k.x - id.x) + abs(k.y - id.y) > 0.5 || r.x + t <= top) continue;
      if (abs(home.x) > e.x || abs(home.y) > e.y) continue;
      float4 pic = tex2D(picture, home);
      if (pic.a < 0.01) continue; // 透けている所は、うしろのかけらを見せる
      top = r.x + t;
      float rim = smoothstep(0.045, 0.0, k.z), hair = smoothstep(0.012, 0.0, k.z);
      float glare = pow(saturate(1.0 - abs(flip - 0.55 - 0.3 * r.y) * 5.0), 2.0) * step(0.001, t);
      float cracked = saturate((keyTime * 5.0 - length(home - at)) * 5.0); // ひびは、叩いた所から広がる
      float3 col = pic.rgb * (1.0 - 0.28 * (1.0 - abs(flip))) * (1.0 + 0.10 * (r.y - 0.5) * cracked);
      col = lerp(col, shine, saturate(0.22 * rim + 0.60 * hair) * cracked) + shine * glare * 0.35;
      found = float4(min(saturate(col), float3(pic.a, pic.a, pic.a)), pic.a);
    }
  }
  if (found.a > 0.99) return found;
  // かけらの落ちたあと。上から、うすく光が入る
  float ready = tex2D(picture, uv).a * behind;
  float3 back = dark * (0.7 + 0.9 * saturate(uv.y / e.y * 0.5 + 0.5)) + shine * 0.03 * exp(-length(uv - at) * 1.6);
  return found + float4(back, 1.0) * ready * (1.0 - found.a);
}
