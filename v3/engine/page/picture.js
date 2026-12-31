// ───── JavaScript の箱に渡す画像。このファイルの下のほうにある <img> を、ctx.drawImage で描けるようにする ─────
const 渡す画像 = {};
for (const 番号 of [PHOTOS]) {
  渡す画像[番号] = document.getElementById(`photo-${番号}`);
  try { await 渡す画像[番号].decode(); } catch { throw new Error("画像を読めませんでした"); }
}
const 画像を渡す = (番号, ctx) => {
  if (ctx) ctx.imageSmoothingQuality = "high";   // 大きな画像を小さく描いても、ざらつかないように
  return 渡す画像[番号];
};
