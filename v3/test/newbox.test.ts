// 新しい箱1つを、生成AI に頼む文と、答えの読み取り（ADR 0038）
import { expect, test } from "vitest";
import { boxOf, mainType, type PortType } from "../engine/graph";
import color from "../studio/ask/box/color.md?raw";
import image from "../studio/ask/box/image.md?raw";
import number from "../studio/ask/box/number.md?raw";
import { addFree } from "../studio/editor/edit";
import { newOne } from "../studio/common/effects";
import { TOOLS } from "../studio/ask/material";
import { askFixBox, askNewBox, partOfNew, readNewBox } from "../studio/ask/newbox";
import { stateOf } from "../studio/editor/shelf";

const SAMPLES: [PortType, string][] = [["image", image], ["number", number], ["color", color]];
const exampleOf = (text: string) => [...text.replace(/\r/g, "").matchAll(/```\n([\s\S]*?)```/g)].map((m) => m[1]!);
const FLOWER = "// 花：叩くと咲く花\nfloat4 flower(\n  float2 uv,\n  float3 tint,  // 色 = #ff88aa：花びらの色\n  float size    // 大きさ 0.1..1.0 = 0.5：大きいほど大きい\n) {\n  float a = step(length(uv) + noise(uv * 4.0) * 0.1, size);\n  return float4(tint * a, a);\n}";
const BOUNCE = "// はずみ：はずんで、だんだん低くなる数\nfloat bounce(\n  float stop // 止まる早さ 1..8 = 2：大きいほど早い\n) {\n  return exp(-keyTime * stop) * abs(cos(keyTime * 9.0));\n}";

test("頼む文は短く、頼んだ種類の書き方と、お願いだけが入る", () => {
  for (const [type, own] of SAMPLES) {
    const s = askNewBox("ほしい箱", type);
    expect(s).not.toContain("{{");
    expect(s).toMatch(/## お願い\n次の箱の、HLSL のコードを書いてください：ほしい箱\n\n## 答えの形\n/);
    expect(s.length, type).toBeLessThan(type === "image" ? 7500 : 3500);
    for (const [other, text] of SAMPLES) expect(s.includes(text.split(/\r?\n/)[0]!), `${type} ${other}`).toBe(text === own);
  }
  expect(askNewBox("", "color")).toMatch(/## お願い\n作りたい箱は、次に伝えます。\n\n## 答えの形\n/);
  expect(TOOLS.filter((t) => askNewBox("", "image").includes(`- ${t.say}`)).map((t) => t.name), "場面まるごとの道具は、教えない").not.toContain("city");
  expect(askNewBox("", "image")).toContain("- float noise(float2 p)");
});
test("ウィンドウの場所の説明は、お願いか、直してもらうコードが使うときだけ入れる", () => {
  const has = (s: string) => s.includes("windowTop(x, y)");
  expect(["ウィンドウの上を歩くネコ", "タスクバーの上に草", "雪が積もる", "窓の上に座るカエル", ""].map((w) => has(askNewBox(w, "image")))).toEqual([true, true, true, true, true]);
  expect(["雨の窓", "雪の積もった地面", "花"].map((w) => has(askNewBox(w, "image")))).toEqual([false, false, false]);
  expect([has(askNewBox("ウィンドウの上のネコ", "number")), has(askFixBox("ネコ", "image", "// ネコ\nfunction draw(ctx, windowTop) {}", []))]).toEqual([false, true]);
  for (const w of ["", "花"]) expect(askNewBox(w, "image")).not.toMatch(/\{\{/);
});
test("ウィンドウの場所の道具を、draw の引数に書き忘れた答えは、足して読む", () => {
  const cat = (args: string, body: string) => readNewBox("// ネコ：歩くネコ\nfunction draw(" + args + ") {\n" + body + "\n}", "image")!, names = (b: Parameters<typeof boxOf>[0]) => boxOf(b).args.map((a) => a.name);
  const b = cat("\n  ctx, w,\n  size  // 大きさ 1..9 = 5：大きいほど大きい\n", "const m = windowMove(1, 2), far = windowTop(1, 2); ctx.fillRect(m.x, far, size, w);");
  expect([b.problem, b.knobs, names(b)]).toEqual([null, 1, ["windowTop", "windowMove", "ctx", "w", "size"]]);
  expect(() => new Function(b.code)).not.toThrow();
  expect(names(cat("ctx, windowTop", "ctx.fillRect(0, windowTop(1, 2), 9, 9);")), "書いてあれば、そのまま").toEqual(["ctx", "windowTop"]);
  expect(names(cat("ctx", "const windowTop = () => 5; ctx.fillRect(0, windowTop(), 9, 9); // windowMove(1, 2)")), "自分で作った同じ名前と、コメント").toEqual(["ctx"]);
});
test("手本は、そのまま箱として読める", () => {
  for (const [type, text] of SAMPLES) for (const code of exampleOf(text)) {
    const b = readNewBox("```\n" + code + "```", type)!;
    expect([b.problem, b.notes, mainType(b), b.name.length < 9], code).toEqual([null, [], type, true]);
    for (const a of [...boxOf(b).inputs, ...boxOf(b).outputs]) expect(a.label === "絵" || a.label === "色" || a.tip !== "", `${b.name} ${a.name}`).toBe(true);
  }
});
test("答えから、名前と説明とコードを取り出し、呼んだ道具だけを足す", () => {
  const b = readNewBox("できました。\n```hlsl\n" + FLOWER + "\n```\nどうぞ", "image")!;
  expect([b.name, b.kind, b.knobs, b.problem, b.notes]).toEqual(["花", "hlsl", 2, null, []]);
  expect([boxOf(b).about, boxOf(b).fn, boxOf(b).functions.sort()]).toEqual(["叩くと咲く花", "flower", ["dice", "flower", "noise"]]);
  expect(readNewBox(FLOWER, "image"), "囲みが無くても読む").toEqual(b);
  expect(readNewBox(FLOWER.replace("花：", "名前：花 — "), "image")!.name, "「名前」という字まで写してきた").toBe("花");
  // return で返す数の箱。uv も out も無い
  const n = readNewBox(BOUNCE, "number")!;
  expect([n.name, mainType(n), n.problem, n.notes]).toEqual(["はずみ", "number", null, []]);
  expect(n.code.split("\n")[0]).toBe("// はずんで、だんだん低くなる数");
});
test("名前が無い答えや、説明しか無い答えも、読める", () => {
  expect(readNewBox(FLOWER.replace(/^.*\n/, ""), "image")!).toMatchObject({ name: "AIの箱", problem: null });
  expect(boxOf(readNewBox(FLOWER.replace(/^.*\n/, ""), "image")!).about, "足した道具の説明を、箱の説明にしない").toBe("AIの箱");
  const long = readNewBox(BOUNCE.replace("はずみ：", "ボールのように、床ではねかえりながら"), "number")!;
  expect([long.name, boxOf(long).about]).toEqual(["AIの箱", "ボールのように、床ではねかえりながらはずんで、だんだん低くなる数"]);
});
test("箱1つ分でない答えは読まず、気になるところは、置く前に知らせる", () => {
  expect(readNewBox("作れません", "image")).toBeNull();
  expect(readNewBox("// 名前: 花畑\n// 箱: 花\n" + FLOWER + "\n// つなぐ: 花 -> 画面", "image"), "箱を組み合わせた作品の答え").toBeNull();
  expect(readNewBox(BOUNCE, "image")!.notes).toEqual(["頼んだのは絵ですが、数を出す箱です"]);
  expect(readNewBox(BOUNCE.replace(/return .*;/, "return 0.5;"), "number")!.notes).toEqual(["この箱の出口「数」は、いつも同じ数なので、つないでも動きません"]);
  expect(readNewBox(FLOWER.replace("float3 tint", "float4 tint"), "image")!.problem).toContain("sampler2D");
});
test("直してもらう文には、書き方と、前の答えと、まちがいが入る。足した道具の中身は、入れない", () => {
  const b = readNewBox(FLOWER.replace("length(uv)", "lenth(uv)"), "image")!, line = b.code.split("\n").findIndex((l) => l.includes("lenth")) + 1;
  const s = askFixBox("花がほしい", "image", b.code, [{ line, text: "「lenth」の名前が違うかもしれません", raw: "" }]);
  expect(s.startsWith(askNewBox("花がほしい", "image").split("## お願い")[0]!.trimEnd())).toBe(true);
  expect(s).toContain("「float a = step(lenth(uv) + noise(uv * 4.0) * 0.1, size);」の行：「lenth」");
  expect(s).toContain("もとのお願い：花がほしい");
  expect(s).not.toContain("float noise(float2 p) {");
});
test("作品に置くと、名前が付き、道具箱に入れられる", () => {
  const e = newOne([]), b = readNewBox(FLOWER, "image")!, { next, id } = addFree(e, partOfNew(b), { x: 0, y: 0 }), n = next.nodes.find((x) => x.id === id)!;
  expect([n.name, n.base, n.kind, next.nodes.length, next.wires]).toEqual(["花", "", "hlsl", e.nodes.length + 1, e.wires]);
  expect(stateOf(n, [])).toEqual({ is: "new" });
  expect(addFree(next, partOfNew(b), { x: 0, y: 0 }).next.nodes.at(-1)!.name).toBe("花2");
});
