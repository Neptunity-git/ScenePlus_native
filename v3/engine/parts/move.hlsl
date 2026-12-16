// 絵の場所・大きさ・向き・濃さを変える
float4 move(
  float2 uv,
  sampler2D picture,  // 絵：動かしたい絵
  float x,      // 横 -2..2 = 0：プラスで右、マイナスで左へ動く
  float y,      // 縦 -1..1 = 0：プラスで上、マイナスで下へ動く
  float size,   // 大きさ 0.1..4 = 1：1 で元のまま、2 で倍の大きさ
  float turn,   // 回転 0..1 = 0：0 から 1 で、ちょうど1回転
  float deep    // 濃さ 0..1 = 1：0 で見えなくなり、1 で元のまま
) {
  float2 p = uv - float2(x, y);
  float a = turn * 6.28318;
  p = float2(p.x * cos(a) + p.y * sin(a), p.y * cos(a) - p.x * sin(a));
  return tex2D(picture, p / size) * deep;
}
