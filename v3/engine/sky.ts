// 作ったものを、ワールドを囲む背景（空。Unity のスカイボックス）として見せる（ADR 0035）。文字を組み立てるだけで、描かない。
// 平らな絵は、見回した向きを「画面の場所」に直して描く。向きの道具（skyDir など）を使っているところは、中身を差し替えて、本当に見回した向きで描く。
import { boxOf, liveWires, onScreen, screenOf, stripComments, valueOf, type Graph, type Node } from "./graph";

/** level：地平線（真横）を、画面のどの高さにするか / size：真横を向いたときの、画面の真ん中からの遠さ。大きいほど、模様が細かく見える / every：何秒ごとに、もう一度叩いたことにするか。0 なら、叩かない（叩いたときの動きが終わったあとを、ずっと見せる） */
export type Sky = { level: number; size: number; every: number };
/** 叩かないとき、叩いてから何秒たったことにして始めるか */
export const SKY_SINCE = 20;
/** 稲妻や紙吹雪のように、叩いた瞬間だけ見えるもののための間隔（秒） */
export const SKY_EVERY = 4;

/** 平らな絵のときの中身 → 見回すときの中身。左は studio/ask/material/tools.hlsl と同じ文。最後の1つは、前の city（2026-12-22 まで）を使った素材のため */
const SWAPS: [string, string][] = [
  ["return normalize(float3(p.x, p.y - down, 1.7));", "return SP_Dir(p);"],
  ["return normalize(float3(p - float2(0.0, down), 1.7));", "return SP_Front(p, 1.0);"],
  ["return r.xy / max(r.z, 0.2) * 1.7 + float2(0.0, down);", "return SP_Place(r);"],
  ["return float3(0.0, high, ahead);", "return float3(0.0, high, ahead * SP_Ride);"],
  ["skyDir(p + float2(0.25, 0.0), ", "skyDir(p, "],
  ["skySun(at.xy + float2(0.25, 0.0), ", "skySun(at.xy, "],
  ["float3 o = float3(0.0, 0.5 + 0.8 * tall, t * 0.15), r = normalize(float3(p.x + 0.25, p.y - 0.20 * tall, 1.7));", "float3 o = float3(0.0, 0.5 + 0.8 * tall, t * 0.15 * SP_Ride), r = SP_Dir(p);"],
];
const swap = (code: string) => SWAPS.reduce((s, [flat, round]) => s.replaceAll(flat, round), code);
/** 箱のコードを、背景用に差し替える */
export const roundOf = <G extends Graph>(g: G): G => ({ ...g, nodes: g.nodes.map((n) => (n.kind === "hlsl" ? { ...n, code: swap(n.code.replace(/\r/g, "")) } : n)) });

/** 差し替えた中身が使う計算。HLSL でも GLSL でも通る書き方にする。前と後ろの半分ずつを、丸いレンズのように平らに写す（つなぎ目は、鏡のように続く） */
export const skyMath = (hlsl: boolean) => `${["float3 SP_At", "float SP_Size", "float SP_Level", "float SP_Ride"].map((s) => `${hlsl ? "static " : ""}${s};`).join("\n")}
float2 SP_Place(float3 d) { return d.xy / (1.0 + abs(d.z)) * SP_Size + float2(0.0, SP_Level); }
float3 SP_Front(float2 p, float side)
{
  float2 q = (p - float2(0.0, SP_Level)) / SP_Size;
  float k = 2.0 / (1.0 + dot(q, q));
  return float3(q * k, (k - 1.0) * side);
}
float3 SP_Dir(float2 p) { return SP_Front(p, SP_At.z < 0.0 ? -1.0 : 1.0); }`;

/** 「0.2 * tall」のような、数とつまみの掛け算だけを読む。読めなければ null */
function valueIn(n: Node, text: string): number | null {
  const all = text.split("*").map((s) => {
    const a = boxOf(n).inputs.find((x) => x.name === s.trim() && x.type === "number");
    return a ? Number(valueOf(n, a)) : /^\s*-?\d+(\.\d*)?\s*$/.test(s) ? Number(s) : NaN;
  });
  const x = all.reduce((a, b) => a * b, 1);
  return Number.isFinite(x) ? x : null;
}
/** 主役の関数の中で name( … ) を呼んでいるところの、at 番目の引数 */
function argOf(code: string, name: string, at: number): string | null {
  const i = code.search(new RegExp(`\\b${name}\\s*\\(`));
  if (i < 0) return null;
  const args = [""];
  for (let k = code.indexOf("(", i) + 1, deep = 0; k < code.length; k++) {
    const c = code[k]!;
    if (c === ")" && !deep) return args[at] ?? null;
    deep += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (c === "," && !deep) args.push("");
    else args[args.length - 1] += c;
  }
  return null;
}
/** 地平線の高さ。「水平線の高さ」のようなつまみ → sea・land・clouds・city を呼んでいるところの順にさがす */
function levelOf(n: Node): number | null {
  const box = boxOf(n), knob = box.inputs.find((a) => a.type === "number" && /(?:水|地)平線/.test(a.label) && !/色|明る|太|ぼ|光/.test(a.label));
  if (knob) return Number(valueOf(n, knob));
  const plain = stripComments(n.code), main = plain.slice(Math.max(plain.search(new RegExp(`\\b${box.fn}\\s*\\(`)), 0));
  const flat = argOf(main, "sea", 1) ?? argOf(main, "land", 1) ?? argOf(main, "clouds", 1) ?? argOf(main, "skyColor", 1), tall = argOf(main, "city", 4) ?? argOf(main, "cityAt", 1), low = flat === null ? null : valueIn(n, flat), high = tall === null ? null : valueIn(n, tall);
  return low ?? (high === null ? null : 0.2 * high);
}
/** 見回した向きで描ける道具を使っているか */
export const looksAround = (g: Graph) => onScreen(g).some((n) => n.kind === "hlsl" && swap(n.code.replace(/\r/g, "")) !== n.code.replace(/\r/g, ""));
/** 目の場所が前へ進む道具を使っているか */
export const rides = (g: Graph) => onScreen(g).some((n) => /\bskyEye\s*\(/.test(n.code) || n.code.includes("t * 0.15), r = normalize("));
/** 初めからある素材のうち、叩いた瞬間だけ見えるもの。叩いたことにしないと、真っ黒になる */
const ONCE = ["sample:thunder", "sample:confetti"];
/** 背景にするときの、初めの置き方 */
export function skyOf(g: Graph): Sky {
  const screen = screenOf(g), last = screen && liveWires(g).find((w) => w.to === screen.id), nodes = onScreen(g).filter((n) => n.kind === "hlsl");
  const levels = nodes.sort((a, b) => Number(b.id === last?.from) - Number(a.id === last?.from)).map(levelOf).filter((x) => x !== null);
  return { level: Math.min(Math.max(levels[0] ?? 0, -1), 1), size: looksAround(g) ? 3.4 : 2, every: nodes.some((n) => ONCE.includes(n.base)) ? SKY_EVERY : 0 };
}
