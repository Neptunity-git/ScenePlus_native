// ───── ウィンドウの見本。つかんで動かせる。左・上・右・下で書く。画面の左上が 0,0、右下が 1,1。先に書いたものほど手前 ─────
const ウィンドウ = "DEMO";
let 手前 = canvas;
ウィンドウ.forEach((窓) => {
  const 板 = 手前 = document.body.insertBefore(document.createElement("div"), 手前);
  const 置く = () => Object.assign(板.style, { left: `${窓[0] * 100}%`, top: `${窓[1] * 100}%`, width: `${(窓[2] - 窓[0]) * 100}%`, height: `${(窓[3] - 窓[1]) * 100}%` });
  板.style.cssText = `position: fixed; box-sizing: border-box; border: 1px solid #5b6b80; border-radius: 8px; background: linear-gradient(#33415a 28px, #1b2433 28px); cursor: grab; touch-action: none`;
  置く();
  板.addEventListener("pointerdown", (e) => {
    板.setPointerCapture(e.pointerId);
    if (始まり !== null && !触れる) e.stopPropagation();   // 出ている間につかんだだけなら、「叩く」にしない
  });
  板.addEventListener("pointermove", (e) => {
    if (!板.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();   // つかんでいる指で、上に積もったものを払わない
    触り方 = 0;
    const x = e.movementX / innerWidth, y = e.movementY / innerHeight;
    [窓[0], 窓[1], 窓[2], 窓[3]] = [窓[0] + x, 窓[1] + y, 窓[2] + x, 窓[3] + y];
    置く();
  });
});
/** 見えている上のふちを、左はし・右はし・高さ・何番目のウィンドウか、の4つずつの並びにする。手前のウィンドウに隠れた所は、切り取る */
const ウィンドウのふち = (w, h, 並び = ウィンドウ) => {
  const ふち = new Float32Array(COUNT * 4);
  let n = 0;
  並び.forEach(([左, 上, 右], i) => {
    if (上 <= 0 || 上 >= 1) return;
    let 見える = [[Math.max(左, 0), Math.min(右, 1)]];
    for (const [l, t, r, b] of 並び.slice(0, i)) if (t < 上 && b > 上) 見える = 見える.flatMap(([a, z]) => [[a, Math.min(z, l)], [Math.max(a, r), z]]).filter(([a, z]) => z > a);
    for (const [a, z] of 見える) {
      const x0 = (a * 2 - 1) * w + (a === 左 ? ROUND : 0), x1 = (z * 2 - 1) * w - (z === 右 ? ROUND : 0);
      if (x1 - x0 >= 0.02 && n < COUNT) ふち.set([x0, x1, (1 - 上 * 2) * h, i], n++ * 4);
    }
  });
  return { "windowLedge[0]": ふち, windowFloor: -h };
};

/** ウィンドウが、1/60 秒ごとにどれだけ動いたか。乗っているものを一緒に運び（windowRide）、急に動いたときに振り落とす（windowSpeed：前の速さと、その変わり方）。
 * 進み：前のコマから今のコマまでの、どこか（0〜1）。初め：叩いた直後か */
let 窓の動き = null;
const ウィンドウの動き = (w, h, 進み, 初め) => {
  if (初め || !窓の動き) 窓の動き = ウィンドウ.map((窓) => ({ 前のコマ: [...窓], 場所: [...窓], ならし: [0, 0], 速さ: [0, 0] }));
  const 今の窓 = ウィンドウ.map((窓, i) => 窓.map((v, k) => 間の数(窓の動き[i].前のコマ[k], v, 進み)));
  const 横 = (x) => Math.round(x * 2 * w * 180), 縦 = (y) => Math.ceil((1 - y) * 2 * h * 180 - 0.5);   // 覚える絵の点にそろえる。そろえないと、動くたびにぼける
  const 動いた = 今の窓.map((窓, i) => {
    const 前 = 窓の動き[i], 進んだ点 = [(窓[0] - 前.場所[0]) * 2 * w * 180, (前.場所[1] - 窓[1]) * 2 * h * 180];
    const ならし = 進んだ点.map((d, k) => 間の数(前.ならし[k], d, 0.35)), 速さ = ならし.map((v, k) => 間の数(前.速さ[k], v, 0.35));   // コマごとのむらを、急に動いたことにしないように、2回ならす
    const 運ぶ = [(横(窓[0]) - 横(前.場所[0])) / 180, (縦(窓[1]) - 縦(前.場所[1])) / 180, 0, 0], 勢い = [...前.速さ, 速さ[0] - 前.速さ[0], 速さ[1] - 前.速さ[1]];
    窓の動き[i] = { 前のコマ: 進み < 1 ? 前.前のコマ : [...ウィンドウ[i]], 場所: 窓, ならし, 速さ };
    return { 運ぶ, 勢い };
  });
  const 渡す = ウィンドウのふち(w, h, 今の窓), ふち = 渡す["windowLedge[0]"], ride = new Float32Array(COUNT * 4), speed = new Float32Array(COUNT * 4);
  for (let n = 0; n < COUNT && ふち[n * 4 + 1] > ふち[n * 4]; n++) {
    ride.set(動いた[ふち[n * 4 + 3]].運ぶ, n * 4);
    speed.set(動いた[ふち[n * 4 + 3]].勢い, n * 4);
  }
  return { ...渡す, "windowRide[0]": ride, "windowSpeed[0]": speed };
};

/** JavaScript の箱に渡す道具。数え方は、ctx で描く場所と同じ
 * windowTop(x, y)：真下にある、いちばん近い上のふち（無ければ、画面の下）まで、あと何点か。画面の下より下では、とても大きい数
 * windowMove(x, y)：その点がふちに立っているとき、そのウィンドウが、前のコマから動いた分。立っていなければ 0 */
let 立つコマ = null, 前の並び = null, 今の並び = null;
const 足もと = (今) => {
  const { w, h } = 今;
  if (立つコマ !== 今) {   // 1コマに1回だけ、場所を写す。出た直後は、動いていないことにする
    前の並び = 立つコマ && 今.time > 立つコマ.time ? 今の並び : null;
    今の並び = ウィンドウ.map((窓) => [...窓]);
    立つコマ = 今;
  }
  const 点で = (並び) => {
    const ふち = ウィンドウのふち(w / 720, h / 720, 並び)["windowLedge[0]"];
    return Array.from({ length: COUNT }, (_, i) => ふち.slice(i * 4, i * 4 + 4)).filter(([左, 右]) => 右 > 左).map(([左, 右, 上, 何番目]) => ({ 左: w / 2 + 左 * 360, 右: w / 2 + 右 * 360, 上: h / 2 - 上 * 360, 何番目 }));
  };
  const 今のふち = 点で(今の並び), 前のふち = 前の並び ? 点で(前の並び) : [];
  return {
    windowTop: (x, y) => Math.min(...[...今のふち.filter((f) => x > f.左 && x < f.右).map((f) => f.上), h].map((上) => (上 - y >= -2 ? 上 - y : 99 * 360))),
    windowMove(x, y) {
      const 立つ = 前のふち.find((f) => x > f.左 && x < f.右 && Math.abs(f.上 - y) <= 2);
      if (!立つ) return { x: 0, y: 0 };
      const 前 = 前の並び[立つ.何番目], 後 = 今の並び[立つ.何番目];
      return { x: (後[0] - 前[0]) * w, y: (後[1] - 前[1]) * h };
    },
  };
};
