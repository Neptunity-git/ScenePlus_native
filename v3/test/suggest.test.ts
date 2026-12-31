import { expect, test } from "vitest";
import { boxOf } from "../engine/graph";
import { PARTS, starter } from "../engine/parts";
import { SAMPLES, stuffOf } from "../engine/samples";
import { KINDS, readCode, toCode } from "../studio/code/code";
import { match, suggestInside, suggestWiring, type Found } from "../studio/code/suggest";
import { stroke } from "../studio/code/typing";

/** s の ⟂ がカーソル */
const wiring = (s: string, asked = false, g = starter()) => suggestWiring(s.replace("⟂", ""), s.indexOf("⟂"), g, toCode(g).names, asked);
const inside = (kind: "js" | "hlsl", s: string, asked = false) => suggestInside(kind, s.replace("⟂", ""), s.indexOf("⟂"), asked);
const labels = (f: Found | null) => f?.list.map((x) => x.label) ?? [];
/** 候補 label を入れたあとの文字。カーソルは ⟂ */
function pick(s: string, f: Found | null, label: string) {
  const at = s.indexOf("⟂"), text = s.replace("⟂", ""), x = f!.list.find((y) => y.label === label)!;
  const all = text.slice(0, f!.from) + x.insert, cut = all.length - (x.back ?? 0);
  return all.slice(0, cut) + "⟂" + all.slice(cut) + text.slice(at);
}
const base = toCode(starter()).text, at = (a: string, b: string) => { expect(base).toContain(a); return base.replace(a, b); };

test("箱の種類を、日本語でも英語でも選べる。入れると、変えられる値が全部書かれて、そのまま動く", () => {
  const s = at("画面(波紋);", "const きらきら = 箱.⟂\n画面(きらきら);");
  expect(new Set(labels(wiring(s)))).toEqual(new Set(KINDS.keys()));
  expect(labels(wiring(s.replace("⟂", "万⟂")))).toEqual(["万華鏡"]);
  expect(labels(wiring(s.replace("⟂", "kal⟂")))).toEqual(["万華鏡"]);
  expect(labels(wiring(s.replace("⟂", "まう⟂")))).toEqual(["マウス", "触った跡", "水面", "ホイール"]);
  const done = pick(s.replace("⟂", "万⟂"), wiring(s.replace("⟂", "万⟂")), "万華鏡").replace("⟂", "");
  expect(done).toContain("箱.万華鏡({\n  絵: 波紋,\n");
  expect("next" in readCode(done, starter(), toCode(starter()).names)).toBe(true);
});
test("どの箱を足しても、読める形になる", () => {
  for (const kind of KINDS.keys()) {
    const s = at("画面(波紋);", "⟂\n\n画面(波紋);"), done = pick(s, wiring(s, true), kind).replace("⟂", ""), r = readCode(done, starter(), toCode(starter()).names);
    expect("mistakes" in r ? r.mistakes : [], kind).toEqual([]);
    expect("next" in r && r.next.nodes.length, kind).toBe(5);
  }
});
test("文の初めでは、名前がぶつからない1行が入る。何も打っていなければ、勝手には出ない", () => {
  const s = at("画面(波紋);", "波⟂\n画面(波紋);");
  expect(pick(s, wiring(s), "波紋")).toContain("const 波紋2 = 箱.波紋({");
  expect(wiring(at("画面(波紋);", "⟂\n画面(波紋);"))).toBe(null);
  expect(labels(wiring("⟂", true))[0]).toBe("画面");
  expect(wiring("const ⟂")).toBe(null);
  expect(wiring("const 波⟂")).toBe(null);
  expect(labels(wiring("const 波 = ⟂"))[0]).toBe("箱.波紋");
});
test("値の名前は、まだ書いていないものだけ。選ぶまで Enter は改行のまま", () => {
  const s = at("  輪の数: 4,\n", "  ⟂\n"), f = wiring(s);
  expect([labels(f), f!.firm]).toEqual([["輪の数"], false]);
  expect(pick(s, f, "輪の数")).toContain("  輪の数: ⟂\n  輪の太さ");
  expect(labels(wiring(at("  輪の数: 4,\n", "  count⟂\n")))).toEqual(["輪の数"]);
  expect(wiring(at("  輪の数: 4,\n", "  輪の数: 4,\n  ⟂\n"))).toBe(null);
});
test("値は、上にある、形の合う箱の出口だけ", () => {
  const n = at("輪の数: 4,", "輪の数: ⟂"), f = wiring(n);
  expect(labels(f)).toEqual(["4", "ゆらぎ.なめらか", "ゆらぎ.くり返し", "ゆらぎ.オンオフ", "lerp"]);
  expect(pick(n, f, "lerp")).toContain("輪の数: lerp(1, 12, ⟂),\n");
  expect(labels(wiring(at("輪の数: 4,", "輪の数: lerp(1, 12, ⟂),")))).toEqual(["ゆらぎ.なめらか", "ゆらぎ.くり返し", "ゆらぎ.オンオフ"]);
  expect(labels(wiring(at("輪の数: 4,", "輪の数: ゆらぎ.⟂")))).toEqual(["なめらか", "くり返し", "オンオフ"]);
  expect(labels(wiring(at("色: 虹の色", "色: ⟂")))).toContain("虹の色");
  expect(labels(wiring(at("速さ: 1,", "速さ: ⟂")))).toEqual(["1"]); // 線をつなげない値
  expect(labels(wiring(at("画面(波紋)", "画面(⟂)")))).toEqual(["波紋"]);
  expect(wiring(at("輪の数: 4", "輪の数: 4⟂"))).toBe(null);
  expect(wiring("// 箱⟂")).toBe(null);
});
test("全角の記号は、半角に直して入れる。全部打ってあれば、出さない", () => {
  const s = at("画面(波紋);", "const 二 = 箱。ゆら⟂\n画面(波紋);");
  expect(pick(s, wiring(s), "ゆらぎ")).toContain("箱.ゆらぎ({ 速さ: 0.5 });");
  expect(wiring(at("画面(波紋)", "画面(波紋⟂)"))).toBe(null);
});
test("箱の中身：HLSL", () => {
  const code = (s: string) => `// 箱\nfloat4 f(\n  float2 uv,\n  float size  // 大きさ 0..1 = 0.5：説明\n) {\n  float4 c = float4(uv, 0, 1);\n  ${s}\n}`;
  expect(pick(code("c = smo⟂"), inside("hlsl", code("c = smo⟂")), "smoothstep")).toContain("smoothstep(⟂)");
  expect(inside("hlsl", code("c = si⟂"))!.list[0]).toMatchObject({ label: "size", detail: "大きさ", tip: "説明" });
  expect(labels(inside("hlsl", code("uv.⟂")))).toEqual(["x", "y", "xy", "yx"]);
  expect(labels(inside("hlsl", code("c.rg⟂")))).toEqual(["rgb", "rgba"]);
  expect(labels(inside("hlsl", code("key⟂")))).toEqual(["keyTime", "keyCount", "keyHeld", "keyPlace"]);
  expect(pick(code("for⟂"), inside("hlsl", code("for⟂")), "for")).toContain("{\n    ⟂\n  }");
  expect(inside("hlsl", code("float si⟂"))).toBe(null);
  expect(inside("hlsl", code("⟂"))).toBe(null);
  const s = "float4 f(float2 uv,\n  ⟂\n) { return 0; }", done = pick(s, inside("hlsl", s, true), "数を足す").replace("⟂", "");
  expect(boxOf({ kind: "hlsl", code: done }).inputs[0]).toMatchObject({ name: "amount", label: "量", def: 0.5 });
});
test("箱の中身：JavaScript", () => {
  const code = (s: string) => `const bolts = [];\nfunction draw(ctx, w, h) {\n  const far = 1;\n  ${s}\n}`;
  expect(labels(inside("js", code("ctx.fill⟂")))).toEqual(["fillStyle", "fillRect", "fill", "fillText"]);
  expect(pick(code("ctx.beg⟂"), inside("js", code("ctx.beg⟂")), "beginPath")).toContain("ctx.beginPath()⟂");
  expect(labels(inside("js", code("Math.ra⟂")))[0]).toBe("random");
  expect(labels(inside("js", code("bo⟂")))).toEqual(["bolts"]);
  expect(labels(inside("js", code("x = fa⟂")))).toEqual(["far"]);
  expect(labels(inside("js", "function draw(ctx, ti⟂) {}"))).toEqual(["time", "keyTime", "endTime"]);
  expect(inside("js", code('ctx.font = "bo⟂'))).toBe(null);
});
test("どの箱のコードでも、どこにカーソルを置いても、止まらない", () => {
  for (const { kind, code } of [...PARTS, ...SAMPLES.map(stuffOf)]) for (let i = 0; i <= code.length; i += 3) suggestInside(kind, code, i, true);
  for (let i = 0; i <= base.length; i++) suggestWiring(base, i, starter(), toCode(starter()).names, true);
}, 60_000); // 箱が増えるほど長くなる。GitHub の PC では、手元の何倍もかかる
test("合うものを、よく合う順に", () => {
  const list = ["xfill", "fillStyle", "fs"].map((label) => ({ label, insert: label }));
  expect(match("fi", list).map((x) => x.label)).toEqual(["fillStyle", "xfill"]);
  expect(match("fs", list).map((x) => x.label)).toEqual(["fs", "fillStyle"]);
});
test("カッコは組で入り、改行は字下げがそろう", () => {
  /** s の ⟂ で key を打ったあとの文字 */
  const type = (s: string, key: string) => {
    const i = s.indexOf("⟂"), t = s.replace("⟂", ""), k = stroke(key, t, i);
    if (!k) return null;
    const all = t.slice(0, i - k.del[0]) + k.insert, to = i - k.del[0] + k.insert.length + k.move, out = all + t.slice(i + k.del[1]);
    return out.slice(0, to) + "⟂" + out.slice(to);
  };
  expect(type("sin⟂", "(")).toBe("sin(⟂)");
  expect(type("sin⟂x", "(")).toBe(null);
  expect(type("sin(⟂)", ")")).toBe("sin()⟂");
  expect(type("((a⟂)", ")")).toBe(null); // 足りていなければ、ふつうに入れる
  expect(type("a(⟂)", "Backspace")).toBe("a⟂");
  expect(type('色: ⟂', '"')).toBe('色: "⟂"');
  expect(type('色: "a⟂"', '"')).toBe('色: "a"⟂');
  expect(type("  f({⟂})", "Enter")).toBe("  f({\n    ⟂\n  })");
  expect(type("  a;⟂", "Enter")).toBe("  a;\n  ⟂");
  expect(type("a;⟂", "Enter")).toBe(null);
  expect(type("// (⟂", "(")).toBe(null);
});
