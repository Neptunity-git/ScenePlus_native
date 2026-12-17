// マウスを、少し遅れて追いかける場所
let x = null, y = null; // いまの場所を、次のコマまで覚えている
function draw(
  w, h, dt, mouse,
  late   // 遅れ 0.02..1 = 0.2：大きいほど、ゆっくり追いつく
) {
  const toX = mouse.x / w, toY = 1 - mouse.y / h;
  if (x === null) [x, y] = [toX, toY];
  const step = 1 - Math.exp(-dt / late); // 残りの道のりの、何割を進むか
  x += (toX - x) * step;
  y += (toY - y) * step;
  return {
    x,  // 横：左のはしで 0、右のはしで 1
    y   // 縦：下のはしで 0、上のはしで 1
  };
}
