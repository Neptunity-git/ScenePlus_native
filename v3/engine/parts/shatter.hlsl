// 終わるときに、絵がかけらに割れて飛び散る
float4 shatter(
  float2 uv,
  sampler2D picture,  // 絵：砕きたい絵
  float size,         // かけらの大きさ 0.03..0.5 = 0.14：大きいほど、大きく割れる
  float power,        // いきおい 0..4 = 1.2：飛び散る速さ
  float spin          // 回る速さ 0..10 = 4：かけらが回る速さ
) {
  // endTime は、終わり始めてからの秒。まだなら 0 なので、ふだんは絵がそのまま出る
  float2 p = uv / (1.0 + endTime * power) / size;
  float2 cell = floor(p);
  float dice = frac(sin(dot(cell, float2(12.9898, 78.233))) * 43758.5);
  // かけらごとに、回りながら小さくなる
  float left = max(1.0 - endTime * (0.9 + dice), 0.001);
  float a = (dice - 0.5) * endTime * spin;
  float2 q = frac(p) - 0.5;
  q = float2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)) / left;
  if (max(abs(q.x), abs(q.y)) > 0.5001) return float4(0.0, 0.0, 0.0, 0.0);
  return tex2D(picture, (cell + 0.5 + q) * size) * saturate(left * 3.0);
}
