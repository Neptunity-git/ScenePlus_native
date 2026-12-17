// 好きな文字を書いて、1文字ずつはずませる
function draw(
  ctx, w, h, time, keyTime,
  text,    // 文字 = "やっほー"：画面に出す言葉
  color,   // 色 = #ffffff：文字の色
  size,    // 大きさ 20..400 = 210：文字の大きさ
  bounce   // はずむ量 0..200 = 35：上下に動く大きさ。0 で止まる
) {
  ctx.font = "bold " + size + "px 'Yu Gothic UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const x = w / 2 + (i - (chars.length - 1) / 2) * size;
    const y = h / 2 + Math.sin(time * 4 + i) * bounce;
    ctx.fillText(chars[i], x, y);
  }
}
