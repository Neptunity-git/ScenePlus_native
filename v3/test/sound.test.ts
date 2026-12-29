// 音を使う箱（ADR 0055）と、絵を数にする箱・道具箱の分け方（ADR 0056）
import { expect, test } from "vitest";
import type { Effect } from "../engine/effect";
import { boxOf, GIVEN, liveWires, single, type Node } from "../engine/graph";
import { PARTS, partOf } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { toHtml } from "../engine/page";
import { faceShader, screenShader } from "../engine/shader";
import { demoSound, hearsOf, readsSound, usesSound } from "../engine/sound";
import { toUnity } from "../engine/unity";
import { CATS, groupOf, groupsOf, partsIn } from "../studio/editor/kinds";
import { readDraft } from "../studio/ask/draft";
import { GIVEN_TIPS } from "../studio/code/words";

const part = (id: string, n: number, values: Node["values"] = {}): Node => { const p = partOf("box:" + id)!; return { id: n, name: p.name, base: p.id, kind: p.kind, code: p.code, values, to: {}, x: 0, y: 0 }; };
/** 音の低い音で、図形の大きさが変わる */
const beat = (values: Node["values"] = {}): Effect => ({ id: "x", name: "拍子", nodes: [part("sound", 1, values), part("shape", 2), { ...single("", "").nodes[1]!, id: 3 }], wires: [{ from: 1, out: "low", to: 2, slot: "size" }, { from: 2, out: "out", to: 3, slot: "picture" }] });

test("音の箱は、マイクのつまみで、聞かせてほしい音が変わる", () => {
  expect(boxOf(partOf("box:sound")!).problem).toBe(null);
  expect(boxOf(partOf("box:sound")!).outputs.map((o) => [o.label, o.type])).toEqual([["大きさ", "number"], ["低い音", "number"], ["高い音", "number"]]);
  expect([hearsOf(beat()), hearsOf(beat({ mic: 1 })), hearsOf(beat({ mic: 0.5 }))]).toEqual([{ pc: true, mic: false }, { pc: false, mic: true }, { pc: true, mic: true }]);
  const wired = beat();
  expect(hearsOf({ ...wired, nodes: [...wired.nodes, part("wave", 4)], wires: [...wired.wires, { from: 4, out: "soft", to: 1, slot: "mic" }] }), "つまみに線がつながっていれば、両方").toEqual({ pc: true, mic: true });
  const loose = { ...wired, wires: wired.wires.slice(1) };
  expect(hearsOf(loose), "画面につながっていない箱のためには、聞かない").toEqual({ pc: false, mic: false });
  expect(hearsOf(loose, true), "作る画面では、つながる前でも、箱の絵に本物の音を出す").toEqual({ pc: true, mic: false });
});
test("音を使うのは、コードに書いてあるものだけ", () => {
  expect(PARTS.filter((p) => readsSound(p.code)).map((p) => p.name)).toEqual(["音"]);
  expect(SAMPLES.filter(usesSound)).toEqual([]);
  const js = (code: string): Effect => ({ id: "x", name: "x", ...single("x", code) });
  expect(hearsOf(js("function draw(ctx, soundMic) { ctx.fillRect(0, 0, soundMic.loud, 9); }"))).toEqual({ pc: false, mic: true });
  expect(hearsOf(js("function draw(ctx) { ctx.fillRect(0, 0, 9, 9); } // soundPc")), "コメントに書いただけ").toEqual({ pc: false, mic: false });
  for (const g of ["soundPc", "soundMic"]) expect([GIVEN.includes(g), !!GIVEN_TIPS[g]]).toEqual([true, true]);
});
test("見本の拍子は、いつも 0〜1 で、低い音と高い音が、かわるがわる鳴る", () => {
  for (let t = 0; t < 4; t += 0.013) for (const v of demoSound(t).pc) expect(v >= 0 && v <= 1).toBe(true);
  expect(demoSound(1).pc[1] > demoSound(1).pc[2] && demoSound(1.26).pc[2] > demoSound(1.26).pc[1]).toBe(true);
});
test("AI の下書きで、音の箱を「ずっと同じ数」とまちがえない", () => {
  expect(readDraft("// 箱: 音\n// 箱: 図形\n// つなぐ: 音.低い音 -> 図形.大きさ\n// つなぐ: 図形 -> 画面")!.notes).toEqual([]);
});
test("グラフには、音の記録を渡す。音を使わない箱には、渡さない", () => {
  const g = beat();
  expect(faceShader(g, g.nodes[0]!)).toContain("soundPcPast[a]");
  const wave = part("wave", 9);
  expect(faceShader({ ...g, nodes: [...g.nodes, wave] }, wave)).not.toContain("soundPcPast");
  expect(screenShader(g, liveWires(g)[1]!)).toContain("uniform vec3 soundPc;");
});
test("書き出した HTML には、使うときだけ、見本の拍子が入る。Unity では、鳴っていないことを伝える", () => {
  const html = (e: Effect) => { const r = toHtml(e); return "html" in r ? r.html : r.problem; };
  expect(html(beat())).toContain("音の見本。");
  expect(html(SAMPLES[0]!)).not.toContain("音の見本。");
  const u = toUnity(beat());
  expect("fixed" in u && u.fixed.some((f) => f.includes("soundPc"))).toBe(true);
});
test("絵を数にする箱の数は、触った跡から、どの箱の値にもつなげる", () => {
  const g: Effect = { id: "x", name: "x", nodes: [part("trace", 1), part("pick", 2), part("shape", 3), part("mosaic", 4), { ...single("", "").nodes[1]!, id: 5 }],
    wires: [{ from: 1, out: "out", to: 2, slot: "picture" }, { from: 2, out: "deep", to: 4, slot: boxOf(partOf("box:mosaic")!).inputs.find((a) => a.type === "number" && a.port)!.name }, { from: 3, out: "out", to: 4, slot: "picture" }, { from: 4, out: "out", to: 5, slot: "picture" }] };
  expect(liveWires(g).length).toBe(4);
  // 数は、画面の点ごとに計算する（場所 uv を渡す）ので、触った所だけ変わる
  expect(screenShader(g, g.wires[3]!)).toMatch(/lerp\(p4_\w+, q4_\w+, box2_deep\(uv\)\)/);
});

test("どちらの分け方でも、どの箱も、ちょうど1つの種類に入る（ADR 0056）", () => {
  for (const view of ["beginner", "pro"] as const) {
    const all = groupsOf(view).filter((c) => c !== "mine" && c !== "stuff").flatMap(partsIn);
    expect(all.map((p) => p.name).sort(), view).toEqual(PARTS.map((p) => p.name).sort());
    for (const p of PARTS) expect(partsIn(groupOf(p, view)), p.name).toContain(p);
  }
  expect(groupsOf("pro").map((c) => CATS[c][0])).toContain("ポストプロセッシング");
});
test("自分の箱は、もとにした箱と同じ種類。出すものが変わっていたら、形から決める", () => {
  const glow = partOf("box:glow")!, wave = partOf("box:wave")!, mine = { ...glow, id: "my-1", base: "box:glow" };
  expect([groupOf(mine, "pro"), groupOf(mine, "beginner"), groupOf({ ...mine, base: "" , id: "my-2" }, "pro")]).toEqual(["pro-post", "change", "pro-post"]);
  expect(groupOf({ ...wave, id: "my-3", base: "box:glow" }, "pro")).toBe("pro-math");
});
