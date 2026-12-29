// 触った所を覚えて、だんだん元に戻る絵。素材の「触った跡」につなぐ
// 出す絵の4つの数には、決まった意味がある
//   .a：跡（触ると 1。だんだん 0 に戻る）　.r：名残（跡の2.5倍、ゆっくり消える）
//   .g：いま触っている熱（すぐ消える）　　.b：まわりへ伝わるぬくもり
// 1秒に60回、1コマ前の自分の絵（lastFrame）を受け取り、少しだけ変えて返す
float dice(float n) {
  return frac(sin(n * 127.1 + 3.7) * 43758.5453);
}

float4 touchTrace(
  float2 uv,
  sampler2D lastFrame, // 1コマ前の、この箱の絵
  float size,    // 指の太さ 0.03..0.5 = 0.15：大きいほど、広く跡が付く。1 で画面の高さの半分
  float stroke,  // なぞる強さ 0..1 = 1：0 にすると、なぞるだけでは反応しない
  float push,    // 押す強さ 0..1 = 1：押しながらなぞったときの強さ。太く、長く残る。0 にすると、押しても反応しない
  float undo,    // 右クリックで戻す 0..1 = 1：右ボタンを押しながらなぞると、触る前に戻る。0 にすると、右クリックは下のアプリに届く
  float burst,   // ホイールクリックで広げる 0..1 = 1：ホイールを押すと、まわりまで一気に跡が付く。0 にすると、押したことは下のアプリに届く
  float scroll,  // ホイールで太さが変わる 0..1 = 1：上へ回すと指が太く、下へ回すと細くなる。0 にすると、回したことは下のアプリに届く
  float back,    // もどるまでの秒 2..60 = 16：触った跡が、元に戻りきるまでの長さ
  float blur,    // にじみ 0..1 = 0.1：大きいほど、跡のふちが、まわりへ広がる
  float drip     // 垂れる 0..1 = 0：大きいほど、跡からしずくが、たくさん垂れる
) {
  float dt = 1.0 / 60.0, dot1 = 1.0 / 180.0; // 1回で進む秒と、絵の1点の大きさ
  float4 was = tex2D(lastFrame, uv);

  // まわり8方向の、すぐ隣の跡と、少し離れた所のぬくもり
  float beside = 0.0, warm = 0.0;
  for (int i = 0; i < 8; i++) {
    float k = float(i), side = cos(k * 3.14159); // 上下左右なら 1、ななめなら -1
    float2 way = float2(cos(k * 0.7854), sin(k * 0.7854));
    float4 next = tex2D(lastFrame, uv + way * dot1), away = tex2D(lastFrame, uv + way * dot1 * 4.6);
    beside += next.a * (0.125 + side / 24.0);
    warm += (away.b + next.b * step(0.0, side)) / 12.0;
  }
  warm += (min(was.a, 1.0) - warm) * 0.018;

  // 触った強さ。押したほうが、太い。ホイールを上へ10目盛り回すと、指の太さが約4倍になる
  float finger = size * exp(mouseWheel * 0.14 * scroll), press = touch(uv, finger * 1.5).y * push;
  float now = max(max(touch(uv, finger).x * stroke, press), touchMiddle(uv, finger * 6.0) * burst);
  float hot = max(was.g * exp(-dt * 7.0), now);

  // 跡：少しずつ消える。触ると、0.2 秒くらいで 1 に追いつき、触り続けると 1 を超えてたまって、そのぶん長く残る
  float mark = max(lerp(was.a, beside, blur) - dt / back, 0.0);
  mark += max(1.0 - mark, 0.0) * (1.0 - exp(-hot * dt * 24.0));
  mark += clamp(1.4 - mark, 0.0, now * dt * 0.4) + clamp(2.0 - mark, 0.0, press * dt * 3.0);

  // 垂れる：縦の道すじの真ん中を、上の跡が下へ流れてくる。流れては少し止まり、道すじごとに決まった所で終わる
  float lane = 0.11, c = floor(uv.x / lane), r = dice(c + 31.0 * floor(time * 0.1 + dice(c + 5.0)));
  float wide = lane * (0.17 + 0.17 * dice(c + 40.0)), middle = (c + 0.5 + 0.1 * sin(uv.y * 9.0 + r * 60.0)) * lane, x = abs(uv.x - middle) / wide;
  float y = uv.y + dot1 * 2.0 - wide * (1.0 - sqrt(saturate(1.0 - x * x))); // 先が丸くなるように、端ほど遅らせる
  float above = tex2D(lastFrame, float2(middle, y)).a, runs = step(0.4, dice(c + 7.0 * floor(time * 2.5 + r * 30.0)));
  float goes = step(r, drip * 0.8) * step(0.55, above) * step(dice(c * 3.1 + 17.0 * floor(y / 0.15) + r), 0.75);
  mark = max(mark, (min(above, 1.0) - 0.004) * (1.0 - smoothstep(0.7, 1.3, x)) * runs * goes);

  // 右ボタン：押している間、0.1 秒ごとに、残りが約1割になる
  float keep = 1.0 - 0.3 * touchRight(uv, finger * 2.5) * undo;

  return float4(max(was.r - dt / back / 2.5, min(mark, 1.0)), hot, warm, mark) * keep;
}
