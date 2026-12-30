// ───── ここから下は、動かすための決まり文句。叩かれるのを待って、出ている間だけ、毎コマ 描く( ) を呼ぶ ─────
let 始まり = null, 終わり = null, 叩いた = 0;      // 時刻（ミリ秒）。null は「まだ」
let 回数 = 0, 前の秒 = 0, 閉じた = false;
const 押している = new Set(), 指す所 = [0.5, 0.5];  // 指す所は、左上が 0,0、右下が 1,1
let 叩いた所 = [0.5, 0.5];                          // 最後に叩いたキーの、キーボードの中での場所。数え方は、指す所と同じ
let 触り方 = 0;                                     // 0：触っていない、1：なぞっている、2：左ボタンを押している、3：右ボタン、4：ホイール
let 押した = 0, 押した時 = -1e9, 離した所 = null;    // 押したら、0.1秒は押し続けたことにする。右ボタンを離したら、動かすまで、なぞったことにしない
let 回した = 0, 回り = 0;                           // ホイールを回した目盛り（上が +。-10〜10）と、それをなめらかに追いかける数

const 叩く = (名前) => {
  const 今 = performance.now();
  document.querySelector("#hint")?.remove();
  if (始まり === null) {                            // 消えていたので、最初から
    始まり = 今;
    終わり = null;
    回数 = 前の秒 = 触り方 = 回した = 回り = 0;
    離した所 = null;
    閉じた = false;
    最初から();
  } else if (出し方.mode === "toggle" && 終わり === null) {
    終わり = 今;                                    // 消すために叩いた分は、数えない（出だしの動きが、もう一度始まってしまう）
    return;
  } else 終わり = null;                             // 終わりかけでも、叩けば続く
  押している.add(名前);
  叩いた = 今;
  叩いた所 = 名前 === "pointer" ? [...指す所] : キーの場所[名前] ?? [0.5, 0.5];   // 画面を押したときは、押した所
  回数++;
};
const 離す = (名前) => {
  押している.delete(名前);
  if (!押している.size && 出し方.mode === "hold" && 始まり !== null) 終わり ??= performance.now();
};
// ScenePlus+ の中で、HTML のまま動かしているときは、消えたことをアプリに知らせる
const 消す = () => { 始まり = null; canvas.style.visibility = "hidden"; if (parent !== window) close(); };

const 指す = (e) => { [指す所[0], 指す所[1]] = [e.clientX / innerWidth, e.clientY / innerHeight]; };
addEventListener("keydown", (e) => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) 叩く(e.code); });
addEventListener("keyup", (e) => 離す(e.code));
addEventListener("pointermove", (e) => {
  指す(e);
  触り方 ||= 1;
  if (離した所 && Math.hypot(指す所[0] - 離した所[0], 指す所[1] - 離した所[1]) > 0.02) 離した所 = null;
});
const 遊べる = () => 触れる && 始まり !== null && 終わり === null;
addEventListener("pointerdown", (e) => {
  指す(e);
  if (!遊べる()) return 叩く("pointer");            // 触って遊べるものが出ている間は、押しても「叩く」にしない
  if (![true, 受け取る.middle, 受け取る.right][e.button]) return;
  触り方 = 押した = [2, 4, 3][e.button];
  押した時 = performance.now();
  離した所 = null;
});
for (const 名前 of ["pointerup", "pointercancel"]) addEventListener(名前, () => {
  if (触り方 === 3) 離した所 = [...指す所];
  触り方 = Math.min(触り方, 1);
  離す("pointer");
});
// エフェクトが使うものは、ブラウザのメニューや、ページの送りにしない
addEventListener("contextmenu", (e) => { if (受け取る.right && 遊べる()) e.preventDefault(); });
addEventListener("mousedown", (e) => { if (e.button === 1 && 受け取る.middle && 遊べる()) e.preventDefault(); });
addEventListener("wheel", (e) => {
  if (!受け取る.wheel || 始まり === null) return;
  e.preventDefault();
  回した = Math.min(Math.max(回した + (e.wheelDeltaY ?? -e.deltaY * 1.2) / 120, -10), 10);
}, { passive: false });
document.documentElement.addEventListener("pointerleave", () => { 触り方 = 0; });   // 指を上げたとき・マウスが外へ出たとき
addEventListener("blur", () => [...押している].forEach(離す));

const コマ = () => {
  requestAnimationFrame(コマ);
  if (始まり === null) return;
  const 今 = performance.now();

  // いつ消えるか。終わりの演出（endTime）を使うものは、それが済むのを待ってから、0.4秒かけて薄くする
  if (出し方.mode === "once" && 今 - 叩いた >= 出し方.seconds * 1000) 終わり ??= 今;
  const endTime = 終わり === null ? 0 : Math.max((今 - 終わり) / 1000, 0);
  const 濃さ = Math.min(1, 1 - (endTime - (出し方.out ?? 0)) / 0.4);
  if (濃さ <= 0) return 消す();

  // 画面の大きさ。1280×720 が必ず全部入るように、1 の長さを決める。画面の形が違うと、w か h が大きくなる
  const 細かさ = Math.min(devicePixelRatio, 2), 幅 = Math.max(Math.round(innerWidth * 細かさ), 1), 高さ = Math.max(Math.round(innerHeight * 細かさ), 1);
  if (canvas.width !== 幅 || canvas.height !== 高さ) { canvas.width = 幅; canvas.height = 高さ; }
  const 倍率 = Math.min(幅 / 1280, 高さ / 720), w = 幅 / 倍率, h = 高さ / 倍率;

  const time = (今 - 始まり) / 1000, dt = Math.min(time - 前の秒, 0.1);
  前の秒 = time;
  回り += (回した - 回り) * (1 - Math.exp(-dt * 14));
  const touch = 今 - 押した時 < 100 ? 押した : 触り方 === 1 && 離した所 ? 0 : 触り方;
  canvas.style.visibility = "visible";
  try {
    描く({
      w, h, 倍率, time, dt, endTime,
      keyTime: (今 - 叩いた) / 1000, keyCount: 回数, keyHeld: 押している.size ? 1 : 0, keyPlace: { x: 叩いた所[0] * w, y: 叩いた所[1] * h },
      mouse: { x: 指す所[0] * w, y: 指す所[1] * h }, mouseWheel: 回り, soundPc: 音(time), soundMic: 音(time), cameraMove: カメラの動き(time, w, h), touch,
      close: () => { 閉じた = true; },
    }, 濃さ);
  } catch (e) {
    消す();
    throw e;
  }
  if (閉じた) 消す();
};
requestAnimationFrame(コマ);
