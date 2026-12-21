// 素材1つを、生成AI に頼む文と、答えの読み取り（ADR 0034 判断5・8）
import { expect, test } from "vitest";
import { boxOf, nodeOf, single } from "../engine/graph";
import { PARTS } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { mendCode, MENDS } from "../engine/shader";
import { toUnity } from "../engine/unity";
import { setValue } from "../studio/edit";
import example from "../studio/material/example.hlsl?raw";
import { askChangeText, askNewText, bake, finishCode, isMaterial, materialOf, readMaterial, TOOLS, withTools } from "../studio/material";

const water = SAMPLES.find((e) => e.id === "sample:water")!, waterBox = materialOf(water)!;
const LAVA = `// 溶岩：ひえた岩のすき間が、赤く光る
float4 lava(
  float2 uv,
  float3 hot,   // 熱い色 = #ff5a08：すき間の色
  float fine    // 岩の細かさ 1.0..6.0 = 2.4：大きいほど細かい
) {
  float3 c = cells(uv * fine);
  float a = spread(uv);
  return float4(film(hot * neon(c.x, 0.02)) * a, a);
}`;

test("初めから入っている素材は、どれも土台にできる。絵の入口がある箱や JavaScript の箱は、できない", () => {
  for (const e of SAMPLES) expect(materialOf(e), e.name).not.toBeNull();
  const part = (id: string) => ({ ...single("", "").nodes[0]!, ...(({ kind, code }) => ({ kind, code }))(PARTS.find((p) => p.id === id)!) });
  expect([isMaterial(part("box:glow")), isMaterial(part("box:blankJs")), isMaterial(part("box:ripple"))]).toEqual([false, false, true]);
});
test("頼む文は短く、道具・手本・お願いが入る", () => {
  const fresh = askNewText("ほしいもの"), based = askNewText("氷にして", waterBox);
  for (const s of [fresh, based, askChangeText("青く", waterBox)]) {
    expect(s).not.toContain("{{");
    for (const t of TOOLS) expect(s.includes(t.say), t.name).toBe(!t.say.startsWith("（中で使う）"));
  }
  expect(fresh.length).toBeLessThan(6800);
  expect(fresh).toMatch(/## お願い\nほしいもの\n$/);
  expect(based).toContain("## 土台の素材\n```\n// 水底の光：" + waterBox.code.trimEnd().slice(3));
  expect(based).toMatch(/作り変えてください：氷にして\n$/);
  expect(based, "手本は、土台があれば要らない").not.toContain("mossyStone");
});
test("答えから、名前とコードを取り出し、呼んだ道具だけを足す", () => {
  const m = readMaterial("できました。\n```hlsl\n" + LAVA + "\n```\nどうぞ")!, { functions, problem, fn } = boxOf({ kind: "hlsl", code: m.code });
  expect([m.name, m.knobs, m.problem, problem, fn]).toEqual(["溶岩", 2, null, null, "lava"]);
  expect(functions.sort()).toEqual(["cells", "dice", "film", "lava", "neon", "noise", "spread"]); // spread が noise を、noise が dice を使う
  expect(m.code.startsWith("// 溶岩：")).toBe(true);
  expect(readMaterial(LAVA.replace("溶岩：", "とても長い説明の文が、名前の代わりに書いてある"))!.name).toBe("AI の素材");
  // 2026-12-22 の ChatGPT の2回目の「雨の窓」：「名前」という字まで写してきた
  for (const head of ["名前：溶岩 — ", "素材の名前: 溶岩：", "名前：溶岩 - "]) expect(readMaterial(LAVA.replace("溶岩：", head))!.code, head).toBe(m.code);
  expect(readMaterial(LAVA)!.code, "囲みが無くても読む").toBe(m.code);
  expect(withTools(m.code), "2回足さない").toBe(m.code);
  expect(readMaterial("作れません")).toBeNull();
  expect(readMaterial("// 箱: 溶岩\n" + LAVA + "\n// つなぐ: 溶岩 -> 画面"), "箱を組み合わせた作品の答え").toBeNull();
  expect(readMaterial("float f(float2 uv) {\n  return 0.0;\n}"), "絵を出さない").toBeNull();
  expect("shader" in toUnity({ id: "a", name: "溶岩", ...single("溶岩", m.code, "", "hlsl") })).toBe(true);
});
test("用意してある道具を、AI が自分で書き直していたら、こちらのものに戻す", () => {
  // 2026-12-22 の ChatGPT の「雨の窓」：全部の道具を、名前の後ろに Rain を付けて、簡単な作りで書き直していた
  const own = "float hashRain(float2 p) {\n  return frac(sin(p.x) * 43758.5);\n}\n// 割れ目\nfloat3 cellsRain(float2 p) {\n  return hashRain(p);\n}\nfloat neonRain(float d, float w) {\n  if (d > 1.0) { return 0.0; }\n  return d;\n}\nfloat3 filmRain(float3 c) {\n  return c;\n}\n";
  const bad = LAVA.replace("float4 lava", own + "float4 lava").replace("cells(uv", "cellsRain(uv").replace("film(hot * neon(", "filmRain(hot * neonRain(");
  expect(readMaterial(bad)!.code).toBe(readMaterial(LAVA)!.code);
  // 同じ名前で書いたもの
  const same = LAVA.replace("float4 lava", "float neon(float d, float w) {\n  return d;\n}\nfloat4 lava");
  expect(readMaterial(same)!.code).toBe(readMaterial(LAVA)!.code);
  // 土台にあった関数は、その素材のもの。受け取るものが違う関数と、1つだけの変わり種も残す
  expect(finishCode(same, same)).toContain("  return d;");
  expect(readMaterial(same.replace("float neon(float d, float w)", "float neon(float2 d, float w)"))!.code.match(/float neon\(/g)).toHaveLength(1);
  expect(readMaterial(LAVA.replace("float4 lava", "float3 cellsBig(float2 p) {\n  return p.xyx;\n}\nfloat4 lava").replace("cells(uv", "cellsBig(uv"))!.code).toContain("cellsBig");
  const lines = (code: string) => code.split("\n").sort(); // 道具と同じ中身の関数は、先頭に動くことがある
  for (const e of SAMPLES) expect(lines(finishCode(materialOf(e)!.code, materialOf(e)!.code)), e.name).toEqual(lines(materialOf(e)!.code));
});
test("よくある書き方の違いを、そろえる", () => {
  const m = readMaterial(LAVA.replace("2.4：大きいほど細かい\n) {", "2.4：大きいほど細かい\n{").replace("float fine    //", "float fine)    //").replace("film(hot", "film(float3(0.5) * hot"))!;
  expect(m.problem).toBeNull();
  expect(m.knobs).toBe(2);
  expect(m.code).toContain("float3(0.5, 0.5, 0.5)");
});
test("手本は、道具を足せば、そのまま素材になる", () => {
  expect(readMaterial(example)).toMatchObject({ name: "苔むした石畳", knobs: 6, problem: null });
});
test("つまみで変えた値を、コードの初めの値に写してから頼む", () => {
  for (const e of SAMPLES) {
    const n = materialOf(e)!;
    let g = { nodes: e.nodes, wires: e.wires };
    for (const a of boxOf(n).inputs) g = setValue(g, n.id, a, a.type === "color" ? "#123456" : a.min);
    const baked = { ...n, code: bake(nodeOf(g, n.id)!) };
    expect(boxOf(baked).inputs.map((a) => a.def), e.name).toEqual(boxOf(n).inputs.map((a) => (a.type === "color" ? "#123456" : a.min)));
    expect(boxOf(baked).inputs.map((a) => [a.label, a.min, a.max, a.tip])).toEqual(boxOf(n).inputs.map((a) => [a.label, a.min, a.max, a.tip]));
  }
});
test("変えてもらう文には、足した道具の中身を入れず、まちがいは行の中身で伝える", () => {
  const code = readMaterial(LAVA)!.code, line = code.split("\n").findIndex((l) => l.includes("float3 c =")) + 1;
  const s = askChangeText("", { ...waterBox, code, values: {} }, [{ line, text: "だめ", raw: "bad" }]);
  expect(s).toContain("```\n" + LAVA + "\n```");
  expect(s).toContain("- 「float3 c = cells(uv * fine);」の行：だめ（bad）");
  expect(s).toContain("うまく動かないところを直してください");
});
test("書き方の違いを直しても、つまみの色と範囲は変わらない", () => {
  const code = LAVA.replace("float a = spread(uv);", "float a = 1;\n  for (int i = 0; i < 3; i++) { a *= i * 0.5; }").replace("#ff5a08", "#336699").replace("1.0..6.0 = 2.4", "1..6 = 4");
  const all = new Set(code.split("\n").map((_, i) => i + 1));
  for (const mend of MENDS) expect(boxOf({ kind: "hlsl", code: mendCode(code, mend, all) }).inputs).toEqual(boxOf({ kind: "hlsl", code }).inputs);
  expect(mendCode(code, MENDS[1]!, all)).toContain("float a = 1.0;");
  // まちがいの無い関数は、そのまま
  const two = "float2 f(float2 p) {\n  float2 a = p * 2.0;\n  return a;\n}\nfloat4 g(\n  float2 uv\n) {\n  float3 c = 0.5;\n  return float4(c, 1.0);\n}";
  expect(mendCode(two, MENDS[0]!, new Set([8]))).toBe(two.replace("= 0.5;", "= float3(0.5);"));
});
