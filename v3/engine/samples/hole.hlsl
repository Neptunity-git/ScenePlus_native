// ブラックホール。マウスのまわりの絵が、重力で曲がって吸い込まれる。「画面を撮る」をつなぐと、デスクトップが吸い込まれる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
float noise(float2 p) {
  float2 c = floor(p), f = p - c;
  f = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
// 横から見た円盤の、光の筋。x は中心からの遠さ（1 で内がわのふち）、a は向き
float streaks(float far, float a, float t) {
  float turn = a + t * 2.6 / max(far, 0.4); // 内がわほど、速く回る
  float2 ring = float2(cos(turn), sin(turn));
  return 0.55 * noise(float2(far * 9.0, 3.0) + ring * 2.2) + 0.45 * noise(float2(far * 26.0, 9.0) + ring * 4.0);
}

float4 blackHole(
  float2 uv,
  sampler2D picture, // 絵：吸い込まれる絵
  float3 hot,    // 熱い色 = #fff2d6：円盤の、内がわの色
  float3 warm,   // ぬるい色 = #ff8a3c：円盤の、外がわの色
  float size,    // 大きさ 0.05..0.5 = 0.17：黒い穴の大きさ
  float pull,    // 重力 0..2 = 1：大きいほど、遠くまで曲がる
  float twist,   // ねじれ 0..3 = 1：大きいほど、まわりが渦を巻く
  float disk,    // 円盤の明るさ 0..2 = 1
  float lean,    // 円盤の傾き 0.08..0.6 = 0.2：小さいほど、真横から見た形
  float whole    // 遠い所も出す 0..1 = 0：「画面を撮る」なら 0（本物の画面が、そのまま見える）。ほかの絵なら 1 にする
) {
  // 生まれるときは、ふくらみすぎてから落ち着き、終わるときは、一気にしぼむ
  float born = saturate(keyTime * 1.4), grow = 1.0 - pow(1.0 - born, 3.0) * cos(born * 5.0), gone = 1.0 - smoothstep(0.0, 0.8, endTime);
  float r = max(size * grow * gone, 0.0001);
  float2 p = uv - (mouse * 2.0 - 1.0) * screenEdge;
  float l = max(length(p), 0.0001), reach = r * (3.2 + 4.2 * pull), near = saturate(1.0 - l / reach);

  // 光の通り道が曲がる：穴に近いほど、反対がわの遠くが見える
  float soft = near * near * (3.0 - 2.0 * near), bend = r * r * 1.75 * pull / l * soft;
  float turn = twist * 2.2 * pow(near, 3.0), c = cos(turn), s = sin(turn);
  float2 from = p / l * (l - bend);
  from = float2(c * from.x - s * from.y, s * from.x + c * from.y);
  float4 back = tex2D(picture, uv - p + from);
  float3 col = back.rgb * lerp(1.0, smoothstep(0.95, 2.1, l / r), soft);
  float show = lerp(smoothstep(0.0, 0.18, near), 1.0, whole), a = show * back.a;

  // 穴のふちの、細い光の輪
  float ring = exp(-pow((l / r - 1.06) * 15.0, 2.0)) + 0.32 * exp(-max(l / r - 1.06, 0.0) * 5.0) * step(1.06, l / r);
  float hole = smoothstep(1.03, 0.99, l / r);
  col *= 1.0 - hole;
  a = max(a, hole);

  // 円盤：手前は穴の前を横切り、向こうがわは、曲がった光で穴の上と下に回りこんで見える
  float2 tip = float2(0.966 * p.x + 0.259 * p.y, 0.966 * p.y - 0.259 * p.x) / r;
  float2 flat_ = float2(tip.x, tip.y / lean);
  float far = length(flat_), way = atan2(flat_.y, flat_.x);
  float band = smoothstep(1.25, 1.6, far) * smoothstep(3.6, 1.7, far);
  float front = band * (tip.y < 0.0 ? 1.0 : smoothstep(0.98, 1.06, l / r));
  float over = l / r, halo = smoothstep(1.05, 1.16, over) * smoothstep(1.85, 1.2, over) * (0.35 + 0.65 * abs(tip.y) / max(over, 0.01));
  float side = 1.0 - 0.55 * tip.x / max(length(tip), 0.01); // 近づいてくるがわが、明るく見える
  float f1 = front * (0.35 + 1.1 * streaks(far, way, time)) * side, f2 = halo * (0.35 + 0.8 * streaks(over * 1.6, atan2(tip.y, tip.x), time)) * side;
  float3 fire = lerp(warm, hot, saturate(1.9 - far * 0.55)) * f1 * 1.5 + lerp(warm, hot, 0.55) * f2 * 0.95 + hot * ring * 0.75;
  fire *= disk * gone;
  float lit = saturate(max(fire.r, max(fire.g, fire.b)));
  col = col * show * (1.0 - 0.75 * lit) + fire;
  a = max(a, lit);
  return float4(min(saturate(col), float3(a, a, a)), a);
}
