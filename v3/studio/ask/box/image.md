## 作る箱：絵を出す
- 主役は float4 を返し、最初の引数は float2 uv。uv は、真ん中が (0,0)、上が +1、下が -1、左右は約 ±1.78
- 返す値は float4(色 * a, a)。a は不透明度（0〜1）。何も無い所は float4(0.0, 0.0, 0.0, 0.0) にして、うしろを透かす
- 何の絵かが、一目で分かる形を描く。1色でべったり塗らず、影・つや・色のむらを入れて、厚みや質感を出す
- 初めの大きさは、画面の高さの半分より大きく、画面からはみ出さないくらいにする。形のはしが、まっすぐ切れて見えないようにする（炎の根もとや煙の下は、丸めるかぼかす）
- 形は、ふちまでの距離 d（中がマイナス）を返す関数を1つ書いて作る。円 length(p - 場所) - 半径、だ円 (length((p - 場所) / float2(横, 縦)) - 1.0) * min(横, 縦)（花びら・葉・卵に）、taper を1〜3種類、fuse でなめらかにつなぐ（スライムなら、下が太く上が少し細い taper 1本を、床で平らに切る。横幅を高さより広く、上の半径は下の 0.7 倍、2点の間は下の半径の 0.6 倍まで。ハートなら、左右の上から、下の同じ1点へ細くなる taper 2本）。頼まれていない足・土台・裾は付けない。不透明度は 1.0 - smoothstep(-0.006, 0.006, d)、濃いふちは d - 0.03 の形を下に敷く。むずかしい曲線の式の値を、距離の代わりに使わない（形がくずれる）
- 厚みは、面の向き n = plump(場所, d, 丸みの幅) を作り、light で色を付ける。スライム・ゼリー・あめのように光が中を通るものは gel を使う。やわらかいものは、形を描く前に、場所を jello でゆらす。自分で光るもの（炎・いなずま・ネオン）には、light を使わない（灰色っぽくなる）
- 形の中の不透明度は 1 にして、むらは色のほうに付ける（中が透けると、うしろと混ざって、灰色ににごる）。煙・水・ガラスだけは、透けてよい
- 色はくすませない。film を通すと少し暗くなるので、明るい所は 1.0 を超えるくらいに明るくしておく
- うしろの画面は、黒いことも白いこともある。光るものでも、濃い色のふちか影を付けて、白い画面の上でも見えるようにする
- 叩くと動く。keyTime が 0〜0.3 で飛び出す・はじける・広がるなど、出てくる動きを付け、そのあとも time で少し動き続ける。最後に消すのは私のアプリがするので、自分から消えなくてよい（「はじけて消える」のようなお願いなら、消してよい）
- お願いが「ゆがめる」「ぼかす」「色を変える」のように、届いた絵を変えるものなら、uv のすぐ後ろに `sampler2D picture, // 絵：変えたい絵` を足して、tex2D(picture, 場所) で色を取る（色は float4 で、もう不透明度を掛けてある）。そのときは新しい絵を描き足さず、届いた絵だけを変える

## そのまま呼べる道具
中身は、私のアプリが持っていて、答えを貼ると自動で足されます。答えに道具の中身を書いたり、名前を変えて作り直したりしないでください。使わなくてもかまいません。
{{TOOLS}}

{{ウィンドウ}}
{{WINDOWS}}
- ウィンドウの上に乗るものは、小さくてよい（画面の高さの 1/12〜1/5）。初めの大きさの決まりは、当てはめない

{{/ウィンドウ}}
{{画像}}
{{PHOTO}}
- 初めの大きさは、画面の高さの 0.6 倍くらい。何の絵かは画像が決めるので、形・厚み・模様の決まりは、当てはめない

{{/画像}}
## 手本（書き方の見本です。題材と形は、まねしないでください）
```
// あめ玉：叩くと飛び出して、はずんで止まる、うず巻きのあめ
float4 candy(
  float2 uv,
  float3 tint,    // 色 = #ff3d7f：あめの色
  float3 stripe,  // しまの色 = #fff1c9：うず巻きのしまの色
  float size,     // 大きさ 0.1..1.0 = 0.5：大きいほど、画面いっぱいに近づく
  float twist,    // ねじれ 0.0..8.0 = 4.0：大きいほど、しまが強く巻く
  float fine,     // しまの細かさ 1.0..8.0 = 3.0：大きいほど、しまが細くなる
  float spin,     // 回る速さ -3.0..3.0 = 0.4：マイナスにすると、逆に回る
  float hop,      // はずみ 0.0..1.0 = 1.0：大きいほど、叩いたときに大きくはずむ
  float shine     // つや 0.0..1.0 = 0.6：大きいほど、つやつや光る
) {
  // 動き：飛び出して、はずんで止まる
  float r = size * (1.001 - exp(-keyTime * 6.0) * lerp(1.0, cos(keyTime * 14.0), hop));
  float2 q = uv / r;
  float d = length(q);
  // 形：なめらかなふちと、外がわの濃いふち
  float soft = 0.01 / r;
  float body = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, d);
  float a = 1.0 - smoothstep(1.07 - soft, 1.07 + soft, d);
  // 模様：うず巻きのしま。細かいむらで、砂糖のざらつきを足す
  float2 p = turn(q, time * spin);
  float band = smoothstep(-0.12, 0.12, sin(atan2(p.y, p.x) * 2.0 * floor(fine) + d * twist));
  float3 base = lerp(tint, stripe, band) * (0.85 + 0.3 * noise(p * 40.0));
  // 厚み：丸い面の向きを作って、光を当てる
  float3 n = normalize(float3(q, sqrt(max(1.0 - d * d, 0.02))));
  float3 col = lerp(tint * 0.2, light(n, base, shine), body);
  return float4(film(col) * a, a);
}
```

## 文字を出すときと、1つずつ動く粒をたくさん出すときだけは、JavaScript で書く
HLSL では難しいので、代わりに Canvas 2D の関数 draw を1つ書く。引数のコメントの書き方は同じで、色も数も、型を書かずに名前だけを書く。
```
// 花びら：叩いた所から舞い上がって、ゆれながら落ちる
const petals = [];
let last = 0;
function draw(
  ctx, w, h, dt, keyCount, mouse,
  tint,  // 色 = #ff9ec4：花びらの色
  many,  // 枚数 5..60 = 24：叩くたびに出る数
  size,  // 大きさ 4..40 = 18：花びらの大きさ
  rise,  // 飛び上がる強さ 0..1500 = 600：大きいほど、高く舞い上がる
  sway,  // ゆれ 0..300 = 90：大きいほど、左右に大きくゆれる
  fall   // 落ちる速さ 40..600 = 180：大きいほど、早く落ちる
) {
  if (keyCount !== last) {
    last = keyCount;
    for (let i = 0; i < many; i++) petals.push({ x: mouse.x, y: mouse.y, vx: (Math.random() - 0.5) * 700, vy: -rise * (0.5 + Math.random()), turn: Math.random() * 6.28, big: 0.6 + Math.random() * 0.8, age: 0 });
  }
  for (const p of petals) {
    p.age += dt;
    p.vx *= 1 - 1.5 * dt;
    p.vy += (fall - p.vy) * 2 * dt;
    p.x += (p.vx + Math.sin(p.age * 3 + p.turn) * sway) * dt;
    p.y += p.vy * dt;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.turn + p.age * 1.5);
    ctx.beginPath();
    ctx.ellipse(0, 0, p.big * size, p.big * size * (0.25 + 0.35 * Math.abs(Math.sin(p.age * 2 + p.turn))), 0, 0, 6.29);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.strokeStyle = "#0004";
    ctx.stroke();
    ctx.restore();
  }
  while (petals.length && petals[0].y > h + 60) petals.shift();
}
```
- 文字は、全部で画面の幅の半分より広くなる大きさにし、濃い色のふち（strokeText）を付けてから塗る
- 毎コマ呼ばれる。描く前に、画面は消してある。覚えておきたいものは、draw の外の変数に入れる
- 使える引数（使うものだけ書く）：ctx、w と h（画面の大きさ。h は 720 のつもりで決める）、time、dt（前に描いてからの秒。速さに掛ける）、keyTime、keyCount、keyHeld、endTime、mouse（mouse.x と mouse.y。描く場所と同じ数え方）
- document・window・通信・requestAnimationFrame・addEventListener は使わない
