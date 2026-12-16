// 叩くと、マウスの場所から画面にひびが入り、ガラスのかけらになって落ちる
const breaks = [];
let last = 0;

// ひびの入り方を決める。くもの巣のように、放射の線と輪で区切った1ますが、かけら1つになる
function shatter(x, y, size) {
  const rays = 15, rings = [0, 0.1, 0.24, 0.45, 0.72, 1];
  const angles = Array.from({ length: rays }, (_, i) => (i + Math.random() * 0.7) / rays * 6.283);
  const points = rings.map((r) => angles.map((a) => {
    const far = size * r * (0.78 + Math.random() * 0.44);
    return { x: x + Math.cos(a) * far, y: y + Math.sin(a) * far };
  }));
  const shards = [];
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < rays; i++) {
    const j = (i + 1) % rays, shape = [points[r][i], points[r][j], points[r + 1][j], points[r + 1][i]];
    const cx = shape.reduce((s, p) => s + p.x, 0) / 4, cy = shape.reduce((s, p) => s + p.y, 0) / 4;
    shards.push({
      shape: shape.map((p) => ({ x: p.x - cx, y: p.y - cy })), x: cx, y: cy, ring: r,
      wait: r * 0.035 + Math.random() * 0.4,                                  // 落ち始めるまでの秒
      vx: (cx - x) * (0.4 + Math.random()), vy: -Math.random() * 160, spin: (Math.random() - 0.5) * 5, flip: 2 + Math.random() * 5, light: Math.random(),
    });
  }
  return { shards, age: 0 };
}

function draw(
  ctx, w, h, dt, keyCount, mouse,
  color,   // 色 = #d9f3ff：ガラスの色
  size,    // 大きさ 80..700 = 330：割れる広さ
  hold,    // 割れて止まる秒 0..1.5 = 0.35：ひびが入ってから、落ち始めるまで
  weight,  // 重さ 200..3000 = 1500：大きいほど早く落ちる
  dark     // 穴の暗さ 0..1 = 0.75：割れたあとに見える穴の濃さ
) {
  if (keyCount !== last) {
    last = keyCount;
    breaks.push(shatter(mouse.x, mouse.y, size));
  }
  const trace = (s) => { ctx.beginPath(); for (const p of s.shape) ctx.lineTo(p.x, p.y); ctx.closePath(); };
  ctx.lineJoin = "round";
  for (const b of breaks) {
    b.age += dt;
    const spread = b.age / 0.09 * 5;                                          // ひびが外へ走る速さ
    const fade = Math.min(Math.max((2.3 - b.age) / 0.5, 0), 1);
    for (const s of b.shards) {                                               // 穴
      if (b.age < hold + s.wait) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = dark * fade;
      ctx.fillStyle = ctx.strokeStyle = "#04060a";
      ctx.lineWidth = 1.5;
      trace(s);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (const s of b.shards) {                                               // かけら
      if (s.ring > spread) continue;
      const t = Math.max(b.age - hold - s.wait, 0);
      const y = s.y + s.vy * t + weight * t * t / 2;
      if (y > h + size) continue;
      ctx.save();
      ctx.translate(s.x + s.vx * t, y);
      ctx.rotate(s.spin * t);
      ctx.scale(Math.cos(s.flip * t), 1);                                     // くるくる裏返る
      const shine = t ? 0.5 + 0.5 * Math.sin(s.light * 6 + s.flip * t * 2) : s.light;
      trace(s);
      ctx.globalAlpha = 0.08 + shine * 0.3;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 0.55;                                                 // 暗い線を下に敷くと、白い画面の上でも見える
      ctx.strokeStyle = "#0b1a24";
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }
  for (let i = breaks.length - 1; i >= 0; i--) if (breaks[i].age > 2.4) breaks.splice(i, 1);
}
