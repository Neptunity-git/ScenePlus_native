// ───── 描くところ ─────
const canvas = document.querySelector("#screen"), ctx = canvas.getContext("2d");
let draw;
const 最初から = () => { draw = 作る(); };
const 描く = (今, 濃さ) => {
  ctx.reset();
  ctx.scale(今.倍率, 今.倍率);
  CALL;
  canvas.style.opacity = 濃さ;
};
