// 苔むした石畳：ぬれた石のすき間に、苔が生えている
float high(float2 p) {
  float3 c = cells(p);
  float stone = smoothstep(0.02, 0.22, c.x) * (0.8 + 0.4 * c.z);
  return stone + 0.25 * cloud(p * 3.0) + 0.05 * noise(p * 40.0);
}

float4 mossyStone(
  float2 uv,
  float3 stoneDark,  // 石の暗い色 = #2b3040
  float3 stoneLight, // 石の明るい色 = #a39a8c
  float3 moss,       // 苔の色 = #5d8a1e
  float fine,        // 石の細かさ 1.0..6.0 = 2.4：大きいほど、石が小さくなる
  float deep,        // でこぼこ 0.0..0.4 = 0.12：大きいほど、石がもり上がる
  float grow,        // 苔の量 0.0..1.0 = 0.5：大きいほど、石の上まで苔が広がる
  float wet,         // ぬれ具合 0.0..1.0 = 0.6：大きいほど、つやつや光る
  float shade,       // 雲のかげ 0.0..1.0 = 0.6：大きいほど、暗い所が濃くなる
  float flow,        // かげの速さ 0.0..0.5 = 0.08：大きいほど、かげが速く動く
  float push,        // 叩いた波 0.0..1.0 = 0.35：大きいほど、石が大きくうねる
  float speed        // 波の速さ 0.5..5.0 = 1.8：大きいほど、波が速く広がる
) {
  // 大きな形：叩いた所から、石がうねって戻る波
  float wave = length(uv) - keyTime * speed;
  float2 p = uv * fine + uv * push * exp(-wave * wave * 12.0) * exp(-keyTime * 1.5);
  float3 c = cells(p);
  float3 n = tilt(high(p), high(p + float2(0.01, 0.0)), high(p + float2(0.0, 0.01)), deep);
  // 色：石ごとに変え、むらを重ねる
  float3 base = blend3(stoneDark, lerp(stoneDark, stoneLight, 0.6), stoneLight, 0.6 * c.z + 0.6 * cloud(p * 2.0) - 0.1);
  // 苔：すき間に近いほど多い
  float green = smoothstep(0.0, 0.12, grow * 0.5 * cloud(p * 2.5 + 9.0) + 0.02 - c.x * 0.6);
  base = lerp(base, moss * (0.4 + 0.9 * noise(p * 30.0)), green);
  // 光：ぬれた所だけ、つやを強く。雲のかげが、ゆっくり動く
  float3 col = light(n, base, wet * 0.6 * (1.0 - green)) * (1.0 + shade * (cloud(uv * 0.8 + time * flow) - 0.5));
  float a = spread(uv);
  return float4(film(col) * a, a);
}
