// 書き出しの確認に使うエフェクト（page.test.ts と page.mjs）。見本5つ・はじめの形・箱40種・箱を混ぜてつないだもの。
import type { Effect } from "../engine/effect";
import { boxOf, nodeOf, single, type Graph, type Kind } from "../engine/graph";
import { demoOf, PARTS, partOf, starter, type Part } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { addPart, connect, setCode } from "../studio/edit";

export const named = (name: string, g: Graph, more: Partial<Effect> = {}): Effect => ({ id: "x", name, ...g, ...more });
function join(g: Graph, from: number, out: string, to: number, slot: string): Graph {
  const next = connect(g, { from, out, to, slot });
  if (typeof next === "string") throw new Error(next);
  return next;
}
const SCREEN = { ...single("", "").nodes[1]!, id: 90 };
const add = (g: Graph, p: Part) => addPart(g, p, { x: 0, y: 0 });
/** 箱の見本を、画面につないだもの。絵を出さない箱は、数か色を、波紋につなぐ */
function shown(p: Part): Effect {
  let g = demoOf(p), last = 1;
  g = { ...g, nodes: [...g.nodes, SCREEN] };
  const out = (id: number) => boxOf(nodeOf(g, id)!).outputs[0]!;
  if (out(1).type !== "image") {
    const { next, id } = add(g, partOf("box:ripple")!);
    g = join(next, 1, out(1).name, id, out(1).type === "color" ? "tint" : "wide");
    last = id;
  }
  return named(p.name, join(g, last, out(last).name, 90, "picture"));
}
/** HLSL の数と色 → JavaScript、JavaScript の数と色 → HLSL と JavaScript の、どれも通るもの */
function mixed(): Effect {
  let g: Graph = { nodes: [SCREEN], wires: [] };
  const put = (id: string, code?: string, kind?: Kind) => {
    const made = add(g, partOf(id)!);
    g = code ? setCode(made.next, made.id, code, kind) : made.next;
    return made.id;
  };
  const wave = put("box:wave"), rainbow = put("box:rainbow"), text = put("box:letters"), glow = put("box:glow"), ripple = put("box:ripple"), blend = put("box:blend");
  const js = put("box:blankJs", `// 数と色を出す
function draw(
  time, keyCount,
  power   // 強さ 0..1 = 0.5：受け取る数
) {
  if (time > 0.3) return;
  return {
    big: power / 2 + time + keyCount / 10,  // 大きさ：だんだん大きくなる
    paint: \`hsl(\${Math.round(time * 600)} 90% 60%)\`  // 色 = #ff0000：変わっていく色
  };
}`, "js");
  const wires: [number, string, number, string][] = [
    [wave, "soft", rainbow, "place"], [wave, "soft", js, "power"], [rainbow, "out", text, "color"], [js, "big", text, "size"], [text, "out", glow, "picture"], [js, "big", glow, "size"],
    [js, "paint", ripple, "tint"], [glow, "out", blend, "front"], [ripple, "out", blend, "back"], [blend, boxOf(partOf("box:blend")!).outputs[0]!.name, 90, "picture"],
  ];
  for (const w of wires) g = join(g, ...w);
  return named("いろいろ混ぜたもの", g);
}
export const ALL: Effect[] = [...SAMPLES, named("はじめの形", starter()), mixed(), ...PARTS.map(shown)];
