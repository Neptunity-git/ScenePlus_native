// ウィンドウの上と、画面の下に積もる。ウィンドウを動かすと、支えの無くなった所が崩れて落ちる。素材の「積もったもの」につなぐ
// 出す絵の4つの数には、決まった意味がある
//   .a：積もった量（落ちている量も入れて）　.r：そのうち、崩れて落ちている量
//   .g：積もった高さ（ふちから測る。1 で画面の高さの半分）　.b：マウスで払われて、舞っている量
// 1秒に60回、1コマ前の自分の絵（lastFrame）を受け取り、1点ずつ「ここに残るか、下へ落ちるか」を決める
float dice(float n) {
  return frac(sin(n * 127.1 + 3.7) * 43758.5453);
}
float bumps(float x) {
  float i = floor(x), f = x - i;
  return lerp(dice(i), dice(i + 1.0), f * f * (3.0 - 2.0 * f));
}

// その点が、支えになれるか：もう積もっていて、下のふちも、前のコマと同じ所にある。ふちが動いたら、上に積もった分も、いっぺんに落ちる
float holds(float4 m, float top) {
  return step(0.7, m.a - m.r) * step(top, m.g + 0.5 / 180.0);
}

float4 pileUp(
  float2 uv,
  sampler2D lastFrame, // 1コマ前の、この箱の絵
  float fast,   // 積もる速さ 0..1 = 0.5：大きいほど、早く高くなる。0 にすると、積もらない
  float high,   // 積もる高さ 0.02..0.4 = 0.12：これより高くは、積もらない。1 で画面の高さの半分
  float loose,  // くずれやすさ 0..1 = 0.4：大きいほど、はしがなだらかになる
  float brush   // 払う太さ 0..0.3 = 0.06：マウスでなぞった所を払い落とす。0 にすると、払えない
) {
  float dt = 1.0 / 60.0, dot1 = 1.0 / 180.0; // 1回で進む秒と、絵の1点の大きさ
  float2 up = float2(0.0, dot1), side = float2(dot1, 0.0);
  float column = floor((uv.x + screenEdge.x) / dot1), alive = 1.0 - step(0.001, endTime); // 消えるときは、支えが無くなって、全部落ちる
  float4 me = tex2D(lastFrame, uv), below = tex2D(lastFrame, uv - up), two = tex2D(lastFrame, uv - up * 2.0);
  float mine = me.a - me.r, under = below.a - below.r;

  // 支え：すぐ下が、ウィンドウの上のふちか、もう積もっている所
  float top = windowTop(uv), topBelow = windowTop(uv - up);
  float rest = alive * max(step(top, dot1), holds(below, topBelow));

  // 上から落ちてくるもの。1回に 3〜5 点ずつ落ち、とちゅうに支えがあれば、そこで止まる
  float steps = 3.0 + floor(2.99 * (0.6 * bumps(column * 0.13) + 0.4 * dice(column))), far = windowTop(uv + up * steps), ledgeAt = steps - floor(far / dot1), come = 0.0;
  float4 lower = me;
  for (int i = 1; i <= 5; i++) {
    float k = float(i), topLower = k - 1.0 < ledgeAt ? top + (k - 1.0) * dot1 : far - (steps - k + 1.0) * dot1;
    if (k > steps || alive * max(step(abs(k - ledgeAt), 0.5), holds(lower, topLower)) > 0.5) break;
    lower = tex2D(lastFrame, uv + up * k);
    if (rest > 0.5 || k == steps) come += lower.r * step(uv.y + dot1 * k, screenEdge.y);
  }
  // 支えがあれば積もり、無ければ、積もっていたものも落ち始める。入りきらない分は、1つ上へ
  float push = alive * max(step(topBelow, dot1), holds(two, windowTop(uv - up * 2.0))) * max(under - 1.0, 0.0);
  float still = rest * (min(mine, 1.0) + me.r + come + push), fall = (1.0 - rest) * (mine + come);

  // はしが高すぎると、となりの空いた所へこぼれる。半分は、舞って消える
  float spill = alive * (0.01 + 0.25 * loose * loose), empty = step(mine + under + two.a - two.r, 0.3);
  for (int j = 0; j < 2; j++) {
    float2 to = side * (float(j) * 2.0 - 1.0);
    float4 a = tex2D(lastFrame, uv + to), b = tex2D(lastFrame, uv + to - up), c = tex2D(lastFrame, uv + to - up * 2.0);
    fall += spill * 0.5 * empty * holds(b, windowTop(uv + to - up)) * step(2.5 * dot1, a.g) * (a.a - a.r);
    still -= rest * spill * holds(below, topBelow) * step(2.5 * dot1, me.g) * step(a.a - a.r + b.a - b.r + c.a - c.r, 0.3) * step(abs(uv.x + to.x), screenEdge.x) * mine;
  }

  // 降ってきたものが、少しずつ積もる。高さは、場所ごとに少し違う
  float tall = (floor(top / dot1) + 1.0) * dot1, limit = high * (0.62 + 0.5 * bumps(uv.x * 2.3 + 9.0) + 0.26 * bumps(uv.x * 9.0));
  still += rest * step(still, 1.0) * 4.0 * fast * fast * dt * saturate((limit - tall) / (limit * 0.4)) * (0.4 + 1.2 * dice(column + floor(time * 6.0) * 7.0)) * saturate(time - 0.6);
  still -= min(still, step(limit * 1.5, tall) * dt * 0.5); // 高く積もりすぎた分は、ゆっくり減る

  // 払う：なぞった所が、粉になって舞い落ちる
  float wipe = touchMove(uv, brush) * step(0.001, brush), away = (still + fall) * wipe * 0.4;
  float drift = floor(dice(column + floor(time * 9.0)) * 3.0) - 1.0;
  float dust = tex2D(lastFrame, uv + up * 2.0 + side * drift).b * step(uv.y + dot1 * 2.0, screenEdge.y) * 0.965 + away;
  still = max(still - still * wipe * 0.4, 0.0);
  fall = max(fall - fall * wipe * 0.4, 0.0);

  return float4(fall, rest * step(0.05, still) * tall, min(dust, 1.5), still + fall);
}
