// 燃えるふち：画面のふちが紙のように焦げて、炎が立ちのぼる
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
float cloud(float2 p) {
  float v = 0.0, high = 0.5;
  for (int i = 0; i < 5; i++) {
    v += high * noise(p);
    p = float2(1.6 * p.x + 1.2 * p.y, 1.6 * p.y - 1.2 * p.x) + 7.3;
    high *= 0.5;
  }
  return v * 1.03;
}
// 焼け残っている紙の深さ。0 が焼け目、マイナスは燃えた所、プラスは残っている所
float paper(float2 p, float eaten, float ragged) {
  float2 far = screenEdge - abs(p);
  // 四すみを丸くして、すみから先に燃やす
  float k = 0.55, h = saturate(0.5 + 0.5 * (far.y - far.x) / k), rim = lerp(far.y, far.x, h) - k * h * (1.0 - h);
  float rough = (cloud(p * 2.3 + keyCount * 9.0) - 0.5) * 0.55 + (cloud(p * 8.0 + 3.0) - 0.5) * 0.16;
  return rim - eaten + rough * ragged;
}

float4 burning(
  float2 uv,
  float3 flame,  // 炎の色 = #ff5a12
  float3 hot,    // 炎の芯の色 = #ffd76a
  float3 char_,  // 焦げの色 = #140b08
  float eat,     // 燃える広さ 0.05..0.7 = 0.26：大きいほど、真ん中まで燃える
  float tall,    // 炎の高さ 0.1..1.5 = 0.7
  float ragged,  // 焼け目のぎざぎざ 0..2 = 1
  float speed    // 炎の速さ 0.2..3 = 1
) {
  float t = time * speed, grow = 1.0 - exp(-keyTime * 2.6), eaten = eat * grow - 0.12 * exp(-keyTime * 9.0) + 0.03 * keyTime * grow;
  float left = paper(uv, eaten, ragged);
  // 焼けた所の、焦げと灰
  float burnt = smoothstep(0.004, -0.004, left);
  float ash = cloud(uv * 11.0), vein = pow(1.0 - abs(cloud(uv * 6.0 + float2(0.0, t * 0.10)) * 2.0 - 1.0), 9.0);
  float3 c = char_ * (0.55 + 1.3 * ash);
  // 灰の中で、息をするように赤く光る筋
  float breath = 0.55 + 0.45 * sin(t * 2.1 + ash * 9.0);
  c += flame * vein * breath * 1.15 * exp(left * 5.0);
  // 焼け目の、いちばん熱い線
  float line_ = exp(-abs(left) * 60.0), near = exp(-max(-left, 0.0) * 16.0);
  c += (flame * 1.5 + hot * 0.5) * near * burnt * (0.35 + 0.9 * ash);
  // まだ燃えていない紙も、焼け目の近くは茶色くこげる
  float brown = smoothstep(0.17, 0.0, left) * (1.0 - burnt);
  // 炎。下へたどって、焼け目が、どれだけ下にあるかを見る（rise は 0 で根もと、1 で先）
  float2 bend = float2((noise(float2(uv.x * 2.6 + 5.0, uv.y * 2.2 - t * 1.9)) - 0.5) * 0.34, 0.0);
  float mass = 0.0, most = 0.0;
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + 0.5) / 12.0;
    float root = paper(uv - float2(0.0, k * tall * 0.6) + bend * k, eaten, ragged * 0.8), on = smoothstep(0.16, 0.0, abs(root + 0.03));
    mass += on * (1.0 - k) * (1.0 - k);
    most = max(most, on * (1.0 - k));
  }
  float fuel = saturate(mass * 0.30 + most * 0.55);
  // 細長くちぎれる炎の形。流す場所を、別のむらで先にゆがめておく
  float2 lick = float2(uv.x * 4.6, uv.y * 1.7 - t * 2.0);
  lick += (float2(noise(lick * 1.1 + 3.0), noise(lick * 1.1 + 9.0)) - 0.5) * float2(1.5, 1.1);
  float body = smoothstep(0.24, 0.76, cloud(lick)), tongue = 1.0 - abs(noise(lick * float2(1.7, 1.1) + float2(4.0, -t * 0.8)) * 2.0 - 1.0);
  float heat = saturate(fuel * 1.05 + body * 0.75 + tongue * 0.35 - 1.02) * smoothstep(0.02, 0.35, fuel) * grow;
  float3 f = flame * float3(0.75, 0.45, 0.4) * smoothstep(0.0, 0.22, heat) + flame * smoothstep(0.12, 0.65, heat) * 0.9 + hot * pow(smoothstep(0.30, 1.0, heat), 1.8) * 1.25;
  // 舞い上がる火の粉
  float spark = 0.0;
  for (int j = 0; j < 3; j++) {
    float k = float(j);
    float2 g = float2(uv.x + 0.09 * sin(uv.y * 3.0 + t * 1.3 + k * 2.0), uv.y - t * (0.34 + 0.16 * k)) * (4.5 + 3.0 * k) + k * 17.3, cell = floor(g);
    float s = dice(cell);
    float2 q = g - cell - 0.5 - 0.28 * float2(sin(t * 1.7 + s * 40.0), cos(t * 1.3 + s * 70.0));
    float d = dot(q, q);
    spark += step(0.52, s) * (smoothstep(0.0035, 0.0008, d) + 0.0045 / (0.012 + d) * smoothstep(0.045, 0.0, d)) * (0.55 + 0.45 * sin(t * 6.0 + s * 90.0));
  }
  float place = smoothstep(0.75, 0.0, left) * grow;
  f += (flame + hot * 0.6) * spark * place * 1.2 + (flame * 1.2 + hot) * line_ * grow * 0.9;
  f += flame * 0.16 * exp(-max(left, 0.0) * 5.0) * grow;
  f = 1.0 - exp(-f * 1.35);
  float under = max(burnt, 0.72 * brown);
  float3 low = lerp(float3(0.16, 0.07, 0.02), saturate(c), burnt) * under;
  // 炎は、下の焦げを隠しながら、光を足す
  float a = max(f.r, max(f.g, f.b));
  return float4(f + low * (1.0 - a), a + under * (1.0 - a));
}
