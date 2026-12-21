// 叩くと、あたりが暗くなって、マウスの場所へ雷が落ちる
const bolts = [];
const sparks = [];
let last = 0, flashAge = 9;   // flashAge：前に画面ぜんたいが光ってからの秒

// 2つの点の間を、ぎざぎざの道でつなぐ。まん中をずらす、を細かくくり返す
function crooked(a, b, shake) {
  let path = [a, b];
  for (let step = 0; step < 6; step++) {
    const next = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1], q = path[i];
      next.push({ x: (p.x + q.x) / 2 + (Math.random() - 0.5) * shake, y: (p.y + q.y) / 2 + (Math.random() - 0.5) * shake * 0.4 }, q);
    }
    path = next;
    shake *= 0.55;
  }
  return path;
}

function draw(
  ctx, w, h, dt, keyCount, mouse,
  color,   // 色 = #8fb8ff：雷のまわりの光の色
  zigzag,  // ぎざぎざ 0..600 = 260：大きいほど、激しく曲がる
  thick,   // 太さ 2..30 = 9：雷の太さ
  twigs,   // 枝 0..14 = 7：枝分かれの数
  stay,    // 残る秒 0.2..2.5 = 0.8：消えるまでの長さ
  night    // 暗さ 0..0.9 = 0.6：まわりの暗くなりかた。暗いほど、雷が目立つ
) {
  flashAge += dt;
  if (keyCount !== last) {
    last = keyCount;
    if (flashAge > 0.6) flashAge = 0;         // 連打しても、画面ぜんたいは激しく点滅させない（光に弱い人のため）
    bolts.push({ x: mouse.x, y: mouse.y, top: mouse.x + (Math.random() - 0.5) * 500, age: 0, shape: -1 });
    for (let i = 0; i < 46; i++) {            // 落ちた場所から飛び散る火花
      const angle = Math.PI + Math.random() * Math.PI, speed = 150 + Math.random() * 750;
      sparks.push({ x: mouse.x, y: mouse.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: 0.3 + Math.random() * 0.6 });
    }
  }
  ctx.lineJoin = ctx.lineCap = "round";
  const newest = bolts.length ? Math.max(1 - bolts[bolts.length - 1].age / stay, 0) : 0;
  for (const [paint, alpha] of [["#060a1c", night * Math.sqrt(newest)], ["#dfe9ff", Math.max(0.45 - flashAge * 3, 0)]]) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = "lighter";
  for (const b of bolts) {
    b.age += dt;
    const left = Math.max(1 - b.age / stay, 0);
    const shape = b.age < 0.06 ? 0 : b.age < 0.14 ? 1 : 2;   // はじめの一瞬だけ、形を変えてちらつかせる
    if (shape !== b.shape) {
      b.shape = shape;
      const trunk = crooked({ x: b.top, y: -20 }, { x: b.x, y: b.y }, zigzag);
      b.paths = [{ path: trunk, size: 1 }];
      for (let i = 0; i < Math.round(twigs); i++) {
        const from = trunk[Math.floor(trunk.length * (0.1 + Math.random() * 0.7))], side = Math.random() < 0.5 ? -1 : 1;
        b.paths.push({ path: crooked(from, { x: from.x + side * (60 + Math.random() * 220), y: from.y + 60 + Math.random() * 200 }, zigzag * 0.35), size: 0.4 });
      }
    }
    // 太くてうすい線から順に重ねると、光って見える
    for (const [wide, alpha, paint] of [[9, 0.07, color], [4.5, 0.16, color], [2, 0.5, color], [0.8, 1, "#ffffff"]]) {
      ctx.strokeStyle = paint;
      for (const { path, size } of b.paths) {
        ctx.globalAlpha = alpha * left * left * (size < 1 ? 0.7 : 1);
        ctx.lineWidth = thick * wide * size * (0.4 + left * 0.6);
        ctx.beginPath();
        for (const p of path) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
    const r = 60 + (1 - left) * 190, glow = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);   // 落ちた場所の光
    glow.addColorStop(0, "#ffffff");
    glow.addColorStop(0.3, color);
    glow.addColorStop(1, color + "00");   // 同じ色のまま、透明にする
    ctx.globalAlpha = left * left;
    ctx.fillStyle = glow;
    ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  for (const s of sparks) {
    s.age += dt;
    s.vy += 1500 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    ctx.globalAlpha = Math.max(1 - s.age / s.life, 0);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
    ctx.stroke();
  }
  for (let i = bolts.length - 1; i >= 0; i--) if (bolts[i].age > stay) bolts.splice(i, 1);
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].age > sparks[i].life) sparks.splice(i, 1);
}
