// 自分で JavaScript を書くための、からっぽの箱。この1行が、箱の説明になる
function draw(
  ctx, w, h, time, keyTime,
  color,   // 色 = #39ff14：丸の色
  size     // 大きさ 10..300 = 120：丸の大きさ
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(w / 2 + Math.cos(time) * 200, h / 2, size, 0, Math.PI * 2);
  ctx.fill();
}
