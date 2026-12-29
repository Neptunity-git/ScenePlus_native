// 絵の濃さや色を、場所ごとの数にする。「触った跡」をつなぐと、触った所だけ、ほかの箱の値を変えられる
void pickNumber(
  float2 uv,
  sampler2D picture,  // 絵：数にしたい絵。模様や文字でもよい
  out float deep,     // 濃さ：描いてある所が 1、何も無い所が 0。「触った跡」なら、触った所が 1 で、だんだん 0 に戻る
  out float light,    // 明るさ：明るい所ほど 1 に近い
  out float red,      // 赤：「触った跡」なら、跡よりゆっくり消える名残
  out float green,    // 緑：「触った跡」なら、いま触っている所。すぐに消える
  out float blue      // 青：「触った跡」なら、まわりへ広がるぬくもり
) {
  float4 c = saturate(tex2D(picture, uv));
  deep = c.a;
  light = dot(c.rgb, float3(0.3, 0.59, 0.11));
  red = c.r;
  green = c.g;
  blue = c.b;
}
