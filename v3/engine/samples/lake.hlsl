// 絵が水の底に沈み、波でゆがむ。「画面を撮る」をつなぐとデスクトップが、「画像」や「カメラ」をつなぐとその絵が、水になる
float4 lakeScreen(
  float2 uv,
  sampler2D trace,       // 水面：「水面」の箱をつなぐと、なぞった所に波が立つ
  sampler2D picture,     // 絵：水の底に沈める絵
  float3 water,  // 水の色 = #2aa7c9
  float3 shine,  // 光の色 = #f4fdff
  float bend,    // ゆがみ 0..2 = 1：大きいほど、画面が大きくゆがむ
  float deep,    // 水の濃さ 0..1 = 0.18：大きいほど、波の立った所が水の色になる
  float prism,   // 虹 0..1 = 0.35：波のふちに出る、色のずれ
  float glint,   // 光 0..2 = 1：波の光る強さ
  float whole    // 波の無い所も出す 0..1 = 0：「画面を撮る」なら 0（本物の画面が、そのまま見える）。ほかの絵なら 1 にする
) {
  float d = 2.0 / 180.0;
  float4 mid = tex2D(trace, uv);
  float l = tex2D(trace, uv - float2(d, 0.0)).r, r = tex2D(trace, uv + float2(d, 0.0)).r;
  float b = tex2D(trace, uv - float2(0.0, d)).r, t = tex2D(trace, uv + float2(0.0, d)).r;
  float2 slope = float2(r - l, t - b) / (2.0 * d);
  float curve = (l + r + b + t - 4.0 * mid.r) / (d * d); // へこんだ所に光が集まり、盛り上がった所は暗くなる

  // 水の底は、面の傾きのぶんだけ、ずれて見える
  float2 move = -slope * 0.036 * bend;
  float3 c;
  c.r = tex2D(picture, uv + move * (1.0 - 0.22 * prism)).r;
  float4 g = tex2D(picture, uv + move);
  c.g = g.g;
  c.b = tex2D(picture, uv + move * (1.0 + 0.22 * prism)).b;

  float steep = length(slope), wave = saturate(mid.a * 1.4);
  c = lerp(c, c * lerp(float3(1.0, 1.0, 1.0), water * 1.5, 0.85) + water * 0.10, deep * wave * saturate(0.4 + steep * 0.6));
  c *= 1.0 + clamp(curve * 0.0060, -0.30, 0.60) * glint;
  // 左上からの光と、空の映りこみ
  float3 n = normalize(float3(-slope * 0.42, 1.0));
  float spot = pow(saturate(dot(n, normalize(float3(-0.42, 0.62, 0.72)))), 90.0), sky = pow(1.0 - n.z, 1.6);
  c += shine * (spot * 1.1 + sky * 0.42) * glint * wave;
  c = lerp(c, shine, saturate(mid.b * 0.5) * wave * smoothstep(0.8, 2.4, steep));
  float show = lerp(smoothstep(0.02, 0.22, mid.a), 1.0, whole), a = show * g.a;
  return float4(min(saturate(c) * show, float3(a, a, a)), a);
}
