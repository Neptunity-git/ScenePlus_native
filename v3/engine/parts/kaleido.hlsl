// 絵の一部を切り取り、鏡のように丸く並べる
float4 kaleido(
  float2 uv,
  sampler2D picture,  // 絵：模様のもとになる絵。真ん中以外にも何かある絵が向いている
  float count,  // 分ける数 2..12 = 6：丸の中に並べる枚数
  float shift,  // 切り取る場所 0..1 = 0.45：もとの絵のどこを切り取るか。変えると模様が大きく変わる
  float spin    // 回る速さ -2..2 = 0.3：模様が回る速さ。マイナスで逆回り
) {
  float r = length(uv);
  float a = atan2(uv.y, uv.x) + time * spin;
  // 1切れの角度 w の中に折りたたむ
  float w = 6.28318 / floor(count);
  a = abs(a - w * floor(a / w) - w * 0.5);
  return tex2D(picture, float2(cos(a), sin(a)) * r - float2(shift, 0.0));
}
