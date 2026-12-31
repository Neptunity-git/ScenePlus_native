// 初めから入っている箱。コードは、使う人に見せて、変えてもらうものなので、そのまま1ファイルずつ置く。
// 口の名前・範囲・説明は、コードのコメントから読み取る（ADR 0010 判断3）。箱を足すときは、ファイルを1つ置いて、下の一覧に1行足す。
import { boxOf, single, type Graph, type Kind, type Node, type Value } from "../graph";
import { SAMPLES, stuffOf } from "../samples";
import blank from "./blank.hlsl?raw";
import blankJs from "./blankJs.js?raw";
import blend from "./blend.hlsl?raw";
import calc from "./calc.hlsl?raw";
import camera from "./camera.hlsl?raw";
import cameraMove from "./cameraMove.hlsl?raw";
import cameraTrace from "./cameraTrace.hlsl?raw";
import clouds from "./clouds.hlsl?raw";
import counter from "./counter.hlsl?raw";
import desktop from "./desktop.hlsl?raw";
import distort from "./distort.hlsl?raw";
import dots from "./dots.hlsl?raw";
import ending from "./ending.hlsl?raw";
import follow from "./follow.js?raw";
import gauge from "./gauge.js?raw";
import glow from "./glow.hlsl?raw";
import gradation from "./gradation.hlsl?raw";
import gray from "./gray.hlsl?raw";
import kaleido from "./kaleido.hlsl?raw";
import key from "./key.hlsl?raw";
import keySpot from "./keySpot.hlsl?raw";
import letters from "./letters.js?raw";
import mask from "./mask.hlsl?raw";
import mixColor from "./mixColor.hlsl?raw";
import mosaic from "./mosaic.hlsl?raw";
import move from "./move.hlsl?raw";
import nextColor from "./nextColor.hlsl?raw";
import outline from "./outline.hlsl?raw";
import paint from "./paint.hlsl?raw";
import photo from "./photo.hlsl?raw";
import pick from "./pick.hlsl?raw";
import pile from "./pile.hlsl?raw";
import pointer from "./pointer.hlsl?raw";
import pond from "./pond.hlsl?raw";
import push from "./push.hlsl?raw";
import rainbow from "./rainbow.hlsl?raw";
import range from "./range.hlsl?raw";
import rays from "./rays.hlsl?raw";
import ripple from "./ripple.hlsl?raw";
import sequence from "./sequence.hlsl?raw";
import shape from "./shape.hlsl?raw";
import shatter from "./shatter.hlsl?raw";
import sound from "./sound.hlsl?raw";
import split from "./split.hlsl?raw";
import spring from "./spring.js?raw";
import stripes from "./stripes.hlsl?raw";
import swirl from "./swirl.hlsl?raw";
import tile from "./tile.hlsl?raw";
import toKey from "./toKey.hlsl?raw";
import trace from "./trace.hlsl?raw";
import trail from "./trail.hlsl?raw";
import wave from "./wave.hlsl?raw";
import wheel from "./wheel.hlsl?raw";

export type Cat = "make" | "change" | "mix" | "number" | "color" | "own";
/** also：名前や説明には出てこない、さがすときに思いつきそうな言葉 / base・values：使う人が道具箱に入れた箱の、もとにした箱と、変えてある値 */
export type Part = { id: string; name: string; cat: Cat; kind: Kind; code: string; also: string; base?: string; values?: Record<string, Value>; /** 素材と、叩いた直後だけ見せ場のある箱：小さな絵にする時刻（叩いてからの秒） */ shot?: number };

const of = (cat: Cat, id: string, name: string, code: string, also = "", kind: Kind = "hlsl"): Part => ({ id: "box:" + id, name, cat, kind, code: code.replace(/\r/g, "").trimEnd(), also });
// 番号（box:…）は、しまったエフェクトの中に残る。あとから変えない
export const PARTS: Part[] = [
  of("make", "ripple", "波紋", ripple, "輪 水"),
  of("make", "dots", "光の粒", dots, "星空 雪 パーティクル"),
  of("make", "shape", "図形", shape, "星 丸"),
  of("make", "gradation", "グラデーション", gradation),
  of("make", "clouds", "もやもや", clouds, "霧 炎 オーラ ノイズ"),
  of("make", "rays", "集中線", rays, "漫画 スピード 放射"),
  of("make", "stripes", "しま模様", stripes, "ストライプ ボーダー 縞"),
  of("make", "letters", "文字", letters, "テキスト", "js"),
  of("make", "photo", "画像", photo, "写真 ロゴ イラスト ファイル 自分の PNG JPEG"),
  of("make", "desktop", "画面を撮る", desktop, "画面 デスクトップ スクリーン 取り込み キャプチャ 歪み ゆがめる"),
  of("make", "camera", "カメラ", camera, "映像 自分 顔 Web カメラ ウェブカメラ 鏡 ワイプ 実写 ビデオ"),
  { ...of("make", "cameraTrace", "動いた跡", cameraTrace, "手を振る 体 動き ジェスチャー Web カメラ 覚える"), shot: 1.4 },
  of("make", "trace", "触った跡", trace, "なぞる こする 指 マウス クリック 右クリック ホイール 霜 コケ 溶ける 覚える"),
  { ...of("make", "pile", "積もる", pile, "雪 花びら 落ち葉 ウィンドウ 窓 つもる 崩れる 払う 覚える"), shot: 1.4 },
  { ...of("make", "pond", "水面", pond, "波 水 雨 しずく ゆがむ なぞる マウス 覚える"), shot: 1.2 },
  of("change", "move", "動かす", move, "移動 回転 拡大 透明"),
  of("change", "toKey", "キーの所に出す", toKey, "場所 位置 キーボード 左 右 移動"),
  of("change", "distort", "ゆがみ", distort, "波"),
  of("change", "kaleido", "万華鏡", kaleido),
  of("change", "paint", "色をぬる", paint),
  of("change", "glow", "光らせる", glow, "ネオン グロー ぼかし ブルーム bloom glow"),
  of("change", "shatter", "砕ける", shatter, "割れる 壊れる"),
  of("change", "split", "色を分ける", split, "グリッチ 色収差 chromatic aberration"),
  of("change", "outline", "ふちと影", outline, "縁 枠 輪郭 シャドウ 立体"),
  of("change", "tile", "並べる", tile, "くり返し 敷きつめる パターン 模様"),
  of("change", "swirl", "渦", swirl, "ねじれ 回転 ブラックホール"),
  of("change", "mosaic", "モザイク", mosaic, "ドット絵 ピクセル レトロ"),
  of("change", "gray", "白黒", gray, "モノクロ 灰色 グレー"),
  of("mix", "blend", "重ねる", blend, "合成"),
  of("mix", "mask", "切りぬく", mask, "マスク mask アルファ"),
  of("mix", "push", "絵でゆがめる", push, "レンズ ディスプレイスメント displacement"),
  of("number", "key", "キー", key, "ランダム キーボード ボタン"),
  of("number", "keySpot", "キーの場所", keySpot, "キーボード 位置 左 右 どのキー"),
  of("number", "ending", "終わり", ending, "消える"),
  of("number", "wave", "ゆらぎ", wave, "時間 アニメ 点滅 波"),
  of("number", "pointer", "マウス", pointer, "カーソル"),
  of("number", "wheel", "ホイール", wheel, "マウス 回す スクロール 目盛り"),
  of("number", "sound", "音", sound, "音楽 マイク 声 ドラム ベース 拍子 ビート リズム オーディオ"),
  of("number", "cameraMove", "カメラの動き", cameraMove, "手を振る 体 ジェスチャー Web カメラ 反応 動いた所 場所"),
  of("number", "pick", "絵を数にする", pick, "触った跡 明るさ 濃さ 変換 サンプル 取り出す 場所ごと"),
  of("number", "calc", "計算", calc, "足し算 かけ算 逆 反転"),
  of("number", "sequence", "順番に進む", sequence, "時間 タイマー 遅れ 待つ アニメ"),
  of("number", "counter", "叩くたび次へ", counter, "回数 数える 切り替え 段階"),
  of("number", "range", "範囲を決める", range, "しきい値 区間"),
  of("number", "gauge", "連打ゲージ", gauge, "ためる パワー チャージ", "js"),
  of("number", "spring", "ばね", spring, "はずむ 弾む ゆれる バウンド 物理", "js"),
  of("number", "follow", "追いかける", follow, "カーソル 遅れ なめらか", "js"),
  of("color", "rainbow", "虹の色", rainbow, "レインボー カラフル"),
  of("color", "mixColor", "色をまぜる", mixColor),
  of("color", "trail", "色をたどる", trail, "グラデーション 3色"),
  of("color", "nextColor", "叩くたび次の色", nextColor, "切り替え 順番 カラー"),
  of("own", "blank", "からの箱（HLSL）", blank),
  of("own", "blankJs", "からの箱（JavaScript）", blankJs, "", "js"),
];
/** 初めから入っている素材を、箱として使うときの形。道具箱では「素材」に並ぶ */
export const MATERIALS: Part[] = SAMPLES.map((s) => ({ id: s.id, name: stuffOf(s).name, cat: "make", kind: stuffOf(s).kind, code: stuffOf(s).code, also: "素材 " + s.name, shot: s.shot }));
export const partOf = (id: string) => PARTS.find((p) => p.id === id);
/** もとにした箱のコード。元に戻すときに使う */
export function firstCodeOf(n: Pick<Node, "base">): { kind: Kind; code: string } | null {
  return partOf(n.base) ?? MATERIALS.find((m) => m.id === n.base) ?? null;
}

// ───── 道具箱の小さな絵：箱を1つだけ動かして見せるための、箱と線 ─────
/** 絵を受け取る箱に、見本として渡す箱（書いていなければ、図形・波紋の順） */
const FEED: Record<string, string[]> = { "box:kaleido": ["dots"], "box:pick": ["ripple"], "box:mask": ["gradation", "shape"], "box:push": ["ripple", "shape"], "box:split": ["letters"], "box:distort": ["ripple"], "box:swirl": ["stripes"], "box:gray": ["gradation"], "sample:frost": ["trace"], "sample:moss": ["trace"], "sample:forge": ["trace"], "sample:snow": ["pile"], "sample:petals": ["pile"], "sample:lake": ["pond", "desktop"], "sample:hole": ["desktop"], "sample:smash": ["desktop"] };
/** 初めの値のままでは違いが見えない箱の、見本用の値。move は、ゆらぎで動かす値 [名前, 0 のとき, 1 のとき] */
const TRY: Record<string, { values?: Record<string, Value>; move?: [string, number, number] }> = {
  "box:move": { values: { size: 0.8 }, move: ["x", -1, 1] }, "box:glow": { values: { size: 0.2 }, move: ["power", 0.5, 4] }, "box:shape": { move: ["turn", 0, 1] }, "box:gauge": { values: { up: 0.45, down: 0.15 } },
};
/** 見せたい箱は、いつも 1 番。asIs なら、見本用の値（TRY）を使わず、箱の値のまま見せる */
export function demoOf(p: Part, asIs = false): Graph {
  const g: Graph = { nodes: [], wires: [] };
  const add = (d: Part, values: Record<string, Value> = {}) => {
    const n: Node = { id: g.nodes.length + 1, name: d.name, base: d.base ?? d.id, kind: d.kind, code: d.code, values: { ...values }, to: {}, x: 0, y: 0 };
    g.nodes.push(n);
    return n;
  };
  const base = p.base || p.id, tried = asIs ? undefined : TRY[base], me = add(p, { ...tried?.values, ...p.values }), box = boxOf(p), type = box.outputs[0]?.type;
  const drive = (slot: string, out: string, from: number, to: number) => {
    g.wires.push({ from: add(partOf("box:wave")!, { speed: 0.4 }).id, out, to: 1, slot });
    me.values[slot] = from;
    me.to[slot] = to;
  };
  box.inputs.filter((a) => a.type === "image").forEach((a, i) => g.wires.push({ from: add(partOf("box:" + (FEED[base]?.[i] ?? ["shape", "ripple"][i % 2]))!).id, out: "out", to: 1, slot: a.name }));
  const move = tried?.move;
  if (move) drive(move[0], "soft", move[1], move[2]);
  // 受け取った数を変えるだけの箱は、動く数を渡さないと何も起きない
  const a = type && type !== "image" && !/\b(time|mouse\w*|key\w+|endTime|cameraMove)\b/.test(p.code) && box.inputs.find((x) => x.type === "number" && x.port);
  if (a) drive(a.name, type === "color" ? "saw" : "soft", a.min, a.max);
  return g;
}
/** 箱1つを、人に見せるための形（ADR 0031 判断1）。道具箱の小さな絵と同じつなぎ方の見本を、画面につなぐ。数は図形の大きさに、色は図形の色にして見せる */
export function showOf(p: Part): Graph {
  const { nodes, wires } = demoOf(p, true), out = boxOf(p).outputs[0], add = (n: Omit<Node, "id">) => nodes.push({ ...n, id: nodes.length + 1 });
  if (out && out.type !== "image") {
    const { name, kind, code } = partOf("box:shape")!, slot = out.type === "color" ? "tint" : "size";
    const id = add({ name, base: "box:shape", kind, code, values: out.type === "color" ? {} : { size: 0.2 }, to: out.type === "color" ? {} : { size: 1.2 }, x: 0, y: 0 });
    wires.push({ from: 1, out: out.name, to: id, slot });
  }
  const last = out?.type === "image" ? 1 : nodes.length;
  wires.push({ from: last, out: last === 1 ? out?.name ?? "" : "out", to: add(single("", "").nodes[1]!), slot: "picture" });
  return { nodes: nodes.map((n) => (n.id === 1 || n.kind === "screen" ? n : { ...n, name: `見本用の${n.name}` })), wires };
}
/** 「新しく作る」で、初めに置いてあるもの。つなぎ方が見て分かるように、3種類の線を1本ずつ入れる */
export function starter(): Graph {
  const node = (id: number, base: string, x: number, values: Record<string, Value> = {}): Node => {
    const { name, kind, code } = partOf(base)!;
    return { id, name, base, kind, code, values, to: {}, x, y: 0 };
  };
  return {
    nodes: [node(1, "box:wave", 0, { speed: 0.2 }), node(2, "box:rainbow", 228), node(3, "box:ripple", 456), { ...single("", "").nodes[1]!, id: 4, x: 684 }],
    wires: [{ from: 1, out: "saw", to: 2, slot: "place" }, { from: 2, out: "out", to: 3, slot: "tint" }, { from: 3, out: "out", to: 4, slot: "picture" }],
  };
}
