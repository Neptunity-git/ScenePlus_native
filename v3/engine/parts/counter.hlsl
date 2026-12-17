// 叩くたびに、1段ずつ進む数。最後まで行くと、初めに戻る
void counter(
  float steps,     // 段の数 2..12 = 4：何回叩くと、初めに戻るか
  out float go,    // 段：0 から 1 までを、同じ幅で進む。大きさや場所を、叩くたびに変えるのに使う
  out float ring   // ひと回り：1 の手前で 0 に戻る。回転や虹の色につなぐと、同じ幅で1周する
) {
  float n = floor(steps);
  // 1回目の叩きを、0 段目にする
  float k = max(keyCount - 1.0, 0.0);
  k = k - n * floor(k / n + 0.001);
  go = saturate(k / (n - 1.0));
  ring = saturate(k / n);
}
