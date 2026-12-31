// 書き出しの確認に使うエフェクト（page.test.ts と page.mjs）。初めから入っている素材・JavaScript の箱1つのもの5つ・はじめの形・箱40種・箱を混ぜてつないだもの。
import type { Effect } from "../engine/effect";
import { boxOf, single, type Graph, type Kind } from "../engine/graph";
import { PARTS, partOf, showOf, starter, type Part } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { addPart, connect, setCode } from "../studio/editor/edit";
import burst from "./js/burst.js?raw";
import charge from "./js/charge.js?raw";
import crack from "./js/crack.js?raw";
import fireworks from "./js/fireworks.js?raw";
import impact from "./js/impact.js?raw";
import lightning from "./js/lightning.js?raw";

/** JavaScript の箱1つだけのもの。前にアプリに入れていた見本で、いまは確認にだけ使う */
const ofJs = (name: string, code: string, more: Partial<Effect> = {}): Effect => ({ id: "js:" + name, name, ...single(name, code.replace(/\r/g, "").trimEnd()), ...more });
export const JS: Effect[] = [ofJs("打ち上げ花火", fireworks), ofJs("落雷", lightning), ofJs("画面が割れる", crack), ofJs("ドン！", impact), ofJs("ためて放つ", charge, { show: { mode: "hold", out: 1.3 }, shot: 1.6 }), ofJs("画像のかけら", burst, { shot: 0.5 })];

export const named = (name: string, g: Graph, more: Partial<Effect> = {}): Effect => ({ id: "x", name, ...g, ...more });
function join(g: Graph, from: number, out: string, to: number, slot: string): Graph {
  const next = connect(g, { from, out, to, slot });
  if (typeof next === "string") throw new Error(next);
  return next;
}
const SCREEN = { ...single("", "").nodes[1]!, id: 90 };
const add = (g: Graph, p: Part) => addPart(g, p, { x: 0, y: 0 });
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
/** 自分の画像を受け取る JavaScript の箱を、ほかの箱につないだもの */
function pieces(): Effect {
  let g: Graph = { nodes: [SCREEN], wires: [] };
  const a = add(g, partOf("box:blankJs")!), b = add(setCode(a.next, a.id, burst.replace(/\r/g, "").trimEnd(), "js"), partOf("box:glow")!);
  g = join(join(b.next, a.id, "out", b.id, "picture"), b.id, "out", 90, "picture");
  return named("画像のかけらを光らせる", g, { shot: 0.5 });
}
export const ALL: Effect[] = [...SAMPLES, ...JS, named("はじめの形", starter()), mixed(), pieces(), ...PARTS.map((p) => named(p.name, showOf(p)))];
