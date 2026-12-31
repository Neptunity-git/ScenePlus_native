// エフェクトを、ブラウザで開ける HTML ファイル1つに書き出す（ADR 0011 判断3）。文字を組み立てるだけで、動かさない。
// 人が読んで続きを作れることを大事にする：変えて遊べる値と、自分で書いたコードを上に、動かすための決まり文句（page/ の中）を下に置く。
import { catchesOf, howOf, MODES, touchable, type Effect, type Mode } from "./effect";
import { boxOf, isPhoto, keeps, liveWires, nodeOf, onScreen, photoOf, returnsOf, screenOf, soloOf, stripComments, takesPhoto, toOf, typeOf, valueOf, type Arg, type Node } from "./graph";
import { PLACES } from "./keyplace";
import { SAMPLE_PHOTO } from "./photo";
import { KEY_MARK, missingKeys } from "./secrets";
import { COPY, NEAR, memoryShader, onlySample, readerShader, screenShader, VERTEX } from "./shader";
import memoryJs from "./page/memory.js?raw";
import mixedJs from "./page/mixed.js?raw";
import needKeyJs from "./page/needkey.js?raw";
import photoJs from "./page/photo.js?raw";
import pictureJs from "./page/picture.js?raw";
import runJs from "./page/run.js?raw";
import soloJs from "./page/solo.js?raw";
import cameraJs from "./page/camera.js?raw";
import soundJs from "./page/sound.js?raw";
import windowsJs from "./page/windows.js?raw";
import { readsCamera } from "./camera";
import { readsSound } from "./sound";
import { DEMO, LEDGES, ROUND, usesWindows } from "./windows";

const lf = (s: string) => s.replace(/\r/g, "").trimEnd();
const CAMERA = lf(cameraJs), PICTURES = lf(pictureJs);
const [MEMORY, MIXED, NEED_KEY, PHOTOS, RUN, SOLO, SOUND, WINDOWS] = [memoryJs, mixedJs, needKeyJs, photoJs, runJs, soloJs, soundJs, windowsJs].map(lf) as [string, string, string, string, string, string, string, string];
/** HTML の <script> の中に置いても、途中で終わらないようにする */
const inScript = (s: string) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const inShader = (s: string) => s.replace(/<\/(script)/gi, "< /$1").replace(/<!--/g, "< !--");
const inHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** コメントの中に置く、名前や説明。改行や、次の行に続く印（\）で、コメントからはみ出さないようにする */
export const oneLine = (s: string) => s.replace(/[\p{Cc}\u2028\u2029\\]+/gu, " ").trim();
const inComment = (s: string) => inHtml(oneLine(s)).replace(/--+/g, "―");

/** 終わり始めてから close() を待つ、いちばん長い秒（turn.ts と同じ） */
export const WAIT_CLOSE = 10;
/** 書き換えてよい表。値は、箱の値に戻せる（studio/export/pack.ts） */
export const VALUES = "値", HOW = "出し方";
const table = (name: string, rows: string[]) => `const ${name} = {\n${rows.join("\n")}\n};`;
/** 表の1行。値の中の < は、どこにあっても HTML の印と間違えられないようにする */
const row = (name: string, v: unknown, about: string) => `  ${name}: ${JSON.stringify(v).replace(/</g, "\\u003c")},  // ${oneLine(about)}`;
/** 表の中での、値の名前。箱が1つだけなら、コードの引数と同じ。q は、線をつないだ数が 1 のときの値 */
export const valueName = (n: Node, a: Arg, solo: boolean, q = false) => (solo ? a.name : `${q ? "q" : "p"}${n.id}_${a.name}`);

function valueRows(e: Effect, used: Node[], solo: boolean): string[] {
  const wires = liveWires(e);
  return used.flatMap((n) => {
    const rows = boxOf(n).inputs.filter((a) => a.type !== "image").flatMap((a) => {
      const wired = wires.some((w) => w.to === n.id && w.slot === a.name), about = `${a.type === "number" ? ` ${a.min}〜${a.max}` : ""}${a.tip && `：${a.tip}`}`;
      if (!wired) return [row(valueName(n, a, solo), valueOf(n, a), a.label + about)];
      if (a.type === "color") return [];
      return [row(valueName(n, a, solo), valueOf(n, a), `${a.label}（線の数が 0 のとき）${about}`), row(valueName(n, a, solo, true), toOf(n, a), `${a.label}（線の数が 1 のとき）${about}`)];
    });
    return rows.length && !solo ? [`  // ${oneLine(n.name)}`, ...rows] : rows;
  });
}
function howRows(e: Effect): string[] {
  const how = howOf(e, e.show), modes = (Object.keys(MODES) as Mode[]).filter((m) => m !== "self" || how.usesClose);
  return [
    row("mode", how.mode, modes.map((m) => `"${m}"＝${MODES[m]}`).join("、")),
    row("seconds", how.seconds, `"once" のとき、最後に叩いてから、消え始めるまでの秒`),
    ...(!how.usesEnd ? [] : how.usesClose ? [row("out", WAIT_CLOSE, "終わり始めてから、close() が呼ばれるのを待つ、いちばん長い秒")] : [row("out", how.outSeconds, "終わりの演出を見せる秒")]),
  ];
}
/** シェーダーの文を、読みやすくする。エラーの場所を箱の行に合わせる印を、箱の名前に替える */
const readable = (e: Effect, shader: string) => inShader(shader.replace(/^#line 1 (\d+)$/gm, (_, id: string) => (id === "0" ? "" : `\n// ───── 箱：${oneLine(nodeOf(e, Number(id))!.name)} ─────`)));

/** 叩いたキーの場所の表。使う箱があるときだけ、中身を入れる */
function placeTable(used: Node[]) {
  if (!used.some((n) => /\bkeyPlace\b/.test(stripComments(n.code)))) return "const キーの場所 = {};  // 叩いたキーの場所（keyPlace）を使う箱があるときだけ、ここに表が入る";
  const all = Object.entries(PLACES).map(([k, at]) => `${k}: [${at.join(", ")}]`), rows = Array.from({ length: Math.ceil(all.length / 6) }, (_, i) => `  ${all.slice(i * 6, i * 6 + 6).join(", ")},`);
  return `// ───── キーが、キーボードのどこにあるか。横と縦。左上が 0, 0、右下が 1, 1 ─────\nconst キーの場所 = {\n${rows.join("\n")}\n};`;
}
const maker = (name: string, code: string) => `const ${name} = () => {   // 出るたびに呼ぶ。覚えていたものを忘れて、最初から始まる\n${code}\nreturn draw;\n};`;
/** JavaScript の箱を動かす1行。線で届くものは、シェーダーから読み戻した数（届いた）か、ほかの JavaScript の箱が返した数（出た） */
function callOf(e: Effect, n: Node, solo: boolean) {
  const wires = liveWires(e).filter((w) => w.to === n.id), read = wires.filter((w) => nodeOf(e, w.from)!.kind !== "js");
  const args = boxOf(n).args.map((a) => {
    if (a.role === "given") return a.name === "ctx" ? "ctx" : /^window/.test(a.name) ? `足もと(今).${a.name}` : `今.${a.name}`;
    if (a.role === "photo") return `画像を渡す(${n.id}, ${boxOf(n).args.some((x) => x.name === "ctx") ? "ctx" : "null"})`;
    const w = wires.find((x) => x.slot === a.name), value = `${VALUES}.${valueName(n, a, solo)}`;
    if (!w) return value;
    const k = read.indexOf(w), got = k < 0 ? `出た.v${w.from}_${w.out}` : `届いた[${k}]`;
    return typeOf(e, w) === "color" ? `色の文字(${got})` : `間の数(${value}, ${VALUES}.${valueName(n, a, solo, true)}, ${k < 0 ? got : `${got}[0]`})`;
  });
  return { call: `draw(${args.join(", ")})`, read };
}

/** 箱1つを見せるページに書く、箱の紹介（ADR 0031） */
export type Card = { name: string; about: string; code: string };
const cardHtml = ({ name, about, code }: Card) => `
<!-- 箱の紹介。このコードは読むためのもの。動いているのは、上のほうにある同じコード -->
<style> #hint { bottom: 0; padding: 14px; background: #10242a; opacity: 1; } </style>
<main style="padding: 24px">
<h1>箱「${inHtml(oneLine(name))}」</h1>
<p>${inHtml(oneLine(about))}</p>
<pre style="margin: 0 0 80px; white-space: pre-wrap; line-height: 1.6">${inHtml(code)}</pre>
</main>
`;
const ABOUT = `<!-- ScenePlus+ で作ったエフェクト。
     ・ブラウザで開くと動く
     ・メモ帳で開いて、下の「変えて遊べる値」を書き換えて保存すると、変わる
     ・ScenePlus+ に入れると、箱に戻って続きを作れる -->`;
const aboutBox = (name: string) => `<!-- ScenePlus+ の箱「${inComment(name)}」を、動かして見せるページ。「見本用の」と付いた箱は、見せるために足したもの。
     ・ブラウザで開くと動く
     ・メモ帳で開いて、下の「変えて遊べる値」を書き換えて保存すると、変わる
     ・ScenePlus+ に入れると、道具箱に入って、自分のエフェクトに使える -->`;

/** card：箱1つを見せるページにするとき。戻り値：HTML か、書き出せない理由 */
export function toHtml(e: Effect, card?: Card): { html: string } | { problem: string } {
  const bad = e.nodes.find((n) => boxOf(n).problem) ?? e.nodes.find((n) => boxOf(n).args.some((a) => !/^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(a.name)));
  if (bad) return { problem: `箱「${bad.name}」のコードが、うまく読めません。直してから書き出してください` };
  const screen = screenOf(e), last = screen && liveWires(e).find((w) => w.to === screen.id);
  if (!last) return { problem: "「画面」に、■ 絵 がつながっていません。つないでから書き出してください" };

  const windows = usesWindows(e) ? WINDOWS.replace('"DEMO"', JSON.stringify(DEMO)).replaceAll("COUNT", String(LEDGES)).replaceAll("ROUND", String(ROUND)) : "";
  const photos = onScreen(e).filter(takesPhoto).map((n) => {
    const own = photoOf(n);
    return { id: n.id, name: n.name, js: n.kind === "js", url: isPhoto(own) ? own : SAMPLE_PHOTO };
  });
  const idsOf = (js: boolean) => photos.filter((p) => p.js === js).map((p) => p.id).join(", "), pictures = idsOf(true) ? [PICTURES.replace("PHOTOS", () => idsOf(true))] : [];
  const used = onScreen(e), solo = soloOf(e), touch = touchable(e), remembers = onScreen(e).some(keeps), shaders: string[] = [], parts: string[] = [
    `// ───── 変えて遊べる値。書き換えて保存し、ブラウザで開き直すと変わる ─────\n${table(VALUES, valueRows(e, used, !!solo))}`,
    `// ───── いつ出て、いつ消えるか ─────\n${table(HOW, howRows(e))}`,
  ];
  const shader = (id: string, about: string, text: string) => shaders.push(`<!-- ${about} -->\n<script type="x-shader" id="shader-${id}">${readable(e, onlySample(text))}\n</script>`);
  if (solo) parts.push(`// ───── エフェクトのコード。ScenePlus+ で書いたものと同じ ─────\n${maker("作る", solo.code)}`, SOLO.replace("CALL", () => callOf(e, solo, true).call), ...pictures, ...(windows ? [windows] : []));
  else {
    shader("screen", "箱のコードをつないだもの。GPU が、画面の点ごとに色を計算する", screenShader(e, last));
    const list = used.filter((n) => n.kind === "js" || keeps(n)).map((n) => {
      if (keeps(n)) {
        shader(String(n.id), `「${inComment(n.name)}」の、次の1コマを計算する`, memoryShader(e, n));
        return `  { 番号: ${n.id}, 覚える: true },  // ${oneLine(n.name)}`;
      }
      const { call, read } = callOf(e, n, false), gives = returnsOf(n).map((o) => `v${n.id}_${o.name}: ${JSON.stringify(o.first)}`);
      parts.push(`// ───── JavaScript の箱：${oneLine(n.name)} ─────\n${maker(`作る_${n.id}`, n.code)}`);
      if (read.length) shader(String(n.id), `「${inComment(n.name)}」に、線で届く数と色を計算する`, readerShader(e, read));
      return `  { 番号: ${n.id}, 絵: ${boxOf(n).outputs.some((o) => o.type === "image")}, 線の数: ${read.length}, 返す: {${gives.length ? ` ${gives.join(", ")} ` : ""}}, 作る: 作る_${n.id},\n    呼ぶ: (draw, ctx, 今, 届いた) => ${call} },`;
    });
    parts.push(`// ───── ${remembers ? "JavaScript の箱と、前のコマを覚える箱" : "JavaScript の箱"}の一覧。上から順に動かす ─────\nconst 箱の一覧 = [${list.length ? `\n${list.join("\n")}\n` : ""}];`, MIXED.replace("`VERTEX`", () => `\`${VERTEX}\``));
    parts.push(windows || "const ウィンドウのふち = () => ({}), ウィンドウの動き = ウィンドウのふち;  // ウィンドウの場所（windowTop）を使う箱があるときだけ、ここに見本のウィンドウが入る");
    parts.push(...pictures, idsOf(false) ? PHOTOS.replace("PHOTOS", () => idsOf(false)) : "const 画像 = {};  // 自分の画像を使う箱があるときだけ、ここで画像を読む");
    if (remembers) {
      shader("near", "覚えた絵の、どこに何かあるかの粗い地図を作る", NEAR);
      shader("copy", "覚えた絵を、ほかの箱がなめらかに読める形に写す", COPY);
      parts.push(MEMORY);
    }
  }
  parts.push(`const 触れる = ${touch};  // 触った所を覚える箱があるか。あるなら、出ている間は、なぞったり押したりして遊べる
const 受け取る = {${catchesOf(e).filter((c) => c.by !== "left").map((c) => ` ${c.by}: true`).join(",")} };  // エフェクトが使うもの。right：右クリック、middle：ホイールクリック、wheel：ホイールを回す`, placeTable(used), used.some((n) => readsSound(n.code)) ? SOUND : "const 音 = () => ({ loud: 0, low: 0, high: 0 });  // 音（soundPc・soundMic）を使う箱があるときだけ、ここに見本の拍子が入る", used.some((n) => readsCamera(n.code)) ? CAMERA : "const カメラの動き = (time, w, h) => ({ x: w / 2, y: h / 2, power: 0 });  // カメラ（cameraMove）を使う箱があるときだけ、ここに見本の動きが入る", RUN);
  const body = inScript(parts.join("\n\n")), needsKey = missingKeys(body + shaders.join()).length > 0;
  return { html: `<!DOCTYPE html>
${card ? aboutBox(card.name) : ABOUT}
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${inHtml(oneLine(card ? `箱「${card.name}」` : e.name))}</title>
<style>
  body { margin: 0; min-height: 100vh; background: #05070a; color: #ffffff; font-family: sans-serif; touch-action: ${touch && !card ? "none" : "manipulation"}; }  /* background が背景の色 */
  #screen { position: fixed; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }  /* ページの上に、透明な絵を重ねる */
  #hint { position: fixed; left: 0; right: 0; bottom: 24px; margin: 0; text-align: center; opacity: 0.7; pointer-events: none; }
  #problem { position: fixed; left: 0; right: 0; bottom: 0; margin: 0; padding: 12px 20px; background: #3a0a10; white-space: pre-wrap; }
</style>
</head>
<body>
<!-- ここに <h1>見出し</h1> などを書くと、エフェクトの下に出る -->

<canvas id="screen"></canvas>
<p id="hint">${card ? "キーを叩くか、画面をタップすると、見本が動きます" : "キーを叩くか、画面をタップしてください"}</p>
<script>
  // 書き間違えたときに、何行目がおかしいかを、ページの下に出す
  addEventListener("error", (e) => {
    const p = document.querySelector("#problem") ?? document.body.appendChild(document.createElement("p"));
    p.id = "problem";
    p.textContent = \`うまく動きません（このファイルの \${e.lineno} 行目）：\${e.message}\`;
  });
</script>

<script type="module">
${body}
</script>
${shaders.map((s) => `\n${s}\n`).join("")}${photos.map((p) => `\n<!-- 「${inComment(p.name)}」に入れた画像 -->\n<img id="photo-${p.id}" hidden alt="" src="${p.url}">\n`).join("")}${card ? cardHtml(card) : ""}${needsKey ? `\n<script>\n${NEED_KEY.replaceAll("KEY_MARK", KEY_MARK)}\n</script>\n` : ""}</body>
</html>
` };
}
