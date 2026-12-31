// 水の面の動きを覚える絵。マウスでなぞると波が立ち、まわりへ広がって、画面のはしではね返る。素材の「水面」につなぐ
// 出す絵の4つの数には、決まった意味がある
//   .r：いまの水の高さ（ふだんは 0。盛り上がると +、へこむと -）　.g：1つ前の高さ
//   .b：しぶき（すぐ消える）　.a：波の大きさ（波が通ると 1 に近づき、だんだん 0 に戻る）
// 1秒に60回、1コマ前の自分の絵（lastFrame）を受け取り、少しだけ変えて返す
float4 pondWave(
  float2 uv,
  sampler2D lastFrame, // 1コマ前の、この箱の絵
  float size,    // 指の太さ 0.02..0.3 = 0.07：大きいほど、大きな波が立つ
  float power,   // 波の強さ 0..2 = 1：大きいほど、高い波が立つ
  float drop,    // 叩いたときのしずく 0..2 = 1：キーを叩くと、そのキーの場所に落ちる。0 にすると、落ちない
  float rain,    // 雨 0..1 = 0：大きいほど、たくさんの雨つぶが落ちてくる
  float calm     // 静まる速さ 0..1 = 0.3：大きいほど、早く静かになる
) {
  float far = 2.4 / 180.0; // となりまでの長さ（絵の1点は 1/180）。大きいほど、波が速く進む
  float4 was = tex2D(lastFrame, uv);
  float2 side = float2(0.0, 0.0), slant = float2(0.0, 0.0);
  for (int i = 0; i < 4; i++) {
    float a = 1.5708 * float(i);
    float2 way = float2(cos(a), sin(a)), across = float2(way.x - way.y, way.x + way.y);
    side += tex2D(lastFrame, uv + way * far).rg;
    slant += tex2D(lastFrame, uv + across * far).rg;
  }
  // まわりの平均より低ければ上へ、高ければ下へ動く。これだけで、波が広がる
  float2 round_ = side / 6.0 + slant / 12.0;
  float pull = round_.r - was.r, speed = lerp(was.r - was.g, round_.r - round_.g, 0.16); // まわりと速さをそろえると、細かいざらつきが消える
  float high = (was.r + speed * (0.996 - 0.03 * calm) + pull * 0.5) * 0.9985;

  // 指が通ると、水が押し下げられる
  float hand = touchMove(uv, size) * power;
  high = lerp(high, -0.30 * power, saturate(hand) * 0.14);
  // 叩くと、しずくが落ちる
  float2 key = (keyPlace * 2.0 - 1.0) * screenEdge;
  high -= drop * 0.16 * exp(-dot(uv - key, uv - key) * 150.0) * step(keyTime, 0.07);
  // 雨つぶ：1秒に15回、でたらめな場所に
  for (int k = 0; k < 3; k++) {
    float n = floor(time * 15.0) * 3.0 + float(k);
    float3 r = frac(sin(float3(n * 12.9898, n * 78.233, n * 39.425) + 1.7) * 43758.5453);
    float2 to = uv - (r.xy * 2.0 - 1.0) * screenEdge;
    high -= 0.16 * step(r.z, rain) * exp(-dot(to, to) * 700.0);
  }
  high = clamp(high, -1.0, 1.0);
  float moved = saturate(abs(high - was.r) * 60.0 + abs(high) * 14.0);
  float spray = max(was.b * 0.94, saturate(abs(high - was.r) * 22.0 - 0.3));
  return float4(high, was.r, spray, max(moved, was.a * 0.975));
}
