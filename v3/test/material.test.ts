// 素材1つを、生成AI に頼む文と、答えの読み取り（ADR 0034 判断5・8）
import { expect, test } from "vitest";
import { boxOf, nodeOf, single } from "../engine/graph";
import { PARTS } from "../engine/parts";
import { CLEARS, COVERS, SAMPLES, TOUCHES } from "../engine/samples";
import { mendCode, MENDS } from "../engine/shader";
import { toUnity } from "../engine/unity";
import { setValue } from "../studio/editor/edit";
import example from "../studio/ask/material/example.hlsl?raw";
import { askChangeText, askNewText, bake, finishCode, isMaterial, materialOf, readMaterial, SCENES, scenesTold, SHAPING, TOOLS, withoutTools, withTools } from "../studio/ask/material";

/** 箱1つだけの素材 */
const LONE = [...COVERS, ...CLEARS];
const water = SAMPLES.find((e) => e.id === "sample:water")!, waterBox = materialOf(water)!;
/** 一から頼む文の、長さの上限。長いと、貼るのも読まれるのも遅くなる（ADR 0035・0045・0046） */
const LONGEST = 8800;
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
  for (const e of LONE) expect(materialOf(e), e.name).not.toBeNull();
  for (const e of TOUCHES) expect(materialOf(e), `${e.name}：触った跡の箱もついている`).toBeNull();
  const part = (id: string) => ({ ...single("", "").nodes[0]!, ...(({ kind, code }) => ({ kind, code }))(PARTS.find((p) => p.id === id)!) });
  expect([isMaterial(part("box:glow")), isMaterial(part("box:blankJs")), isMaterial(part("box:trace")), isMaterial(part("box:ripple"))]).toEqual([false, false, false, true]);
});
test("頼む文は短く、道具・手本・お願いが入る", () => {
  const fresh = askNewText("ほしいもの"), based = askNewText("氷にして", waterBox);
  const scenic = new Set(SCENES.flatMap((s) => s.tools));
  for (const s of [fresh, based, askChangeText("青く", waterBox)]) {
    expect(s).not.toContain("{{");
    for (const t of TOOLS) if (!scenic.has(t)) expect(s.includes(t.say), t.name).toBe(!t.say.startsWith("（中で使う）") && !SHAPING.includes(t.name));
  }
  expect(fresh.length).toBeLessThan(LONGEST);
  expect(fresh).toMatch(/## お願い\n次の素材の、HLSL のコードを書いてください：ほしいもの\n\n## 答えの形\n/);
  expect(based).toContain("## 土台の素材\n```\n// 水底の光：" + waterBox.code.trimEnd().slice(3));
  expect(based).toMatch(/作り変えてください：氷にして\n\n## 答えの形\n/);
  expect(based, "手本は、土台があれば要らない").not.toContain("mossyStone");
});
test("場面を描く道具は、お願いに合う組だけを渡す（ADR 0040）", () => {
  const usual = ["夜の街", "空と雲", "水面", "ぬれたガラスとぼけた明かり"];
  const wishes: Record<string, string[]> = {
    夜の街: ["夜の街"], 海: ["空と雲", "水面"], 雨の窓: ["ぬれたガラスとぼけた明かり"], 夕焼け: ["空と雲"], 雲海: ["空と雲"], 焚き火: ["炎と煙"], 爆発: ["炎と煙"], 桜吹雪: ["空と雲", "大地", "舞うもの"], しんしんと降る雪: ["空と雲", "大地", "舞うもの"],
    砂漠: ["空と雲", "大地"], 深海: ["大地", "海の中"], 海の中のクジラ: ["大地", "海の中"], 山にかこまれた湖: ["空と雲", "水面", "大地"], 火山の噴火: ["空と雲", "大地", "炎と煙"], 港の夜景: ["夜の街", "空と雲", "水面"],
    // 街と、光るものの両方があるときは、街の中に置ける道具に入れ替える
    夜空の花火: ["光る夜の街", "街に浮かぶ光"], サイバーパンク: ["光る夜の街", "街の看板と空の車"], 光る街: ["光る夜の街", "街の看板と空の車"], ネオン街に降る雨: ["光る夜の街", "街の看板と空の車", "ぬれたガラスとぼけた明かり"], 満天の夜空: ["空と雲"], 夜空に浮かぶ月: ["空と雲"], サイバー感のあるかっこいいやつ: ["光る夜の街", "街の看板と空の車"], ホログラムの浮かぶ未来都市: ["光る夜の街", "街の看板と空の車", "街に浮かぶ光"], 夜の街を飛ぶ光の龍: ["光る夜の街", "街に浮かぶ光", "炎と煙"], 未来への手紙: usual, 青い魔法の炎: ["炎と煙"],
    // どれに合うか分からないお題と、まだ書いていないとき
    記憶: usual, 大切な言葉: usual, 電波: usual, "": usual,
  };
  for (const [want, names] of Object.entries(wishes)) {
    const s = askNewText(want);
    expect(scenesTold(want), want).toEqual(names);
    for (const g of SCENES) expect([s.includes(g.rule), ...g.tools.map((t) => s.includes(t.say))], `${want}：${g.name}`).toEqual(Array(g.tools.length + 1).fill(names.includes(g.name)));
    expect(s.length, want).toBeLessThan(LONGEST);
  }
  // 街の番号は、お題ごとに決めて渡す。街が無いお題では、書かない
  const town = (want: string) => askNewText(want).match(/今回の街の番号は (\d+)\.0。/)?.[1];
  expect([town("夜の街") === town("夜の街"), town("夜の街") === town("ネオンの街"), town("夕焼け")]).toEqual([true, false, undefined]);
  // 変えてもらうときは、いまのコードが呼んでいる道具の組も入れる
  const fire = { ...waterBox, code: withTools("// 火：炎\nfloat4 f(float2 uv) {\n  return float4(burn(float3(0.0, 0.0, 0.0), fire(uv, 0.5, 1.0, 0.7, time), float3(1.0, 0.8, 0.4), float3(1.0, 0.3, 0.0)), 1.0);\n}") };
  expect([scenesTold("もっと大きく", fire), scenesTold("うしろを海に", fire), scenesTold("もっと大きく", waterBox)]).toEqual([["炎と煙"], ["空と雲", "水面", "炎と煙"], []]);
  expect(askChangeText("もっと大きく", waterBox)).not.toContain("場面を描く道具");
  expect(scenesTold("もっと太く", { ...waterBox, code: "// 光線：横の線\nfloat beam(float2 p) {\n  return neon(p.y, 0.02);\n}\nfloat4 f(float2 uv) {\n  return float4(beam(uv), 0.0, 0.0, 1.0);\n}" }), "素材が自分で作った、道具と同じ名前の関数").toEqual([]);
  const neon = { ...waterBox, code: withTools("// 街：夜\nfloat4 f(float2 uv) {\n  float3 c = float3(0.1, 0.1, 0.1);\n  return float4(cityLit(uv, cityAt(uv, 2.0, time), c, c, c, 2.0, time), 1.0);\n}") };
  expect(["もっと高く", "ネオンの看板を足して", "花火を上げて"].map((s) => scenesTold(s, neon)), "いまのコードが街なら、「街」と書かなくても、街に足す道具を渡す").toEqual([["光る夜の街"], ["光る夜の街", "街の看板と空の車"], ["光る夜の街", "街に浮かぶ光"]]);
});
test("組の書き方（scenes.md）：道具の名前は合っていて、言葉と説明がある", () => {
  for (const s of SCENES) {
    expect(s.tools.every(Boolean), s.name).toBe(true);
    expect([s.words.length > 0, s.rule.length > 20, /^(?:言葉|除く|ともに|道具|迷ったら): /.test(s.rule)], s.name).toEqual([true, true, false]);
    expect([...s.needs, ...s.instead].every((n) => SCENES.some((x) => x.name === n)), s.name).toBe(true);
  }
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
  for (const e of LONE) expect(lines(finishCode(materialOf(e)!.code, materialOf(e)!.code)), e.name).toEqual(lines(materialOf(e)!.code));
});
test("よくある書き方の違いを、そろえる", () => {
  const m = readMaterial(LAVA.replace("2.4：大きいほど細かい\n) {", "2.4：大きいほど細かい\n{").replace("float fine    //", "float fine)    //").replace("film(hot", "film(float3(0.5) * hot"))!;
  expect(m.problem).toBeNull();
  expect(m.knobs).toBe(2);
  expect(m.code).toContain("float3(0.5, 0.5, 0.5)");
});
test("手本は、道具を足せば、そのまま素材になる", () => {
  expect(readMaterial(example)).toMatchObject({ name: "苔むした石畳", knobs: 11, problem: null });
});
test("つまみで変えた値を、コードの初めの値に写してから頼む", () => {
  for (const e of LONE) {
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
test("前の city（1つの長い関数）は、頼む文から抜き、答えには、いまのものを足す", () => {
  const main = "// 街：夜\nfloat4 town(float2 uv) {\n  float3 c = float3(0.1, 0.1, 0.1);\n  return float4(city(uv, c, c, c, 2.0, time), 1.0);\n}";
  const old = main.replace("float4 town", "float3 city(float2 p, float3 night, float3 warm, float3 cool, float tall, float t) {\n  float3 o = skyEye(0.5 + 0.8 * tall, t * 0.15), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);\n  if (r.y > 0.0) { return night; }\n  return warm;\n}\nfloat4 town");
  expect(withoutTools(withTools(old))).toBe(main);
  expect(readMaterial(main, withTools(old))!.code).toBe(withTools(main));
  expect(withoutTools(main.replace("float4 town", "float3 city(float2 p, float3 night, float3 warm, float3 cool, float tall, float t) {\n  return night;\n}\nfloat4 town")), "自分で書いた、別の街は残す").toContain("return night;");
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
