// アナログ映像シンセ：ブラウン管の中で、映像が映像を映し続ける
float3 hue(float x) {
  return saturate(abs(frac(x + float3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0);
}
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// 映像の信号。テレビに映したテレビのように、四角が奥へ続く
float3 signal(float2 p, float twist, float speed, float colors) {
  float t = time * speed;
  p += 0.10 * float2(sin(t * 0.9), cos(t * 0.7));
  // 真ん中に近いほど、奥。奥ほどねじれる
  float r = max(length(p), 0.0001), deep = log(r);
  float a = atan2(p.y, p.x) + twist * deep + t * 0.35;
  float2 q = float2(cos(a), sin(a));
  float box = deep + log(max(abs(q.x), abs(q.y)));
  float z = box * 2.6 - t * 1.6, step_ = floor(z), f = frac(z);
  float3 c = hue(floor((step_ * 0.13 + t * 0.05) * colors) / colors + step_ * 0.07);
  // 枠と、その中の走査のしま
  float frame = smoothstep(0.0, 0.05, f) * smoothstep(0.62, 0.55, f);
  float wire = smoothstep(0.70, 0.73, f) * smoothstep(0.80, 0.77, f);
  float stripe = 0.55 + 0.45 * sign(sin(a * 8.0 + step_ * 1.57 + t * 2.0));
  float3 v = c * frame * (0.35 + 0.65 * stripe) + wire * float3(1.0, 1.0, 1.0);
  return v * smoothstep(0.02, 0.22, r) + 0.7 * exp(-r * r * 90.0);
}

float4 videoTube(
  float2 uv,
  float twist,   // ねじれ -2..2 = 0.56：奥へ行くほど回る
  float colors,  // 色の数 2..16 = 7：少ないほど、くっきり分かれる
  float speed,   // 速さ 0..3 = 0.7
  float lines_,  // 走査線の数 60..400 = 190：少ないほど、古いテレビになる
  float bleed,   // 色のにじみ 0..1 = 0.5
  float round_,  // 画面の丸み 0..1 = 0.45
  float broken   // 乱れ 0..1 = 0.35：信号がくずれて、横にずれる
) {
  // ブラウン管のふくらみ
  float2 edge = screenEdge, s = uv / edge;
  float2 p = uv * (1.0 + 0.16 * round_ * dot(s.yx, s.yx) * float2(1.0, 1.0));
  // 電源が入る：横線が、たてに開く
  float on = smoothstep(0.0, 0.10, keyTime), open = smoothstep(0.06, 0.24, keyTime);
  p = float2(p.x / max(on, 0.02), p.y / lerp(0.008, 1.0, open));
  float2 out_ = abs(p) - edge * (1.0 - 0.02 * round_) + 0.12 * round_;
  float inside = smoothstep(0.01, -0.01, length(max(out_, 0.0)) + min(max(out_.x, out_.y), 0.0) - 0.12 * round_);
  // 走査線1本ずつ、信号を読む
  float y = p.y * lines_ * 0.5, row = floor(y) + 0.5, across = y - row;
  float hit = exp(-keyTime * 3.5), jitter = dice(float2(row, floor(time * 30.0))) - 0.5;
  float tear = smoothstep(0.75, 1.0, sin(row / lines_ * 9.0 + time * 2.3) * sin(row / lines_ * 3.7 - time * 3.1));
  float slip = broken * (0.012 * jitter + 0.25 * tear * tear * sin(time * 17.0 + row * 0.05)) + hit * (0.35 * jitter + 0.3 * sin(row / lines_ * 14.0 + keyTime * 30.0));
  float2 at = float2(p.x + slip, row / lines_ * 2.0);
  // 色は、明るさより遅れて届く
  float late = 0.022 * bleed + 0.05 * hit;
  float3 c = float3(signal(at + float2(late, 0.0), twist, speed, colors).r, signal(at, twist, speed, colors).g, signal(at - float2(late, 0.0), twist, speed, colors).b);
  c += 0.13 * broken * (dice(float2(floor(at.x * 160.0), row + floor(time * 50.0))) - 0.35);
  // 光る点：赤・緑・青のすじと、走査線の明るいしん
  float beam = exp(-across * across * 7.0), x = frac(p.x * lines_ * 0.62) * 3.0;
  float3 mask = 0.55 + 1.05 * float3(step(x, 1.0), step(1.0, x) * step(x, 2.0), step(2.0, x));
  float3 v = max(c, 0.0) * beam * mask * 1.35 + 0.16 * c;
  v += float3(0.8, 0.95, 1.0) * (1.0 - open) * on * 2.5;
  v *= 1.0 - 0.30 * dot(s, s);
  v += 0.05 * smoothstep(0.75, 0.1, length(s - float2(-0.45, 0.62)));
  v = 1.0 - exp(-max(v, 0.0) * 1.5);
  return float4(v * inside, inside);
}
