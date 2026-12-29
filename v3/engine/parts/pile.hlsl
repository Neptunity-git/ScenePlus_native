// ウィンドウの上と、画面の下に積もる。ウィンドウと一緒に動き、急に動かすと振り落とされる。素材の「積もったもの」につなぐ
// 出す絵の4つの数には、決まった意味がある
//   .a：ある量（積もったものも、飛んでいるものも）　.r：そのうち、飛んでいる量（0 なら、積もって止まっている）
//   .g：積もっているなら、ふちからの高さ（1 で画面の高さの半分）。飛んでいるなら、縦の速さ　.b：横の速さ（1回に進む点の数）
// 1秒に60回、1コマ前の自分の絵（lastFrame）を受け取り、1点ずつ「どこから、何が来るか」を決める
float dice(float2 p) {
  float3 q = frac(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return frac((q.x + q.y) * q.z);
}
// なめらかなでこぼこ。かたまりの形を決める
float lumps(float2 p) {
  float2 c = floor(p), f = p - c;
  f = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(dice(c), dice(c + float2(1.0, 0.0)), f.x), lerp(dice(c + float2(0.0, 1.0)), dice(c + float2(1.0, 1.0)), f.x), f.y);
}
// どのかたまりの雪か。同じかたまりの点には同じ数を返すので、ちぎれても、形のまま飛ぶ
float chunk(float2 p) {
  return dice(floor(p / 9.0 + 1.3 * float2(lumps(p / 6.0), lumps(p / 6.0 + 40.0))) + floor(time * 6.0) * 3.0);
}
float isStill(float4 m) {
  return step(0.02, m.a) * step(m.r, 0.0);
}
// 画面の外には、何も無い（外を読むと、はしの点が返ってくるので、消す）
float inside(float2 p) {
  return step(abs(p.x), screenEdge.x) * step(abs(p.y), screenEdge.y);
}
// 1回に進む点の数を、整数にする。端数は、コマごとに切り上げたり切り捨てたりして、平均で合わせる
float2 hop(float2 v) {
  float n = floor(time * 60.0 + 0.5);
  return floor(v + float2(frac(n * 0.618), frac(n * 0.755 + 0.3)));
}
// 飛んでくるものを探す所。初めの 8 つは上（落ちてくるもの）、あとは、まわりを3重の輪で。いちばん速いものは、1回に 9 点進む
float2 around(int i) {
  float n = float(i);
  if (i < 8) return float2(0.0, floor(n * (1.0 + 0.05 * n)));
  float ring = floor((n - 8.0) / 8.0), turn = (n + 0.5 * ring) * 0.7854;
  return floor(float2(cos(turn), sin(turn)) * (ring < 0.5 ? 2.0 : ring < 1.5 ? 5.0 : 8.5) + 0.5);
}

float4 pileUp(
  float2 uv,
  sampler2D lastFrame, // 1コマ前の、この箱の絵
  float fast,   // 積もる速さ 0..1 = 0.5：大きいほど、早く高くなる。0 にすると、積もらない
  float high,   // 積もる高さ 0.02..0.4 = 0.12：これより高くは、積もらない。1 で画面の高さの半分
  float loose,  // くずれやすさ 0..1 = 0.4：大きいほど、ウィンドウを少し動かしただけで、振り落とされる
  float brush   // 払う太さ 0..0.3 = 0.09：マウスでなぞった所を、手の向きに払い飛ばす。0 にすると、払えない
) {
  float dot1 = 1.0 / 180.0, dt = 1.0 / 60.0, ending = step(0.001, endTime); // 絵の1点の大きさ・1回で進む秒・消えかけているか
  float2 up = float2(0.0, dot1), cell = floor((uv + screenEdge) / dot1);
  float2 hand = (touchLine.zw - touchLine.xy) / dot1, push = hand * min(1.0, 9.0 / max(length(hand), 0.01));

  // ───── 積もったまま、ウィンドウと一緒に動いてきたもの ─────
  float top = windowTop(uv), tall = (floor(top / dot1) + 1.0) * dot1;
  float2 from = uv - windowMove(uv);
  // 近くに何も無く、これから積もる所でも、落ちてくる所でも、払っている所でもなければ、調べなくてよい
  if (top >= dot1 && lastNear(uv) + lastNear(from) + touchMove(uv, 0.3) < 0.001 && (time > 0.45 || uv.y < screenEdge.y - 9.0 * dot1)) return float4(0.0, 0.0, 0.0, 0.0);
  float4 stay = tex2D(lastFrame, from) * inside(from), base = tex2D(lastFrame, from - up);
  float settled = 0.0, mass = 0.0, heavy = 0.0;
  float2 speed = float2(0.0, 0.0);

  // ───── 飛んでくるもの：まわりの1点ずつについて、「次にここへ来るか」を調べる ─────
  for (int i = -1; i < 32; i++) {
    // -1 は、一緒に動いてきたものが、離れずに残れるかを見る回
    float2 s = i < 0 ? from : uv + around(i) * dot1;
    float4 m = i < 0 ? stay : tex2D(lastFrame, s) * inside(s);
    if (m.a < 0.02) continue;
    float2 v = float2(0.0, 0.0);
    // 2回めは、見つけた速さから、本当の出どころを見直す
    for (int again = 0; again < 2; again++) {
      float touched = touchMove(s, brush) * step(0.001, brush), lump = chunk(s / dot1), grit = dice(floor(s / dot1 + 0.5) + floor(time * 60.0));
      float free = 0.0;
      if (m.r > 0.0) {
        v = m.bg;
        free = 1.0;
      } else {
        // 積もっているものが、離れるか：支えが無い・ウィンドウが急に動いた・払われた・消えかけている
        float2 move;
        float4 pace;
        float height = windowTopWas(s, move, pace);
        float lost = step(0.6 * dot1, abs((floor(height / dot1) + 1.0) * dot1 - m.g));
        float shake = abs(pace.z) + max(-pace.w - 0.3, 0.0) * 1.5, grip = lerp(2.2, 0.2, loose) * (0.35 + 1.3 * lump) * (1.5 - saturate(m.g / high)) * (1.0 + 3.0 * step(m.g, 3.5 * dot1)); // ふちに張りついた所は、離れにくい
        float shaken = step(grip, shake);
        for (int k = 1; k < 8; k += k) if (m.g > (float(k) + 0.5) * dot1) lost = max(lost, 1.0 - isStill(tex2D(lastFrame, s - up * float(k))));
        v = (shaken + lost > 0.5 ? pace.xy : float2(0.0, 0.0)) + float2(lump - 0.5, 0.25 + 0.5 * lump) * shaken * min(shake, 5.0);
        free = max(max(lost, shaken), max(step(0.3, touched), ending));
        v.y -= ending * lump * 2.5;
        // 高いはしは、ぽろぽろとこぼれる
        if (free < 0.5 && m.g > 2.5 * dot1 && grit < 0.05 + 0.10 * loose + 0.4 * step(time, 2.5)) {
          float2 side = float2(lump > 0.5 ? dot1 : -dot1, 0.0);
          if (tex2D(lastFrame, s + side).a + tex2D(lastFrame, s + side - up).a < 0.3) {
            free = 1.0;
            v = float2(side.x / dot1 * 1.2, 0.3);
          }
        }
      }
      if (touched > 0.1 && length(push) > 0.2) {
        // すぐ前に積もった雪があるうちは、まず上へ。抜けたら、手の向きへ。もう飛ばされているものは、そのまま
        float2 ahead = normalize(push);
        float wall = isStill(tex2D(lastFrame, s + ahead * 7.0 * dot1)), hard = 1.0 + 0.7 * length(push);
        float2 thrown = (push * (0.45 + 0.6 * lump) + float2((lump - 0.5) * hard, 0.0)) * (1.0 - wall) + float2(0.0, (0.6 + 0.8 * lump) * hard);
        if (m.r < 0.001) v = lerp(v, thrown, saturate(touched * 3.0));
        else if (wall > 0.5) v = float2(0.0, max(v.y, 2.0));
        else if (dot(v, ahead) < 0.45 * length(push)) v += push * (0.45 + 0.6 * lump);
      }
      v = clamp(v, -8.9, 8.9);
      if (i < 0) {
        // 離れなければ、そのまま残る
        if (free < 0.5 && abs(tall - m.g) < 0.6 * dot1) settled = m.a;
        break;
      }
      if (free < 0.5) { m.a = 0.0; break; }
      float2 real = uv - hop(v) * dot1;
      if (length(real - s) < 0.5 * dot1) {
        // 落ちる先が、積もっている所なら、そちらで受け止める
        float deep = -hop(v).y;
        if (ending < 0.5 && deep > 0.5 && isStill(tex2D(lastFrame, s - up)) + isStill(tex2D(lastFrame, s - up * deep)) + isStill(tex2D(lastFrame, s - up * floor(deep * 0.5 + 0.5))) > 0.5) m.a = 0.0;
        break;
      }
      if (again == 1) {
        // ちょうどではないが、すぐ近くへ来るもの。ときどき、うすい粉をひいて、あとを追う
        m.a = step(length(real - s), 1.6 * dot1) * step(0.5, m.a) * step(grit, 0.25) * 0.4;
        break;
      }
      s = real;
      m = tex2D(lastFrame, s) * inside(s);
      if (m.a < 0.02) break;
    }
    if (i < 0) {
      if (settled > 0.0) break; // もう積もっている所には、何も飛んでこない
      continue;
    }
    // とちゅうにウィンドウのふちがあれば、そこで止まる。ここへは来ない（消えるときは、通りぬけて落ちる）
    if (m.a <= mass || m.a < 0.02 || (ending < 0.5 && windowTop(s) < s.y - uv.y)) continue;
    mass = min(m.a, 1.5);
    speed = v;
    if (mass > 0.9) break;
  }

  // ───── 積もる ─────
  float under = isStill(base) * step(0.7, base.a) * step(abs(base.g + dot1 - tall), 0.6 * dot1), rest = (1.0 - ending) * max(step(top, dot1), under), spray = 0.0;
  if (settled > 0.0 || rest > 0.5) {
    float limit = high * (0.62 + 0.5 * lumps(float2(uv.x * 2.3 + 9.0, 0.0)) + 0.26 * lumps(float2(uv.x * 9.0, 5.0)));
    if (rest > 0.5) {
      // 落ちてきて、ここを通りすぎるはずだったものを、全部受け止める
      if (settled < 0.7) for (int i = 0; i < 10; i++) {
        float4 m = tex2D(lastFrame, uv + up * float(i));
        if (m.r > 0.0 && m.g < 0.0 && -hop(m.bg).y > float(i) + 0.5) settled += m.a * step(uv.y + dot1 * float(i), screenEdge.y);
      }
      settled += max(base.a - 1.0, 0.0) * under; // 入りきらない分は、1つ上へ
      settled += 4.0 * fast * fast * dt * saturate((limit - tall) / (limit * 0.4)) * (0.4 + 1.2 * dice(float2(cell.x, floor(time * 6.0)))) * step(settled, 1.0) * saturate(time - 0.8);
    }
    settled = min(settled, max(limit * 1.5 - tall, 0.0) / dot1 + 1.0); // 1本だけ高く伸びないように、こぼれた分は捨てる
    // 上の点に渡した分を引く
    if (settled > 1.0 && stay.a > 1.0) settled -= stay.a - 1.0;
    settled -= min(settled, step(limit * 2.2, tall) * dt * 0.4); // 高く積もりすぎた分は、ゆっくり減る
    if (settled > 0.02) return float4(0.0, tall, 0.0, settled);
  }

  // ───── 飛んでいるもの ─────
  // 着地した所と、払った所から、雪けむりが上がる
  float luck = dice(cell + floor(time * 60.0) * 1.7);
  if (mass < 0.02 && luck < 0.30 && ending < 0.5) {
    float ground = 0.0, hit = 0.0;
    for (int i = 1; i < 6; i++) ground = max(ground, max(isStill(tex2D(lastFrame, uv - up * float(i))), step(top, dot1 * float(i))));
    if (ground > 0.5) for (int i = 0; i < 7; i++) {
      float4 m = tex2D(lastFrame, uv + float2((luck / 0.30 - 0.5) * 12.0 * dot1, dot1 * (float(i) - 2.0)));
      hit = max(hit, step(0.4, m.r) * max(-m.g - 1.8, 0.0));
    }
    if (hit > 0.0) {
      mass = 0.30 + 0.25 * dice(cell + 3.0);
      speed = float2((dice(cell + floor(time * 60.0)) - 0.5) * 2.4, 0.2 + 0.7 * dice(cell + 9.0)) * (1.0 + 0.6 * hit);
    }
  }
  if (mass < 0.02 && luck > 0.45 && length(push) > 0.3 && brush > 0.001) {
    // 払った雪の半分は、手の前へ、はね上がる
    float2 back = uv - push * 1.2 * dot1;
    float scooped = 0.0;
    for (int i = 0; i < 4; i++) {
      float2 p = back - up * float(i) * brush * 0.3 / dot1;
      scooped = max(scooped, isStill(tex2D(lastFrame, p)) * step(0.3, touchMove(p, brush)));
    }
    if (scooped > 0.5) {
      float throwing = lumps(cell / 4.0 + floor(time * 20.0));
      mass = 0.45 + 0.55 * throwing;
      speed = push * (0.5 + 0.7 * throwing) + float2(dice(cell + 5.0) - 0.5, 0.6 + 1.6 * dice(cell + floor(time * 60.0))) * (0.6 + 0.28 * length(push));
    }
  }
  // 叩いた瞬間に、上からどさっと落ちてくる
  float2 roll = float2(cell.x, cell.y + floor(time * 60.0 + 0.5) * 8.0); // 1回に8点ずつ、つながって降りてくる
  float clump = 0.7 * lumps(roll / 15.0) + 0.3 * lumps(roll / 5.0);
  if (time < 0.4 && uv.y > screenEdge.y - 8.0 * dot1 && clump > 0.82 - 0.44 * fast + 0.6 * smoothstep(0.15, 0.4, time)) {
    mass = 1.0;
    speed = float2(0.0, -8.0);
  }
  if (mass < 0.02) return float4(0.0, 0.0, 0.0, 0.0);
  // 重さと、空気の抵抗。うすい粉ほど、ふわふわと舞う
  heavy = smoothstep(0.25, 0.8, mass);
  speed.y -= lerp(0.05, 0.29, heavy);
  speed *= float2(lerp(0.93, 0.992, heavy), lerp(0.93, 0.965, heavy));
  speed += (1.0 - heavy) * 0.35 * (float2(lumps(uv * 9.0 + time * 1.5), lumps(uv * 9.0 - time * 1.5 + 30.0)) - 0.5);
  // かたまりは、飛んでいるうちに、はしから粉になる
  if (heavy > 0.5 && dice(cell * 1.3 + floor(time * 60.0)) < 0.006) mass *= 0.35;
  mass *= lerp(0.978, 0.999, heavy);
  if (mass < 0.03 || uv.y < -screenEdge.y + dot1) return float4(0.0, 0.0, 0.0, 0.0);
  return float4(mass, speed.y, speed.x, mass);
}
