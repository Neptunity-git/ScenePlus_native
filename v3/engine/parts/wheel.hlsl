// マウスのホイールを回した分だけ、上がったり下がったりする数
float wheelNumber(
  float begin  // 初めの数 0..1 = 0.5：まだ回していないときの数。上へ10目盛り回すと 1、下へ10目盛り回すと 0 になる
) {
  // mouseWheel は、回した目盛りの数。上へ回すと増え、下へ回すと減る。-10 から 10 まで
  return lerp(begin, mouseWheel > 0.0 ? 1.0 : 0.0, abs(mouseWheel) / 10.0);
}
