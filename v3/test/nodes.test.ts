import { expect, test } from "vitest";
import { howOf, onlyValuesDiffer } from "../engine/effect";
import { boxOf, costOf, liveWires, lookOf, MAX_COST, nodeOf, portsOf, shapeOf, soloOf, type Graph } from "../engine/graph";
import { demoOf, firstCodeOf, MATERIALS, PARTS, partOf, starter } from "../engine/parts";
import { CLEARS, COVERS, SAMPLES, stuffOf, TOUCHES } from "../engine/samples";
import { JS } from "./cases";
import { faceShader, mendInts, mendWide, screenShader, troublesOf } from "../engine/shader";
import { addFree, addJoined, addPart, connect, cut, fits, insertInto, joinOf, loneOf, place, removeNode, setCode, setNode, tidy, type End } from "../studio/editor/edit";
import { allSeen, fit, heightOf, inSpot, outSpot, wireCurve, wireUnder } from "../studio/editor/layout";

const part = (name: string) => PARTS.find((p) => p.name === name)!;
/** starter：1 ゆらぎ → 2 虹の色 → 3 波紋 → 4 画面 */
const at = (g: Graph, wire: number) => g.wires[wire]!;
const wires = (g: Graph) => g.wires.map((w) => `${w.from}.${w.out}>${w.to}.${w.slot}`).sort();

test("箱46種は、どれも読み取れて、口に名前と説明がある", () => {
  expect(PARTS.length).toBe(48);
  expect(new Set(PARTS.map((p) => p.id)).size).toBe(48);
  for (const p of PARTS) {
    const b = boxOf(p);
    expect(b.problem, p.name).toBeNull();
    expect(b.about, p.name).not.toBe("");
    for (const a of b.inputs) {
      expect(a.label, `${p.name} の ${a.name}`).not.toBe(a.name);
      expect(a.tip, `${p.name} の ${a.name}`).not.toBe("");
      if (a.type === "number") expect(Number(a.def) >= a.min && Number(a.def) <= a.max, `${p.name} の ${a.label}`).toBe(true);
    }
    if (b.outputs.length > 1) for (const o of b.outputs) expect(o.tip, `${p.name} の ${o.name}`).not.toBe("");
    const demo = demoOf(p);
    expect(liveWires(demo).length, `${p.name} の見本の線`).toBe(demo.wires.length);
  }
});
test("口の形。time に掛ける値と、文字には、線をつなげない", () => {
  const ripple = boxOf(part("波紋"));
  expect(ripple.inputs.map((a) => `${a.name} ${a.type} ${a.port}`)).toEqual(["tint color true", "count number true", "thick number true", "wide number true", "speed number false"]);
  expect(boxOf(part("文字")).inputs.filter((a) => !a.port).map((a) => a.name)).toEqual(["text"]);
  expect(boxOf(part("重ねる")).outputs.map((o) => `${o.name} ${o.label}`)).toEqual(["over 重ねた絵", "light 光を足した絵"]);
  expect(boxOf({ kind: "hlsl", code: "float4 a(float2 uv, float4 p) { return p; }" }).problem).toContain("sampler2D");
  expect(boxOf({ kind: "hlsl", code: "void a(float x) { }" }).problem).toContain("出口");
  expect(boxOf({ kind: "js", code: "function draw(ctx, [a, (b) { }" }).problem, "おかしな書き方でも、止まらない").toBeNull();
});
test("線を何もない所で放したとき、つながる箱だけが選べて、足すとつながる", () => {
  const g = starter(), names = (end: End) => PARTS.filter((p) => joinOf(end, p)).map((p) => p.name), spot = { x: 900, y: 600 };
  const image: End = { dir: "out", id: 3, name: "out", type: "image" }, thick: End = { dir: "in", id: 3, name: "thick", type: "number" }, color: End = { dir: "in", id: 3, name: "tint", type: "color" };
  expect(names(image)).toEqual(expect.arrayContaining(["万華鏡", "重ねる"]));
  for (const no of ["波紋", "キー", "虹の色"]) expect(names(image)).not.toContain(no);
  expect(names(color)).toEqual(["虹の色", "色をまぜる", "色をたどる", "叩くたび次の色"]);
  for (const end of [image, thick]) for (const p of PARTS.filter((p) => joinOf(end, p))) {
    const made = addJoined(g, end, p, spot);
    if (typeof made === "string") throw new Error(`${p.name}：${made}`);
    const n = nodeOf(made.next, made.id)!, w = made.next.wires.at(-1)!;
    expect(liveWires(made.next).length, p.name).toBe(4);
    expect(end.dir === "out" ? [w.from, w.out, w.to] : [w.to, w.slot, w.from]).toEqual([end.id, end.name, n.id]);
    const port = end.dir === "out" ? inSpot(n, w.slot) : outSpot(n, w.out);
    expect([Math.abs(port.x - spot.x) < 1, port.y >= spot.y - 1], p.name).toEqual([true, true]);
  }
  expect(addJoined(g, color, part("万華鏡"), spot)).toContain("形が違う");
});
test("JavaScript の箱1つだけなら、速い描き方で動く。素材は、もとのコードに戻せる", () => {
  for (const s of JS) expect(soloOf(s)?.name).toBe(s.name);
  for (const s of SAMPLES) expect(firstCodeOf(stuffOf(s))?.code).toBe(stuffOf(s).code);
  expect(soloOf(starter())).toBeNull();
});
test("値・名前・場所を変えただけなら、作り直さない", () => {
  const g = starter(), moved = setNode(g, 1, { x: 99, name: "あ" }), tuned = setNode(g, 1, { values: { speed: 2 } });
  expect([shapeOf(moved) === shapeOf(g), lookOf(moved) === lookOf(g)]).toEqual([true, true]);
  expect([shapeOf(tuned) === shapeOf(g), lookOf(tuned) === lookOf(g)]).toEqual([true, false]);
  expect(onlyValuesDiffer({ id: "a", name: "a", ...g }, { id: "a", name: "a", ...setCode(g, 1, "x") })).toBe(false);
});
test("終わりの演出は、画面につながっている箱だけを見る", () => {
  const { next, id } = addPart(starter(), part("砕ける"), { x: 0, y: 0 });
  expect(howOf(next).usesEnd).toBe(false);
  expect(howOf(insertInto(next, id, at(next, 2)) as Graph).usesEnd).toBe(true);
});

test("線の間に箱を入れると、右がずれる。外すと、前後がつながる", () => {
  const g = starter(), { next, id } = addPart(g, part("万華鏡"), { x: 500, y: 10 }), made = insertInto(next, id, at(g, 2)) as Graph;
  expect(wires(made)).toEqual(["1.saw>2.place", "2.out>3.tint", "3.out>5.picture", "5.out>4.picture"].sort());
  expect(nodeOf(made, 4)!.x).toBeGreaterThan(nodeOf(made, 5)!.x + 184);
  expect(wires(removeNode(made, id))).toEqual(wires(g));
  expect(nodeOf(removeNode(g, 4), 4), "画面は外せない").toBeTruthy();
  expect(insertInto(addPart(g, part("キー"), { x: 0, y: 0 }).next, 5, at(g, 2)), "形が違う").toContain("形が違う");
});
test("箱を線の上に置くと、間に入る。つながっている箱は、動くだけ", () => {
  const g = starter(), [a, , , d] = wireCurve(g, at(g, 2)), spot = { x: (a.x + d.x) / 2 - 92, y: (a.y + d.y) / 2 - 60 };
  const { next, id } = addPart(g, part("ゆがみ"), spot);
  expect(wireUnder(next, nodeOf(next, id)!)).toEqual(at(g, 2));
  expect(place(next, id, spot).into).toBe(true);
  expect(place(next, id, { x: spot.x, y: 2000 }).into).toBe(false);
  expect(place(g, 2, spot)).toMatchObject({ into: false });
});
test("つなぐ：1つの入口に1本。輪にはしない。形の合う口だけ", () => {
  const { next: g, id } = addPart(starter(), part("色をまぜる"), { x: 0, y: 400 });
  const made = connect(g, { from: id, out: "out", to: 3, slot: "tint" }) as Graph;
  expect(wires(made)).toEqual(["1.saw>2.place", "3.out>4.picture", `${id}.out>3.tint`].sort());
  const loop = addPart(starter(), part("動かす"), { x: 0, y: 0 }), joined = connect(loop.next, { from: 3, out: "out", to: loop.id, slot: "picture" }) as Graph;
  expect(connect(joined, { from: loop.id, out: "out", to: loop.id, slot: "picture" })).toContain("ぐるっと");
  expect(fits(g, { dir: "out", id: 1, name: "saw", type: "number" }, 3)).toEqual(["count", "thick", "wide"]);
  expect(fits(g, { dir: "in", id: 3, name: "tint", type: "color" }, 2)).toEqual(["out"]);
  expect(fits(g, { dir: "out", id: 1, name: "saw", type: "number" }, 1)).toEqual([]);
  expect(wires(cut(made, { from: id, out: "out", to: 3, slot: "tint" }))).toEqual(["1.saw>2.place", "3.out>4.picture"]);
});
test("重い箱の重ねすぎを、断る", () => {
  let g: Graph = starter(), why = "";
  for (let i = 0; i < 4 && !why; i++) {
    const { next, id } = addPart(g, part("光らせる"), { x: 0, y: 0 }), made = insertInto(next, id, liveWires(next).find((w) => w.to === 4)!);
    if (typeof made === "string") why = made;
    else g = made;
  }
  expect(why).toContain("重い箱");
  expect(g.nodes.filter((n) => n.base === "box:glow").length, "1つは入る").toBeGreaterThan(0);
  expect(costOf(g)).toBeLessThanOrEqual(MAX_COST);
});
test("コードを書き換えて口が無くなった線は、隠すだけ。書き直すと戻る", () => {
  const g = starter(), code = nodeOf(g, 3)!.code, broken = setCode(g, 3, code.replace("float3 tint", "float tint").replace("= #14fac8", "= 1"));
  expect([liveWires(g).length, liveWires(broken).length, broken.wires.length, liveWires(setCode(broken, 3, code)).length]).toEqual([3, 2, 3, 3]);
});
test("並べ方：左から右へ流れ、重ならず、全部見える", () => {
  let g: Graph = starter();
  for (const name of ["キー", "文字", "重ねる"]) g = addFree(g, part(name), { x: 0, y: 0 }).next;
  const apart = (g: Graph) => g.nodes.every((a) => g.nodes.every((b) => a === b || a.x + 184 <= b.x || b.x + 184 <= a.x || a.y + heightOf(a) <= b.y || b.y + heightOf(b) <= a.y));
  expect(apart(g)).toBe(true);
  g = tidy(g);
  expect(apart(g)).toBe(true);
  for (const w of liveWires(g)) expect(outSpot(nodeOf(g, w.from)!, w.out).x).toBeLessThan(inSpot(nodeOf(g, w.to)!, w.slot).x);
  expect(allSeen(g, fit(g, 600, 400), 600, 400)).toBe(true);
  for (const s of SAMPLES) for (const h of [300, 400, 700]) {
    const v = fit(s, 620, h), y = (n: number) => n * v.zoom + v.y;
    expect([Math.min(...s.nodes.map((n) => y(n.y))) >= 36, Math.max(...s.nodes.map((n) => y(n.y + heightOf(n)))) <= h - 48], `${s.name} ${h}：上の案内と、左下のボタンに重ならない`).toEqual([true, true]);
  }
});

test("シェーダーの文：箱ごとに名前を分け、線は関数の呼び出しになる", () => {
  const g = starter(), src = screenShader(g, at(g, 2));
  expect(src).toContain("float4 box3_out");
  expect(src).toContain("box2_out(uv)");
  expect(src).toContain("lerp(p2_place, q2_place, box1_saw(uv))");
  expect(src.indexOf("#line 1 1")).toBeLessThan(src.indexOf("#line 1 3"));
  expect(faceShader(g, nodeOf(g, 1)!)).toContain("pressAge");
  expect(troublesOf("ERROR: 3:7: 'foo' : undeclared identifier\n")).toMatchObject([{ box: 3, line: 7, text: "「foo」という名前が見つかりません（打ち間違い？）" }]);
});
test("整数と小数のまぜこぜは、箱のコードの中だけを、行の数を変えずに直す", () => {
  const src = "#version 300 es\nfloat a = 1.0;\n#line 1 3\nfloat f() {\n  float s = 0.0;\n  for (int i = 0; i < 5; i++) {\n    s += i * 3.71 + 2;\n  }\n  int k = 2; float b[3];\n  return s;\n}\n#line 1 0\nint z = 1;";
  const want = src.replace("for (int i = 0; i < 5; i++) {", "for (int i_n = 0; i_n < 5; i_n++) { float i = float(i_n);").replace("+ 2;", "+ 2.0;");
  expect(mendInts(src)).toBe(want);
  expect(mendInts(src).split("\n").length).toBe(src.split("\n").length);
  expect(troublesOf("ERROR: 3:5: '*' : wrong operand types - no operation '*' exists that takes a left-hand operand of type 'highp int' and a right operand of type 'const highp float'\n")[0]!.text).toContain("float(i)");
});
test("入口の口は、箱の番号が残っていれば、もとの箱に戻せる", () => {
  expect(firstCodeOf(starter().nodes[2]!)?.code).toBe(partOf("box:ripple")!.code);
  expect(portsOf(starter().nodes[3]!).map((a) => a.name)).toEqual(["picture"]);
});
test("float3 に数1つを入れる書き方を、GLSL で通る形にする", () => {
  expect(mendWide("  float3 c = noise(p) * 0.5;\n  float2 a = f(p, q);")).toBe("  float3 c = float3(noise(p) * 0.5);\n  float2 a = float2(f(p, q));");
  expect(mendWide("  float3 c = a, d = b;"), "1行に2つ以上なら、触らない").toBe("  float3 c = a, d = b;");
});
test("箱が1つだけで画面につながっているものを、見分ける", () => {
  for (const s of [...COVERS, ...CLEARS, ...JS]) expect(loneOf(s)?.id, s.name).toBe(1);
  for (const s of TOUCHES) expect(loneOf(s), s.name).toBeNull();
  const g = SAMPLES[0]!;
  expect(loneOf(setCode(g, 1, "書きかけ"))?.id, "コードが読めない間も、変わらない").toBe(1);
  expect([loneOf(starter()), loneOf(cut(g, at(g, 0))), loneOf(addPart(g, part("波紋"), { x: 0, y: 0 }).next), loneOf(removeNode(g, 1))]).toEqual([null, null, null, null]);
});
test("素材は、道具箱から足して、ほかの箱とつなげる", () => {
  const made = addPart(starter(), MATERIALS[0]!, { x: 0, y: 0 }), g = connect(made.next, { from: made.id, out: "out", to: 4, slot: "picture" });
  expect(typeof g === "string" ? g : [liveWires(g).length, firstCodeOf(nodeOf(g, made.id)!)?.code === MATERIALS[0]!.code]).toEqual([3, true]);
});
