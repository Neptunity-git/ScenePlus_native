import { expect, test } from "vitest";
import { liveWires, nodeOf, type Graph } from "../engine/graph";
import { PARTS, partOf, starter } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { readCode, readText, toCode, toWord } from "../studio/code/code";
import { addPart, connect, setCode, setNode } from "../studio/editor/edit";

const part = (name: string) => PARTS.find((p) => p.name === name)!;
const wires = (g: Graph) => liveWires(g).map((w) => `${nodeOf(g, w.from)!.name}.${w.out}>${nodeOf(g, w.to)!.name}.${w.slot}`).sort();
/** g の文字を change で書き換えて読む。読めなければ、まちがいを投げる */
function edit(g: Graph, change: (text: string) => string) {
  const { text, names } = toCode(g), r = readCode(change(text), g, names);
  if ("mistakes" in r) throw new Error(r.mistakes.map((m) => `${m.line}: ${m.text}`).join("\n"));
  return r.next;
}
const swap = (a: string, b: string) => (text: string) => { expect(text).toContain(a); return text.replace(a, b); };
/** まちがいのある文字を読んで、知らせる文を返す */
const wrong = (text: string, g: Graph = starter()) => {
  const r = readCode(text, g, toCode(g).names);
  return "mistakes" in r ? r.mistakes.map((m) => `${m.line}: ${m.text}`) : [];
};

test("箱とつながりを、コードにする", () => {
  expect(toCode(starter()).text).toBe(`const ゆらぎ = 箱.ゆらぎ({ 速さ: 0.2 });

const 虹の色 = 箱.虹の色({ 虹のどこか: ゆらぎ.くり返し, 白っぽさ: 0.1 });

const 波紋 = 箱.波紋({
  色: 虹の色,
  輪の数: 4,
  輪の太さ: 0.2,
  広がり: 1.2,
  速さ: 1,
});

画面(波紋);
`);
});
test("箱40種と見本は、コードにして読み直しても、同じもの", () => {
  for (const g of [starter(), ...SAMPLES]) expect(edit(g, (t) => t).nodes).toEqual(g.nodes);
  for (const p of PARTS) {
    const { next } = addPart(starter(), p, { x: 5, y: 900 }), back = edit(next, (t) => t);
    expect(new Set(back.nodes), p.name).toEqual(new Set(next.nodes));
    expect(wires(back), p.name).toEqual(wires(next));
  }
});
test("値を変える・つなぎ替える", () => {
  const g = edit(starter(), swap("輪の数: 4", "輪の数: 8"));
  expect([nodeOf(g, 3)!.values, nodeOf(g, 3)!.id]).toEqual([{ count: 8 }, 3]);
  const wired = edit(g, swap("輪の太さ: 0.2", "輪の太さ: lerp(0.1, 0.9, ゆらぎ.なめらか)"));
  expect(wires(wired)).toContain("ゆらぎ.soft>波紋.thick");
  expect([nodeOf(wired, 3)!.values.thick, nodeOf(wired, 3)!.to.thick]).toEqual([0.1, 0.9]);
  expect(toCode(wired).text).toContain("輪の太さ: lerp(0.1, 0.9, ゆらぎ.なめらか),");
  expect(wires(edit(wired, swap("lerp(0.1, 0.9, ゆらぎ.なめらか)", "0.5")))).toEqual(wires(g));
  expect(wires(edit(g, swap("画面(波紋)", "画面()")))).not.toContain("波紋.out>画面.picture");
});
test("箱を足す・消す。名前だけを変えても、同じ箱のまま", () => {
  const more = edit(starter(), swap("画面(波紋);", "const きらきら = 箱.万華鏡({ 絵: 波紋 });\n画面(きらきら);"));
  const added = more.nodes.find((n) => n.name === "きらきら")!;
  expect([added.id, added.base, wires(more).includes("きらきら.out>画面.picture")]).toEqual([5, "box:kaleido", true]);
  expect(more.nodes.every((a) => more.nodes.every((b) => a === b || Math.abs(a.x - b.x) >= 184 || Math.abs(a.y - b.y) > 60)), "重ならない").toBe(true);
  const marked = setNode(setCode(starter(), 3, partOf("box:ripple")!.code + "\n// 改造"), 3, { x: 77 });
  expect(toCode(marked).text).toContain("箱.波紋({  // 中身を改造した箱");
  const renamed = edit(marked, (t) => t.replaceAll("波紋 =", "わっか =").replace("画面(波紋)", "画面(わっか)"));
  expect([nodeOf(renamed, 3)!.name, nodeOf(renamed, 3)!.x, nodeOf(renamed, 3)!.code]).toEqual(["わっか", 77, nodeOf(marked, 3)!.code]);
  const less = edit(starter(), (t) => t.replace(/const 虹の色[\s\S]*?\}\);\n/, "").replace("色: 虹の色", '色: "#ff0000"'));
  expect([less.nodes.map((n) => n.name), wires(less)]).toEqual([["ゆらぎ", "波紋", "画面"], ["波紋.out>画面.picture"]]);
});
test("素材も、箱として使える。箱の上のコメントは残る", () => {
  const g = edit(starter(), swap("画面(波紋);", "// どかんと\n// 出す\nconst 音 = 箱.ドン_();\n// 仕上げ\n画面(音);".replace("ドン_", toWord("ひび割れ"))));
  const boom = g.nodes.find((n) => n.name === "音")!;
  expect([boom.kind, boom.base.startsWith("sample:"), boom.memo]).toEqual(["hlsl", true, "どかんと\n出す"]);
  expect(toCode(g).text).toContain("// どかんと\n// 出す\nconst 音 =");
  expect(toCode(edit(g, swap("輪の数: 4", "輪の数: 5"))).text.trimEnd().endsWith("// 仕上げ\n画面(音);")).toBe(true);
});
test("名前に空白や記号があっても、コードで書ける名前になる。もとの名前は変わらない", () => {
  const g = setNode(starter(), 3, { name: "波紋 2（大）" });
  expect(toCode(g).text).toContain("const 波紋_2_大 = 箱.波紋(");
  expect(nodeOf(edit(g, swap("輪の数: 4", "輪の数: 5")), 3)!.name).toBe("波紋 2（大）");
  expect(addPart(starter(), part("波紋"), { x: 0, y: 0 }).next.nodes.at(-1)!.name).toBe("波紋2");
  const own = setNode(starter(), 3, { base: "", name: "わたしの輪" });
  expect(nodeOf(edit(edit(own, (t) => t), swap("画面(わたしの輪)", "画面( わたしの輪 )")), 3)!.code).toBe(nodeOf(own, 3)!.code);
});
test("まちがいは、行と日本語で知らせる", () => {
  const base = toCode(starter()).text, bad = (a: string, b: string) => wrong(swap(a, b)(base));
  expect(bad("輪の数: 4,", "輪の数: 4")).toEqual(["7: 「4」の後ろに , が抜けています"]);
  expect(bad("輪の数: 4", "輪の数：4")).toEqual(["7: 「：」が全角です。半角の : にしてください"]);
  expect(bad("輪の数: 4", "輪の数: ４")).toEqual(["7: 数字が全角です。半角にしてください"]);
  expect(bad("輪の数: 4", "輪の数: 99")).toEqual(["7: 「輪の数」は 1〜12 の間にしてください"]);
  expect(bad("輪の数: 4", "輪のかず: 4")[0]).toContain("もしかして「輪の数」？");
  expect(bad("箱.波紋", "箱.万華京")[0]).toContain("もしかして「万華鏡」？");
  expect(bad("箱.波紋", "箱.ほげ")[0]).toContain("道具箱にある名前");
  expect(bad("色: 虹の色", "色: 虹の")[0]).toContain("もしかして「虹の色」？");
  expect(bad("色: 虹の色", "色: ゆらぎ")).toEqual(["6: 形が違います。「色」は ◆ 色、「ゆらぎ」は ● 数 です"]);
  expect(bad("速さ: 1", "速さ: ゆらぎ.なめらか")[0]).toContain("つなげません");
  expect(bad("画面(波紋)", "画面(虹の色)")).toEqual(["13: 画面に出せるのは、■ 絵 だけです"]);
  expect(bad("画面(波紋);", "")[0]).toContain("最後に「画面");
  expect(bad("const 波紋", "cosnt 波紋")[0]).toContain("5: 「cosnt」から始まる行は読めません");
  expect(bad('画面(波紋);', '画面(波紋);\nconst 波紋 = 箱.波紋();')[0]).toContain("2つあります");
  expect(wrong(base.replace("const ゆらぎ = 箱.ゆらぎ({ 速さ: 0.2 });", "") + "const ゆらぎ = 箱.ゆらぎ();")[0]).toContain("この箱より上に");
  for (let i = 0; i < base.length; i += 3) readText(base.slice(0, i)); // 書いている途中のどこで読んでも、止まらない
});
test("重い箱の重ねすぎと、書きかけの箱のコードで隠れた線", () => {
  const glow = (n: number) => Array.from({ length: n }, (_, i) => `const g${i} = 箱.光らせる({ 絵: ${i ? `g${i - 1}` : "波紋"} });`).join("\n") + `\n画面(g${n - 1});`;
  const base = toCode(starter()).text, heavy = wrong(base.replace("画面(波紋);", glow(5)));
  expect(heavy[0]).toContain("重なりすぎ");
  const g = connect(starter(), { from: 1, out: "soft", to: 3, slot: "thick" }) as Graph, broken = setCode(g, 3, nodeOf(g, 3)!.code.replace("float thick,", "float thic,"));
  expect(liveWires(broken).length).toBe(3);
  expect(edit(broken, swap("輪の数: 4", "輪の数: 5")).wires.length).toBe(4);
});
