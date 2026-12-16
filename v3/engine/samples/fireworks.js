// 叩くと、光の玉が昇って、マウスの場所で大きく開く
const shells = [];   // 昇っている玉
const sparks = [];   // 開いたあとの光
let last = 0;

function draw(
  ctx, w, h, dt, keyCount, mouse,
  color,   // 色 = #ff9d3c：花の外がわの色
  inside,  // まん中の色 = #7cf0ff：花の内がわの色
  many,    // 光の数 40..400 = 200：1つの花の、光の数
  big,     // 大きさ 100..700 = 360：開く大きさ
  rise,    // 昇る秒 0..1.5 = 0.35：開くまでの長さ
  fall     // しだれ 0..500 = 130：大きいほど、光が下へ垂れる
) {
  if (keyCount !== last) {   // 叩かれたら、玉を1つ打ち上げる
    last = keyCount;
    shells.push({ x: mouse.x, y: mouse.y, from: mouse.x + (Math.random() - 0.5) * 260, age: 0 });
  }
  ctx.globalCompositeOperation = "lighter";   // 重なったところほど明るくする
  ctx.lineCap = "round";

  for (const s of shells) {
    s.age += dt;
    const place = (t) => { const p = 1 - (1 - t) ** 2; return [s.from + (s.x - s.from) * p, h + (s.y - h) * p]; };
    const t = Math.min(s.age / Math.max(rise, 0.01), 1);
    for (let i = 0; i < 8; i++) {             // しっぽは、後ろほど細くうすい
      ctx.globalAlpha = (1 - i / 8) * 0.8;
      ctx.strokeStyle = "#ffe9b8";
      ctx.lineWidth = 7 - i * 0.8;
      ctx.beginPath();
      ctx.moveTo(...place(Math.max(t - i * 0.03, 0)));
      ctx.lineTo(...place(Math.max(t - i * 0.03 - 0.03, 0)));
      ctx.stroke();
    }
    if (t < 1) continue;
    s.done = true;                            // 昇りきったら、開く
    sparks.push({ flash: true, x: s.x, y: s.y, age: 0, life: 0.35 });
    for (let i = 0; i < many; i++) {
      const core = i % 3 === 0;               // 3つに1つは、内がわの花
      const angle = Math.random() * 6.283, depth = Math.random() * 2 - 1;
      const reach = big * (core ? 0.5 : 1) * Math.sqrt(1 - depth * depth) * (0.92 + Math.random() * 0.16);   // 球を正面から見た形
      sparks.push({ x: s.x, y: s.y, dx: Math.cos(angle) * reach, dy: Math.sin(angle) * reach, age: 0, life: 1.1 + Math.random() * 0.9, color: core ? inside : color });
    }
  }

  for (const p of sparks) {
    p.age += dt;
    const left = Math.max(1 - p.age / p.life, 0);
    if (p.flash) {                            // 開いた瞬間の、まぶしい光
      const r = big * (0.5 + (1 - left) * 0.7), glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(0.2, color);
      glow.addColorStop(1, color + "00");   // 同じ色のまま、透明にする
      ctx.globalAlpha = left * left * 0.8;
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      continue;
    }
    const place = (t) => { const go = 1 - Math.exp(-3.2 * Math.max(t, 0)); return [p.x + p.dx * go, p.y + p.dy * go + fall * t * t * 0.5]; };
    const blink = left < 0.45 ? 0.35 + Math.random() * 0.65 : 1;   // 消える前に、ちらちらする
    ctx.beginPath();
    ctx.moveTo(...place(p.age - 0.11));
    ctx.lineTo(...place(p.age));
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = left * 0.35 * blink;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.globalAlpha = left * blink;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  for (const list of [shells, sparks]) for (let i = list.length - 1; i >= 0; i--) if (list[i].done || list[i].age > list[i].life) list.splice(i, 1);
}
