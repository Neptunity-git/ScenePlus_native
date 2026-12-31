// 画像を切り分けて、ばらばらの所から集める
const pieces = [];
function draw(
  ctx, w, h, keyTime, myImage,
  size,  // 大きさ 0.1..1.0 = 0.6：1 で、画面の高さと同じ
  many   // 横の数 2..20 = 8：多いほど、細かく切れる
) {
  const cols = Math.round(many), rows = 6, tall = h * size, wide = tall * myImage.width / myImage.height;
  if (!pieces.length) for (let i = 0; i < cols * rows; i++) pieces.push({ x: Math.random() - 0.5, y: Math.random() - 0.5, turn: Math.random() * 6 });
  const far = Math.exp(-keyTime * 4), a = myImage.width / cols, b = myImage.height / rows;
  pieces.forEach((p, i) => {
    const x = i % cols, y = Math.floor(i / cols);
    ctx.save();
    ctx.translate(w / 2 + (((x + 0.5) / cols) - 0.5) * wide + p.x * w * far, h / 2 + (((y + 0.5) / rows) - 0.5) * tall + p.y * h * far);
    ctx.rotate(p.turn * far);
    ctx.drawImage(myImage, x * a, y * b, a, b, -wide / cols / 2, -tall / rows / 2, wide / cols + 0.5, tall / rows + 0.5);
    ctx.restore();
  });
}
