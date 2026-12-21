// クラドニ図形：音でふるえる板の上で、砂が、ゆれない線に集まる
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// 板のゆれ。音の高さ（a と b）で、形が決まる
float plate(float2 p, float2 tone) {
  float2 q = p * 3.14159;
  return cos(tone.x * q.x) * cos(tone.y * q.y) - cos(tone.y * q.x) * cos(tone.x * q.y);
}
float2 toneOf(float k) {
  float a = 1.0 + floor(dice(float2(k, 3.1)) * 4.0);
  return float2(a, a + 1.0 + floor(dice(float2(k, 8.4)) * 4.0));
}

float4 singingSand(
  float2 uv,
  float3 sand,   // 砂の色 = #ffdf9e
  float3 base,   // 板の色 = #0c1424
  float3 swing,  // ゆれの光 = #2c6bff：大きくゆれている所が、ほんのり光る
  float zoom,    // 模様の細かさ 0.3..2 = 0.62：大きいほど、たくさんの模様が見える
  float change,  // 音が変わる間かく 1..10 = 3.5：何秒ごとに、次の音に変わるか
  float many,    // 砂の量 0.1..1 = 0.62：多いほど、線が太くなる
  float cover    // 板の濃さ 0..1 = 0.92：0 にすると、砂だけが浮かぶ
) {
  float beat = floor(time / change), since = time - beat * change, id = keyCount * 7.0 + beat;
  // 音が変わると、砂は一度とび散って、次の線に集まる
  float move = smoothstep(0.0, 0.9, since), first = min(since, keyTime);
  float2 p = uv * zoom;
  float loose = exp(-first * 2.6);
  float3 c = float3(0.0, 0.0, 0.0);
  float a = 0.0, amp = lerp(plate(p, toneOf(id - 1.0)), plate(p, toneOf(id)), move);
  float glow = amp * amp * (0.10 + 0.05 * sin(time * 40.0) * loose);
  c = base * cover * (0.75 + 0.25 * dice(floor(uv * float2(3.0, 420.0)))) + swing * glow;
  a = cover;
  // 大きさの違う砂つぶを、2回まく。まく向きをななめにして、並びが見えないようにする
  for (int i = 0; i < 2; i++) {
    float grid = i == 0 ? 82.0 : 128.0;
    float cs = i == 0 ? 0.878 : 0.362, sn = i == 0 ? 0.479 : 0.932;
    float2 g = float2(cs * uv.x + sn * uv.y, cs * uv.y - sn * uv.x) * grid + float(i) * 13.7, cell = floor(g);
    float2 hop = float2(dice(cell + 1.7), dice(cell + 5.9));
    float jump = loose * 0.35 + 0.05;
    float2 at = 0.5 + (hop - 0.5) * 0.62 + jump * 0.35 * float2(sin(time * 61.0 + hop.x * 40.0), cos(time * 53.0 + hop.y * 40.0));
    float2 q = (cell + 0.5 - float(i) * 13.7) / grid * zoom;
    q = float2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
    float2 now = toneOf(id), old = toneOf(id - 1.0);
    float e = 0.01, s = lerp(plate(q, old), plate(q, now), move);
    float2 slope = float2(lerp(plate(q + float2(e, 0.0), old), plate(q + float2(e, 0.0), now), move) - s, lerp(plate(q + float2(0.0, e), old), plate(q + float2(0.0, e), now), move) - s) / e;
    // ゆれない線（s が 0 の所）までの、だいたいの近さ
    float away = abs(s) / (length(slope) + 0.9) / zoom, wide = lerp(0.012, 0.045, many) * (1.0 + 9.0 * loose);
    float crowd = exp(-away * away / (wide * wide)) * lerp(0.95, 0.30, loose) + 0.012;
    float on = step(dice(cell + 21.3), crowd);
    float2 v = (g - cell - at) / (0.24 + 0.16 * hop.x);
    float r = dot(v, v), dot_ = smoothstep(1.0, 0.45, r) * on;
    float light = 0.45 + 0.75 * saturate(dot(normalize(float3(v, sqrt(max(1.0 - r, 0.02)))), float3(-0.45, 0.65, 0.61)));
    float shadow = on * smoothstep(1.6, 0.2, length(v + float2(-0.45, 0.6)));
    c *= 1.0 - 0.55 * shadow * (1.0 - dot_);
    c = lerp(c, sand * light * (0.75 + 0.4 * hop.y), dot_);
    a = max(a, dot_);
  }
  float open = smoothstep(0.0, 0.3, keyTime * 6.0 - length(uv));
  return float4(c, a) * open;
}
