// カメラの前で動くと変わる数。手を振ったり、体を動かしたりして動かす
void cameraNumber(
  float power,       // 効き 0..3 = 1：大きいほど、小さな動きでもよく変わる
  out float amount,  // 動きの大きさ：じっとしていると 0、大きく動くと 1
  out float x,       // 横：動いた所。左のはしで 0、右のはしで 1
  out float y        // 縦：動いた所。下のはしで 0、上のはしで 1
) {
  // cameraMove は、動いた所（x と y）と、動きの大きさ（z）の3つの数
  amount = saturate(cameraMove.z * power);
  x = cameraMove.x;
  y = cameraMove.y;
}
