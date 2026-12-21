// 押している間、マウスの場所に光が集まる。離すと、ためた分だけ大きくはじける
const bits = [];     // 吸いこまれる光
const rays = [];     // はじけた光
let power = 0;       // ためた量。0 から 1
let place = null;    // 離した場所

function draw(
  ctx, w, h, time, dt, endTime, mouse,
  color,   // 色 = #b06bff：光の色
  second,  // 2つ目の色 = #4de1ff：輪と、はじけた光の色
  size,    // 大きさ 30..260 = 120：いちばんたまったときの、玉の大きさ
  speed,   // たまる速さ 0.2..3 = 0.8：大きいほど、早くたまる
  many     // 光の数 20..400 = 180：はじける光の数
) {
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const ball = (x, y, r, alpha) => {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, "#ffffff");
    glow.addColorStop(0.18, "#ffffff");
    glow.addColorStop(0.35, color);
    glow.addColorStop(1, color + "00");   // 同じ色のまま、透明にする
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  if (!endTime) {            // 押している間
    place = null; rays.length = 0;
    power += (1 - power) * (1 - Math.exp(-speed * 2 * dt));
    const { x, y } = mouse, r = size * (0.25 + power * 0.75) * (1 + Math.sin(time * 38) * 0.05 * power);
    while (bits.length < 30 + power * 90) bits.push({ angle: Math.random() * 6.283, far: 1 + Math.random(), pull: 1.5 + Math.random() * 2 });
    for (const b of bits) {  // うずを巻きながら、まん中へ
      const before = { angle: b.angle, far: b.far };
      b.far -= b.pull * dt * (0.5 + power);
      b.angle += dt * (2 + 3 / Math.max(b.far, 0.3));
      if (b.far < 0.15) { b.far = 1.4 + Math.random() * 0.6; b.angle = Math.random() * 6.283; continue; }
      const reach = size * 2.6;
      ctx.globalAlpha = Math.min(Math.max(1.9 - b.far, 0), 1) * 0.9;
      ctx.strokeStyle = b.pull > 2.5 ? second : color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(before.angle - 0.08) * before.far * reach, y + Math.sin(before.angle - 0.08) * before.far * reach);
      ctx.lineTo(x + Math.cos(b.angle) * b.far * reach, y + Math.sin(b.angle) * b.far * reach);
      ctx.stroke();
    }
    ball(x, y, r * 2.4, 0.45 + power * 0.4);
    ball(x, y, r, 1);
    ctx.strokeStyle = second;
    for (let i = 0; i < 3; i++) {                           // まわりを回る輪
      ctx.globalAlpha = power * 0.8;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(x, y, r * (1.5 + i * 0.22), r * 0.45, time * (1.6 + i * 0.5) + i * 2.1, 0, 6.283);
      ctx.stroke();
    }
    return;
  }

  if (!place) {              // 離した瞬間
    place = { x: mouse.x, y: mouse.y, power: 0.3 + power * 0.7 };
    power = 0; bits.length = 0;
    for (let i = 0; i < many * place.power; i++) rays.push({ angle: Math.random() * 6.283, reach: (0.3 + Math.random() ** 2) * 900 * place.power, life: 0.4 + Math.random() * 0.8, wide: 2 + Math.random() * 4, first: i % 2 });
  }
  const { x, y } = place, t = endTime;
  ball(x, y, size * (3 + t * 14) * place.power, Math.max(1 - t * 3.2, 0));                              // まぶしい光
  for (let i = 0; i < 3; i++) {                                                                         // 広がる輪
    const age = t - i * 0.09;
    if (age < 0) continue;
    ctx.globalAlpha = Math.max(1 - age * 1.3, 0);
    ctx.strokeStyle = i % 2 ? color : second;
    ctx.lineWidth = Math.max(26 * place.power * (1 - age) / (i + 1), 1);
    ctx.beginPath();
    ctx.arc(x, y, 900 * place.power * (1 - Math.exp(-2.6 * age)), 0, 6.283);
    ctx.stroke();
  }
  for (const p of rays) {
    const left = 1 - t / p.life;
    if (left <= 0) continue;
    const at = (s) => p.reach * (1 - Math.exp(-4 * Math.max(s, 0)));
    ctx.globalAlpha = left;
    ctx.strokeStyle = p.first ? color : second;
    ctx.lineWidth = p.wide;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(p.angle) * at(t - 0.07), y + Math.sin(p.angle) * at(t - 0.07));
    ctx.lineTo(x + Math.cos(p.angle) * at(t), y + Math.sin(p.angle) * at(t));
    ctx.stroke();
  }
}
