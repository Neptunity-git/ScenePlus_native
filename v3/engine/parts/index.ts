// 初めから入っている箱。コードは、使う人に見せて、変えてもらうものなので、そのまま1ファイルずつ置く。
// 口の名前・範囲・説明は、コードのコメントから読み取る（ADR 0010 判断3）。箱を足すときは、ファイルを1つ置いて、下の一覧に1行足す。
import { boxOf, single, type Graph, type Kind, type Node, type Value } from "../graph";
import { SAMPLES } from "../samples";
import blank from "./blank.hlsl?raw";
import blankJs from "./blankJs.js?raw";
import blend from "./blend.hlsl?raw";
import calc from "./calc.hlsl?raw";
import distort from "./distort.hlsl?raw";
import dots from "./dots.hlsl?raw";
import ending from "./ending.hlsl?raw";
import glow from "./glow.hlsl?raw";
import gradation from "./gradation.hlsl?raw";
import kaleido from "./kaleido.hlsl?raw";
import key from "./key.hlsl?raw";
import letters from "./letters.js?raw";
import mask from "./mask.hlsl?raw";
import mixColor from "./mixColor.hlsl?raw";
import move from "./move.hlsl?raw";
import paint from "./paint.hlsl?raw";
import pointer from "./pointer.hlsl?raw";
import push from "./push.hlsl?raw";
import rainbow from "./rainbow.hlsl?raw";
import ripple from "./ripple.hlsl?raw";
import shape from "./shape.hlsl?raw";
import shatter from "./shatter.hlsl?raw";
import split from "./split.hlsl?raw";
import wave from "./wave.hlsl?raw";

export type Cat = "make" | "change" | "mix" | "number" | "color" | "own";
/** also：名前や説明には出てこない、さがすときに思いつきそうな言葉 */
export type Part = { id: string; name: string; cat: Cat; kind: Kind; code: string; also: string };

const of = (cat: Cat, id: string, name: string, code: string, also = "", kind: Kind = "hlsl"): Part => ({ id: "box:" + id, name, cat, kind, code: code.replace(/\r/g, "").trimEnd(), also });
// 番号（box:…）は、しまったエフェクトの中に残る。あとから変えない
export const PARTS: Part[] = [
  of("make", "ripple", "波紋", ripple, "輪 水"),
  of("make", "dots", "光の粒", dots, "星空 雪 パーティクル"),
  of("make", "shape", "図形", shape, "星 丸"),
  of("make", "gradation", "グラデーション", gradation),
  of("make", "letters", "文字", letters, "テキスト", "js"),
  of("change", "move", "動かす", move, "移動 回転 拡大 透明"),
  of("change", "distort", "ゆがみ", distort, "波"),
  of("change", "kaleido", "万華鏡", kaleido),
  of("change", "paint", "色をぬる", paint),
  of("change", "glow", "光らせる", glow, "ネオン グロー ぼかし"),
  of("change", "shatter", "砕ける", shatter, "割れる 壊れる"),
  of("change", "split", "色を分ける", split, "グリッチ"),
  of("mix", "blend", "重ねる", blend, "合成"),
  of("mix", "mask", "切りぬく", mask, "マスク"),
  of("mix", "push", "絵でゆがめる", push, "レンズ"),
  of("number", "key", "キー", key, "ランダム キーボード ボタン"),
  of("number", "ending", "終わり", ending, "消える"),
  of("number", "wave", "ゆらぎ", wave, "時間 アニメ 点滅 波"),
  of("number", "pointer", "マウス", pointer, "カーソル"),
  of("number", "calc", "計算", calc, "足し算 かけ算 逆 反転"),
  of("color", "rainbow", "虹の色", rainbow, "レインボー カラフル"),
  of("color", "mixColor", "色をまぜる", mixColor),
  of("own", "blank", "からの箱（HLSL）", blank),
  of("own", "blankJs", "からの箱（JavaScript）", blankJs, "", "js"),
];
export const partOf = (id: string) => PARTS.find((p) => p.id === id);
/** もとにした箱のコード。元に戻すときに使う */
export function firstCodeOf(n: Node): { kind: Kind; code: string } | null {
  return partOf(n.base) ?? SAMPLES.find((s) => s.id === n.base)?.nodes[0] ?? null;
}

// ───── 道具箱の小さな絵：箱を1つだけ動かして見せるための、箱と線 ─────
/** 絵を受け取る箱に、見本として渡す箱（書いていなければ、図形・波紋の順） */
const FEED: Record<string, string[]> = { "box:kaleido": ["dots"], "box:mask": ["gradation", "shape"], "box:push": ["ripple", "shape"], "box:split": ["letters"], "box:distort": ["ripple"] };
/** 初めの値のままでは違いが見えない箱の、見本用の値。move は、ゆらぎで動かす値 [名前, 0 のとき, 1 のとき] */
const TRY: Record<string, { values?: Record<string, Value>; move: [string, number, number] }> = {
  "box:move": { values: { size: 0.8 }, move: ["x", -1, 1] }, "box:glow": { values: { size: 0.2 }, move: ["power", 0.5, 4] }, "box:shape": { move: ["turn", 0, 1] },
};
/** 見せたい箱は、いつも 1 番 */
export function demoOf(p: Part): Graph {
  const g: Graph = { nodes: [], wires: [] };
  const add = (id: string, values: Record<string, Value> = {}) => {
    const d = partOf(id)!, n: Node = { id: g.nodes.length + 1, name: d.name, base: id, kind: d.kind, code: d.code, values: { ...values }, to: {}, x: 0, y: 0 };
    g.nodes.push(n);
    return n;
  };
  const me = add(p.id, TRY[p.id]?.values), box = boxOf(p), type = box.outputs[0]?.type;
  const drive = (slot: string, out: string, from: number, to: number) => {
    g.wires.push({ from: add("box:wave", { speed: 0.4 }).id, out, to: 1, slot });
    me.values[slot] = from;
    me.to[slot] = to;
  };
  box.inputs.filter((a) => a.type === "image").forEach((a, i) => g.wires.push({ from: add("box:" + (FEED[p.id]?.[i] ?? ["shape", "ripple"][i % 2])).id, out: "out", to: 1, slot: a.name }));
  const move = TRY[p.id]?.move;
  if (move) drive(move[0], "soft", move[1], move[2]);
  // 受け取った数を変えるだけの箱は、動く数を渡さないと何も起きない
  const a = type && type !== "image" && !/\b(time|mouse|key\w+|endTime)\b/.test(p.code) && box.inputs.find((x) => x.type === "number" && x.port);
  if (a) drive(a.name, type === "color" ? "saw" : "soft", a.min, a.max);
  return g;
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
