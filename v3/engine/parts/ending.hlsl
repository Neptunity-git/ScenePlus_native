// 終わり始めたことを、数にして伝える。終わりの演出を作るのに使う
void ending(
  float seconds,    // かける秒 0.1..5 = 1：「すすみ」が 1 になるまでの秒
  out float go,     // すすみ：ふだんは 0。終わり始めると増えて、1 で止まる
  out float left    // のこり：ふだんは 1。終わり始めると減って、0 で止まる。大きさにつなぐと、しぼんで消える
) {
  go = saturate(endTime / seconds);
  left = 1.0 - go;
}
