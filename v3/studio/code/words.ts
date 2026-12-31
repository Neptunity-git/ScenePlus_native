// 箱のコードの補完に出す言葉と、その説明。どれも、HLSL・JavaScript にもとからある言葉（ADR 0009 の物差し3）。
// 1行に1つ：「書き方　説明」。書き方が ( で終わるものは、カッコの中から書き始められるように入れる。

export type Word = { label: string; args: string; tip: string };
const read = (s: string): Word[] => s.trim().split("\n").map((line) => {
  const [, label, args, tip] = line.trim().match(/^([\w.]+)(\(.*?\))?\s+(.+)$/)!;
  return { label: label!, args: args ?? "", tip: tip! };
});

/** 本体が渡すもの。HLSL ではそのまま使える。JavaScript では、draw の ( ) の中に書くと使える */
export const GIVEN_TIPS: Record<string, string> = {
  ctx: "絵を描く筆。ctx.fillRect( … ) のように使う",
  w: "画面の横の大きさ。1280 以上",
  h: "画面の縦の大きさ。720 以上",
  time: "動き始めてからの秒。動きは、これを使って作る",
  dt: "前に描いてからの秒。動く速さに掛けると、どの PC でも同じ速さになる",
  keyTime: "最後に叩いてからの秒。叩いた瞬間が 0",
  keyCount: "叩いた回数",
  keyHeld: "キーを押している間は 1、離すと 0",
  keyPlace: "最後に叩いたキーの、キーボードの中での場所。keyPlace.x が横、keyPlace.y が縦。数え方は mouse と同じ",
  mouse: "マウスの場所。mouse.x が横、mouse.y が縦",
  mouseWheel: "エフェクトが出てから、ホイールを回した目盛りの数。上へ回すと増え、下へ回すと減る。-10〜10",
  soundPc: "PC で鳴っている音。soundPc.loud が大きさ、soundPc.low が低い音（ドラムやベース）、soundPc.high が高い音。どれも 0〜1。HLSL では、soundPc.x・soundPc.y・soundPc.z",
  soundMic: "マイクの音。soundMic.loud が大きさ、soundMic.low が低い音、soundMic.high が高い音。どれも 0〜1。HLSL では、soundMic.x・soundMic.y・soundMic.z",
  cameraMove: "カメラの前で動いた所と、動きの大きさ。cameraMove.x が横、cameraMove.y が縦、数え方は mouse と同じ。cameraMove.power が動きの大きさで、0〜1。HLSL では、大きさは cameraMove.z",
  windowTop: "windowTop(x, y) は、その場所の真下にある、開いているウィンドウの上のふちまで、あと何点か。ウィンドウが無ければ、画面の下まで",
  windowMove: "windowMove(x, y) は、その場所がウィンドウの上のふちに立っているとき、そのウィンドウが前のコマから動いた分。.x が横、.y が縦。足すと、一緒に動く",
  myImage: "自分の画像。右の欄で選ぶ。ctx.drawImage(myImage, x, y, 幅, 高さ) で描く。もとの大きさは myImage.width と myImage.height",
  endTime: "終わり始めてからの秒。まだなら 0。終わりの動きを作るのに使う",
  close: "close() と呼ぶと、エフェクトが自分で終わる",
};
export const HLSL_GIVEN = ["time", "keyTime", "keyCount", "keyHeld", "keyPlace", "mouse", "mouseWheel", "soundPc", "soundMic", "cameraMove", "endTime"];

export const HLSL_FUNCTIONS = read(`
  sin(x)                 波のように -1〜1 を行ったり来たりする。6.28 で1周
  cos(x)                 sin と同じ波で、1 から始まる。sin と組にすると円を描く
  tan(x)                 sin ÷ cos
  asin(x)                sin の逆
  acos(x)                cos の逆
  atan2(y, x)            真ん中から見た向き。-3.14〜3.14
  length(p)              真ん中 (0, 0) からの遠さ
  distance(a, b)         2つの点の遠さ
  normalize(p)           向きはそのままで、長さを 1 にする
  dot(a, b)              同じ向きなら大きく、直角なら 0
  cross(a, b)            2つの向きの、どちらとも直角な向き
  reflect(v, n)          面に当たって、はね返った向き
  smoothstep(a, b, x)    x が a から b へ進む間に、0 から 1 へなめらかに変わる。ふちをぼかすのに使う
  step(a, x)             x が a より小さいと 0、a 以上なら 1。くっきり分ける
  lerp(a, b, t)          t が 0 なら a、1 なら b。間は混ざる
  saturate(x)            0 より小さければ 0、1 より大きければ 1 にする
  clamp(x, a, b)         a〜b の間に収める
  frac(x)                小数のところだけ。0〜1 をくり返すので、模様を並べるのに使う
  floor(x)               小数を切り捨てる
  ceil(x)                小数を切り上げる
  round(x)               四捨五入する
  fmod(x, y)             x を y で割った余り
  abs(x)                 マイナスを取る
  sign(x)                プラスなら 1、マイナスなら -1
  min(a, b)              小さいほう
  max(a, b)              大きいほう
  pow(x, y)              x を y 回かける。0〜1 の値の、明るさの差を強くするのに使う
  exp(x)                 exp(-x) の形で、だんだん 0 に近づく動きを作る
  log(x)                 exp の逆
  sqrt(x)                2回かけると x になる数
  mul(m, v)              行列を掛ける。回すときに使う
  tex2D(picture, uv)     つないだ絵の、その場所の色を取る
  windowTop(uv)          真下にある、開いているウィンドウの上のふちまでの遠さ。ウィンドウが無ければ、画面の下まで
`);
export const HLSL_TYPES = read(`
  float     小数。1 は 1.0 と書く
  float2    小数2つ。場所（x, y）に使う
  float3    小数3つ。色（r, g, b）に使う
  float4    小数4つ。色と、不透明さ（r, g, b, a）に使う
  int       整数。くり返しの回数に使う
  bool      true か false
`);

export const CTX = read(`
  fillStyle                         塗る色。ctx.fillStyle = "#14fac8"; のように書く
  strokeStyle                       線の色
  lineWidth                         線の太さ
  lineCap                           線のはしの形。"round" で丸くなる
  lineJoin                          線の角の形。"round" で丸くなる
  globalAlpha                       これから描くものの濃さ。0〜1
  globalCompositeOperation          重ね方。"lighter" で、重なったところが明るく光る
  shadowBlur                        にじむ光の広さ。shadowColor と組で使う
  shadowColor                       にじむ光の色
  filter                            ぼかしなど。"blur(8px)" のように書く
  font                              文字の大きさと種類。"bold 80px sans-serif" のように書く
  textAlign                         文字の横のそろえ方。"center" で真ん中
  textBaseline                      文字の縦のそろえ方。"middle" で真ん中
  fillRect(x, y, w, h)              四角を塗る。x, y は左上
  strokeRect(x, y, w, h)            四角の線を引く
  clearRect(x, y, w, h)             四角の中を透明にする
  beginPath()                       新しい形を描き始める。形ごとに、初めに呼ぶ
  moveTo(x, y)                      線を引かずに、筆を動かす
  lineTo(x, y)                      前の場所から、まっすぐな線を足す
  arc(x, y, r, 0, Math.PI * 2)      丸を足す。x, y は真ん中、r は半径
  ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)  だ円を足す
  rect(x, y, w, h)                  四角を足す
  roundRect(x, y, w, h, r)          角の丸い四角を足す
  quadraticCurveTo(cx, cy, x, y)    曲がった線を足す。cx, cy のほうへ引っぱられる
  bezierCurveTo(ax, ay, bx, by, x, y)  S の字のように曲がる線を足す
  closePath()                       初めの点に戻って、形を閉じる
  fill()                            形の中を塗る
  stroke()                          形の線を引く
  clip()                            これから描くものを、形の中だけにする
  fillText(text, x, y)              文字を書く
  strokeText(text, x, y)            文字のふちを書く
  measureText(text)                 文字の幅を測る。.width で取り出す
  save()                            いまの筆の設定と向きを覚える
  restore()                         save で覚えたところに戻す
  translate(x, y)                   これから描く場所をずらす
  rotate(angle)                     これから描くものを回す。6.28 で1周
  scale(x, y)                       これから描くものの大きさを変える
  setLineDash([10, 10])             点線にする。線の長さと、すき間の長さ
  createLinearGradient(x0, y0, x1, y1)  まっすぐ変わるグラデーションを作る
  createRadialGradient(x, y, 0, x, y, r)  真ん中から変わるグラデーションを作る
  drawImage(image, x, y)            絵を貼る
`);
export const MATH = read(`
  PI              円周率。Math.PI * 2 で1周
  sin(x)          波のように -1〜1 を行ったり来たりする
  cos(x)          sin と同じ波で、1 から始まる。sin と組にすると円を描く
  tan(x)          sin ÷ cos
  atan2(y, x)     真ん中から見た向き
  random()        0〜1 の、でたらめな数
  abs(x)          マイナスを取る
  min(a, b)       小さいほう
  max(a, b)       大きいほう
  floor(x)        小数を切り捨てる
  ceil(x)         小数を切り上げる
  round(x)        四捨五入する
  hypot(x, y)     真ん中からの遠さ
  pow(x, y)       x を y 回かける
  sqrt(x)         2回かけると x になる数
  exp(x)          exp(-x) の形で、だんだん 0 に近づく動きを作る
  sign(x)         プラスなら 1、マイナスなら -1
`);
/** 並び（配列）で使えるもの */
export const LIST = read(`
  length              いくつ入っているか
  push(x)             終わりに1つ足す
  pop()               終わりの1つを取り出す
  shift()             初めの1つを取り出す
  splice(i, 1)        i 番目を取りのぞく
  slice(0, 10)        一部を写し取る
  forEach((x) => {})  1つずつ順に、同じことをする
  map((x) => x)       1つずつ変えた、新しい並びを作る
  filter((x) => true) 残したいものだけの、新しい並びを作る
`);

/** まとまりで入れるもの。$ は、入れたあとにカーソルが来るところ */
export const JS_SNIPPETS: { label: string; code: string; tip: string }[] = [
  { label: "for", code: "for (let i = 0; i < 10; i++) {\n  $\n}", tip: "10回くり返す。i は 0 から 9 まで増える" },
  { label: "for of", code: "for (const x of list) {\n  $\n}", tip: "並びの中身を、1つずつ取り出してくり返す" },
  { label: "if", code: "if ($) {\n  \n}", tip: "( ) の中が正しいときだけ、{ } の中をする" },
  { label: "if else", code: "if ($) {\n  \n} else {\n  \n}", tip: "正しいときと、そうでないときで分ける" },
  { label: "function", code: "function name($) {\n  \n}", tip: "ひとまとまりの手順に、名前を付ける" },
  { label: "const", code: "const $", tip: "値に名前を付ける。あとから変えない" },
  { label: "let", code: "let $", tip: "値に名前を付ける。あとから変えられる" },
  { label: "return", code: "return $", tip: "ここで終わる。値を書くと、それを返す" },
  { label: "return { }", code: "return {\n  power$  // 強さ：ここに説明\n};", tip: "数や色を、箱の出口から出す。draw のいちばん終わりに書く。名前の後ろのコメントに「色 = #14fac8：説明」と書くと、色の出口になる" },
  { label: "Math", code: "Math.$", tip: "計算の道具。Math.sin( … ) など" },
  { label: "Array.from", code: "Array.from({ length: 10 }, (_, i) => $)", tip: "10個の並びを作る。i は 0 から 9 まで" },
];
export const HLSL_SNIPPETS: typeof JS_SNIPPETS = [
  { label: "for", code: "for (int i = 0; i < 10; i++) {\n  $\n}", tip: "10回くり返す。小数と計算するときは float(i) と書く" },
  { label: "if", code: "if ($) {\n  \n}", tip: "( ) の中が正しいときだけ、{ } の中をする" },
  { label: "if else", code: "if ($) {\n  \n} else {\n  \n}", tip: "正しいときと、そうでないときで分ける" },
  { label: "return", code: "return $", tip: "この点の答えを返す。絵なら float4、数なら float、色なら float3" },
];
