// 水の底に落ちる光のあみ目。波がレンズになって、光を集める
// 水面の曲がり方。xx・yy・xy の3つの数で表す
float3 bend(float2 p, float t) {
  float3 b = float3(0.0, 0.0, 0.0);
  float angle = 0.4, wave = 1.7, high = 0.30;
  // 向きと細かさの違う波を、たくさん重ねる
  for (int i = 0; i < 13; i++) {
    float2 k = float2(cos(angle), sin(angle)) * wave;
    float s = -high * sin(dot(k, p) + t * sqrt(wave) * 1.5 + float(i) * 1.9);
    b += s * float3(k.x * k.x, k.y * k.y, k.x * k.y);
    p += 0.07 * float2(-k.y, k.x) / wave * sin(dot(k, p) * 0.7 + t);
    angle += 2.399;
    wave *= 1.21;
    high *= 0.70;
  }
  // 叩いた一滴の波
  float r = max(length(p), 0.05), gap = r - keyTime * 2.6;
  float2 n = p / r;
  b += 1.5 * sin(gap * 13.0) * exp(-gap * gap * 7.0) * exp(-keyTime * 0.9) * float3(n.x * n.x, n.y * n.y, n.x * n.y);
  return b;
}
// 光の集まり方。つぶれるほど、明るい線になる
float gather(float3 b, float deep) {
  float d = (1.0 + deep * b.x) * (1.0 + deep * b.y) - deep * deep * b.z * b.z;
  return 1.0 / (0.13 + abs(d));
}

float4 poolLight(
  float2 uv,
  float3 shallow, // 水の色 = #1fb8c9
  float3 deepest, // 影の色 = #053a6b
  float3 sun,     // 光の色 = #fff6d8
  float fine,     // あみ目の細かさ 0.5..5 = 1.9
  float deep,     // 水の深さ 0.1..2 = 0.85：深いほど、あみ目が複雑になる
  float prism,    // 虹のにじみ 0..1 = 0.5：光のふちが、色に分かれる
  float speed,    // 速さ 0..3 = 0.8
  float tile,     // プールのタイル 0..1 = 0.35：底のタイルの目地の濃さ
  float cover     // 水の濃さ 0..1 = 0.9：0 にすると、光のあみ目だけが落ちる
) {
  float2 p = uv * fine;
  float t = time * speed + 5.0;
  float3 b = bend(p, t);
  // 赤・緑・青で、曲がる強さが少し違う
  float w = 0.16 * prism;
  float3 light = float3(gather(b, deep * (1.0 - w)), gather(b, deep), gather(b, deep * (1.0 + w)));
  light = pow(light * 0.42, float3(1.55, 1.55, 1.55));
  // 底のタイル。水のゆれで、ゆがんで見える
  float2 q = (uv + 0.018 * float2(b.x - b.z, b.y + b.z)) * 3.2, f = abs(frac(q) - 0.5), edge = fwidth(q) + 0.012;
  float grout = max(smoothstep(0.47 - edge.x, 0.48, f.x), smoothstep(0.47 - edge.y, 0.48, f.y));
  float2 id = floor(q);
  float each = frac(sin(dot(id, float2(12.9898, 78.233))) * 43758.5453);
  float3 ground = lerp(deepest, shallow, 0.52 + 0.20 * uv.y + 0.13 * (each - 0.5) * tile * 2.0);
  ground = lerp(ground, lerp(shallow, float3(1.0, 1.0, 1.0), 0.45), grout * tile * 0.55);
  float3 c = ground * cover * (0.55 + 0.35 * light) + sun * light * lerp(0.22, 0.30, cover);
  c = 1.0 - exp(-c * 1.45);
  // 水が、真ん中からあふれて広がる
  float open = keyTime * 3.6 - length(uv) + 0.07 * sin(atan2(uv.y, uv.x) * 5.0 + 1.0) + 0.05 * sin(atan2(uv.y, uv.x) * 9.0), a = smoothstep(0.0, 0.03, open);
  float lip = exp(-max(open, 0.0) * 16.0) * a * exp(-keyTime * 0.8);
  c += lip * 0.6 * sun;
  float glow = max(c.r, max(c.g, c.b));
  return float4(c * a, max(cover, glow) * a);
}
