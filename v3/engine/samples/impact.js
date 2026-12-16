// 叩くと、マンガのように文字がとび出す。下の " " の中を、好きなことばに変えられる
const word = "ドン！";
let last = 0, tiltNow = 0;
let spikes = [], lines = [];

function draw(
  ctx, w, h, keyTime, keyCount,
  color,   // 色 = #ff2e63：文字の色
  back,    // うしろの色 = #ffe14d：うしろのギザギザの色
  size,    // 大きさ 60..420 = 230：文字の大きさ
  tilt,    // かたむき 0..30 = 8：叩くたびに、左右へかたむく角度
  many     // 集中線 0..160 = 90：まわりの線の数
) {
  if (keyCount !== last) {   // 叩くたびに、形を少しずつ変える
    last = keyCount;
    tiltNow = (keyCount % 2 ? -1 : 1) * tilt * Math.PI / 180;
    spikes = Array.from({ length: 44 }, (_, i) => (i % 2 ? 0.72 : 1) * (0.9 + Math.random() * 0.25));
    lines = Array.from({ length: Math.round(many) }, () => ({ angle: Math.random() * 6.283, near: 0.4 + Math.random() * 0.32, wide: 0.006 + Math.random() * 0.02 }));
  }
  const gone = Math.max((keyTime - 1.1) / 0.25, 0);          // 1.1秒たったら、縮んで消える
  if (gone >= 1) return;
  const pop = Math.min(keyTime / 0.07, 1) * (1 + Math.exp(-keyTime * 10) * Math.cos(keyTime * 34) * 0.55) * (1 - gone ** 2);
  const shake = Math.exp(-keyTime * 9) * 26;                 // 出た瞬間だけ、ゆれる
  ctx.translate(w / 2 + (Math.random() - 0.5) * shake, h / 2 + (Math.random() - 0.5) * shake);

  // 集中線：画面の外から、まん中へ向かう細い三角
  const far = Math.hypot(w, h) * 0.6;
  ctx.globalAlpha = Math.max(1 - keyTime * 1.5, 0);
  for (const l of lines) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(l.angle) * far * l.near, Math.sin(l.angle) * far * l.near);
    ctx.lineTo(Math.cos(l.angle - l.wide) * far * 1.2, Math.sin(l.angle - l.wide) * far * 1.2);
    ctx.lineTo(Math.cos(l.angle + l.wide) * far * 1.2, Math.sin(l.angle + l.wide) * far * 1.2);
    ctx.closePath();
    ctx.fillStyle = "#000000";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.rotate(tiltNow);
  ctx.scale(pop, pop);

  ctx.font = "900 " + size + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const half = ctx.measureText(word).width / 2;

  // うしろのギザギザ
  for (const [grow, paint] of [[1.07, "#000000"], [1, "#ffffff"], [0.94, back]]) {
    ctx.beginPath();
    spikes.forEach((s, i) => {
      const a = i / spikes.length * 6.283;
      ctx.lineTo(Math.cos(a) * (half + size * 0.75) * s * grow, Math.sin(a) * size * 1.05 * s * grow);
    });
    ctx.closePath();
    ctx.fillStyle = paint;
    ctx.fill();
  }
  // 文字。右下へずらしながら重ねると、厚みに見える
  ctx.fillStyle = ctx.strokeStyle = "#000000";
  ctx.lineWidth = size * 0.14;
  for (let i = 8; i >= 0; i--) ctx.strokeText(word, i * size * 0.008, i * size * 0.01);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = size * 0.06;
  ctx.strokeText(word, 0, 0);
  const paint = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
  paint.addColorStop(0, "#ffffff");
  paint.addColorStop(0.35, color);
  ctx.fillStyle = paint;
  ctx.fillText(word, 0, 0);
}
