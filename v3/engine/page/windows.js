// ───── ウィンドウの見本。つかんで動かせる。左・上・右・下で書く。画面の左上が 0,0、右下が 1,1。先に書いたものほど手前 ─────
const ウィンドウ = "DEMO";
let 手前 = canvas;
ウィンドウ.forEach((窓) => {
  const 板 = 手前 = document.body.insertBefore(document.createElement("div"), 手前);
  const 置く = () => Object.assign(板.style, { left: `${窓[0] * 100}%`, top: `${窓[1] * 100}%`, width: `${(窓[2] - 窓[0]) * 100}%`, height: `${(窓[3] - 窓[1]) * 100}%` });
  板.style.cssText = `position: fixed; box-sizing: border-box; border: 1px solid #5b6b80; border-radius: 8px; background: linear-gradient(#33415a 28px, #1b2433 28px); cursor: grab; touch-action: none`;
  置く();
  板.addEventListener("pointerdown", (e) => 板.setPointerCapture(e.pointerId));
  板.addEventListener("pointermove", (e) => {
    if (!板.hasPointerCapture(e.pointerId)) return;
    const x = e.movementX / innerWidth, y = e.movementY / innerHeight;
    [窓[0], 窓[1], 窓[2], 窓[3]] = [窓[0] + x, 窓[1] + y, 窓[2] + x, 窓[3] + y];
    置く();
  });
});
/** 見えている上のふちを、左はし・右はし・高さの並びにする。手前のウィンドウに隠れた所は、切り取る */
const ウィンドウのふち = (w, h) => {
  const ふち = new Float32Array(COUNT);
  let n = 0;
  ウィンドウ.forEach(([左, 上, 右], i) => {
    if (上 <= 0 || 上 >= 1) return;
    let 見える = [[Math.max(左, 0), Math.min(右, 1)]];
    for (const [l, t, r, b] of ウィンドウ.slice(0, i)) if (t < 上 && b > 上) 見える = 見える.flatMap(([a, z]) => [[a, Math.min(z, l)], [Math.max(a, r), z]]).filter(([a, z]) => z > a);
    for (const [a, z] of 見える) {
      const x0 = (a * 2 - 1) * w + (a === 左 ? ROUND : 0), x1 = (z * 2 - 1) * w - (z === 右 ? ROUND : 0);
      if (x1 - x0 >= 0.02 && n < COUNT / 3) ふち.set([x0, x1, (1 - 上 * 2) * h], n++ * 3);
    }
  });
  return { "windowLedge[0]": ふち, windowFloor: -h };
};
