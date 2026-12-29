// JavaScript の箱から、数と色を出す（ADR 0024）
import { expect, test } from "vitest";
import { boxOf, mainType, single, soloOf, type Graph, type Node } from "../engine/graph";
import { JsBox, type Clock } from "../engine/net";
import { partOf } from "../engine/parts";
import { faceShader, PAST_POINTS, screenShader } from "../engine/shader";
import { addPart, connect } from "../studio/editor/edit";
import { readDraft, GUIDE } from "../studio/ask/draft";
import { catOf } from "../studio/editor/shelf";
import { JS } from "./cases";
import { suggestInside } from "../studio/code/suggest";

const js = (code: string) => ({ kind: "js" as const, code });
const outs = (code: string) => boxOf(js(code)).outputs.map((o) => `${o.name} ${o.type} ${o.label}：${o.tip}`);
const node = (code: string, values: Node["values"] = {}): Node => ({ ...single("箱", code).nodes[0]!, values });
const HD = { width: 1920, height: 1080 };
/** 60コマ/秒で seconds 秒動かす。press に書いた秒で叩く。コマごとの値を返す */
function play(n: Node, seconds: number, press: number[] = [], mouse: (t: number) => Clock["mouse"] = () => [0.5, 0.5], fps = 60) {
  const box = new JsBox(n, null), all: JsBox["values"][] = [];
  box.restart();
  for (let i = 0; i <= seconds * fps; i++) {
    const time = i / fps, hits = press.filter((p) => p <= time + 1e-9);
    box.paint({ time, keyTime: hits.length ? time - hits.at(-1)! : 99, keyCount: hits.length, keyHeld: 0, keyPlace: [0.5, 0.5], endTime: 0, mouse: mouse(time), touch: 0, wheel: 0 }, {}, HD);
    all.push({ ...box.values });
  }
  return { box, all, last: all.at(-1)! };
}

test("return { } の1行ずつが、出口になる。= #rrggbb があれば色", () => {
  const code = `// 説明
function draw(dt, keyCount, up /* 量 */) {
  const list = [1, 2].map((x) => { return { no: x }; }); // return { zero: 1 }
  if (dt > 1) { return { inner: 1 }; }
  const s = "return { text: 1 }", t = \`}{\`;
  return {
    power,                       // ゲージ：たまると 1
    heat: power > 0.8 ? "#ff3300" : mix("a,b", [1, 2]), // 熱の色 = #FFCC00：赤くなる
    x: Math.min(1, 2), y: { a: 1 }.a, // 縦：上が 1
    // ひとりごと
    "last": list.length // おわり
  };
}`;
  expect(outs(code)).toEqual(["power number ゲージ：たまると 1", "heat color 熱の色：赤くなる", "x number x：", "y number 縦：上が 1", "last number おわり："]);
  expect(boxOf(js(code)).outputs[1]!.first).toBe("#ffcc00");
  expect([mainType(js(code)), catOf(js(code)), catOf(js("function draw() { return { c } // 色 = #ffffff：い\n}"))]).toEqual(["number", "number", "color"]);
});
test("ctx があれば、絵の出口も付く。いままでの箱は、絵だけのまま", () => {
  expect(outs("function draw(ctx, w) { return { x }; }")).toEqual(["out image 絵：", "x number x："]);
  expect(outs("function draw(ctx) { if (a) return; ctx.fill(); }")).toEqual(["out image 絵："]);
  for (const s of JS) expect(outs(s.nodes[0]!.code), s.name).toEqual(["out image 絵："]);
});
test("出口がおかしいときは、直し方を言う", () => {
  const problem = (code: string) => boxOf(js(code)).problem;
  expect(problem("function draw(dt) { }")).toContain("出口がありません");
  expect(problem("function draw(dt) { return { 強さ: 1 }; }")).toContain("強さ");
  expect(problem("function draw(dt) { return { ...all }; }")).toContain("使えません");
  expect(problem("function draw(dt) { return { out: 1 }; }")).toBeNull();
  expect(problem("function draw(ctx) { return { out: 1 }; }")).toContain("out は使えません");
  expect(problem("function draw(dt) { return { a, a }; }")).toContain("2つ");
  expect(problem("function draw(dt) { return { a: 'x' // 名前 = \"x\"：あ\n }; }")).toContain("文字は出せません");
  for (const broken of ["function draw(dt) { return {", "function draw(dt) { return { a: ((", "function draw(dt) { return { a: '", "function draw(dt) { /*", "function draw(dt) { return { a //"]) expect(() => boxOf(js(broken)), broken).not.toThrow();
});

test("返した値が届く。数や色になっていなければ、前の値のまま、直し方を言う", () => {
  const code = `let i = 0;
const list = [{ n: 0.5, c: "#ff0000" }, undefined, { n: NaN, c: "#00ff00" }, { n: "#ff0000", c: 3 }, { n: true }];
function draw(dt) {
  const now = list[i++] ?? {};
  if (i === 2) return;
  if (i === 5) return now;
  return {
    n: now.n, // 強さ：あ
    c: now.c  // 色 = #0000ff：い
  };
}`;
  const box = new JsBox(node(code), null), seen: unknown[] = [];
  expect(box.values).toEqual({ n: 0, c: [0, 0, 1] });
  box.restart();
  for (let k = 0; k < 5; k++) {
    box.paint({ time: k, keyTime: 0, keyCount: 1, keyHeld: 0, keyPlace: [0.5, 0.5], endTime: 0, mouse: [0, 0], touch: 0, wheel: 0 }, {}, HD);
    seen.push([box.values.n, box.values.c, box.wrong?.replace(/（.*/, "") ?? null]);
  }
  expect(seen).toEqual([
    [0.5, [1, 0, 0], null], [0.5, [1, 0, 0], null], [0.5, [0, 1, 0], "出口「強さ」が、数になっていません"],
    [0.5, [0, 1, 0], "出口「強さ」は、色を返しているのに、数の出口になっています"], [1, [0, 1, 0], null],
  ]);
  box.restart();
  expect(box.values).toEqual({ n: 0, c: [0, 0, 1] });
});

const part = (id: string, values: Node["values"] = {}) => node(partOf("box:" + id)!.code, values);
test("連打ゲージ：叩くとたまり、放っておくと減る", () => {
  const { all } = play(part("gauge"), 6, [0, 0.1, 0.2, 0.3]), at = (t: number) => all[Math.round(t * 60)]!;
  expect(at(0).power).toBeCloseTo(0.15);
  expect(at(0.3).power).toBeCloseTo(0.6 - 0.3 * 0.25, 1);
  expect(at(2).power).toBeCloseTo(0.6 - 2 * 0.25, 1);
  expect(at(6).power).toBe(0);
  expect(all.every((v) => v.go === 0 && v.full === 0), "いっぱいになるまでは、始まらない").toBe(true);
});
test("連打ゲージ：いっぱいになると、進みが 0 から 1 へ1回だけ進み、空に戻って、またためられる", () => {
  const ten = (from: number) => Array.from({ length: 10 }, (_, i) => from + i / 10), { all } = play(part("gauge", { up: 0.1, down: 0 }), 7, [...ten(0), 1.5, ...ten(4)]), at = (t: number) => all[Math.round(t * 60)]!;
  expect([at(0.8).go, at(0.8).full]).toEqual([0, 0]);
  expect([at(0.95).full, Number(at(0.95).go) > 0, Number(at(0.95).go) < 0.1], "ちょうど10回目で始まる").toEqual([1, true, true]);
  expect(at(1.5).go).toBeGreaterThan(at(1.2).go as number);
  expect(Math.max(...all.map((v) => Number(v.go)))).toBeGreaterThan(0.95);
  expect([at(3).go, at(3).full, at(3).power], "放っている間の叩きは、たまらない").toEqual([0, 0, 0]);
  expect(at(5.2).go, "また始められる").toBeGreaterThan(0);
});
test("ばね：はねて、行き先に落ち着く。ゆれている途中で叩くと、勢いが足される", () => {
  const top = (hits: number[], values = {}) => Math.max(...play(part("spring", { kick: 0.15, ...values }), 1, hits).all.map((v) => v.place as number));
  expect(play(part("spring"), 4, [0]).last.place).toBeCloseTo(0.5, 3);
  expect(top([0])).toBeGreaterThan(0.58);
  expect(top([0, 0.5])).toBeGreaterThan(top([0]) - 1e-9);
  expect(top([0, 0.05])).toBeGreaterThan(top([0]) + 0.05);
  expect(top([])).toBe(0.5);
  // いちばん細かく、いちばん止まりにくくして、重い PC（1秒に10コマ）で動かしても、はじけ飛ばない
  const wild = play(part("spring", { quick: 6, stop: 0.5, kick: 1 }), 20, [0], undefined, 10);
  expect(wild.box.wrong).toBeNull();
  expect(wild.last.place).toBeCloseTo(0.5, 2);
  // 速さの違う画面でも、だいたい同じ
  const [slow, fast] = [60, 144].map((fps) => play(part("spring"), 0.5, [0], undefined, fps).last.place as number);
  expect(Math.abs(slow! - fast!)).toBeLessThan(0.03);
});
test("追いかける：初めはマウスの所にいて、遅れて追いつく。縦は、上が 1", () => {
  const jump = play(part("follow"), 2, [], (t) => (t < 0.5 ? [0.2, 0.9] : [0.8, 0.1])), at = (t: number) => jump.all[Math.round(t * 60)]!;
  expect([at(0).x, at(0).y].map((v) => Number((v as number).toFixed(3)))).toEqual([0.2, 0.1]);
  expect(at(0.6).x).toBeGreaterThan(0.3);
  expect(at(0.6).x).toBeLessThan(0.6);
  expect(at(2).x).toBeCloseTo(0.8, 2);
  expect(at(2).y).toBeCloseTo(0.9, 2);
});

/** 連打ゲージ → 範囲を決める → 波紋の輪の太さ → 画面 */
function chain(): Graph {
  let g: Graph = { nodes: [single("", "").nodes[1]!], wires: [] };
  const add = (id: string) => { const made = addPart(g, partOf(id)!, { x: 0, y: 0 }); g = made.next; return made.id; };
  const a = add("box:gauge"), r = add("box:range"), b = add("box:ripple"), range = boxOf(partOf("box:range")!);
  for (const w of [{ from: a, out: "power", to: r, slot: range.inputs.find((x) => x.port)!.name }, { from: r, out: range.outputs[0]!.name, to: b, slot: "thick" }, { from: b, out: "out", to: 2, slot: "picture" }]) {
    const next = connect(g, w);
    if (typeof next === "string") throw new Error(next);
    g = next;
  }
  return g;
}
test("シェーダーには、値として渡す。グラフは、記録から描く", () => {
  const g = chain(), gauge = g.nodes.find((n) => n.name === "連打ゲージ")!, range = g.nodes.find((n) => n.name === "範囲を決める")!, live = screenShader(g, g.wires.find((w) => w.to === 2)!);
  expect(live).toContain(`uniform float v${gauge.id}_power;`);
  expect(live).not.toMatch(/\btex\d|\bpast\d/);
  for (const n of [gauge, range]) {
    const face = faceShader(g, n);
    expect(face).toContain(`uniform highp sampler2D past${gauge.id};`);
    expect(face).not.toContain(`v${gauge.id}_power`);
  }
  expect(soloOf(g)).toBeNull();
});
test("これまでの値は、3秒分だけ残し、左が古い並びにする", () => {
  const box = new JsBox(node("function draw(time) {\n return {\n t: time / 10, // 時\n c: '#ff0000' // 色 = #00ff00\n };\n}"), null);
  box.past = [];
  box.restart();
  for (let i = 0; i <= 600; i++) box.paint({ time: i / 60, keyTime: 0, keyCount: 1, keyHeld: 0, keyPlace: [0.5, 0.5], endTime: 0, mouse: [0, 0], touch: 0, wheel: 0 }, {}, HD);
  expect(box.past.length).toBeLessThan(185);
  const row = box.pastRow(10), x = (k: number, i: number) => row[(k * PAST_POINTS + i) * 4]!;
  expect(row.length).toBe(2 * PAST_POINTS * 4);
  expect(x(0, 0)).toBeCloseTo(0.7, 2);
  expect(x(0, PAST_POINTS - 1)).toBeCloseTo(1, 5);
  expect(x(1, 5)).toBe(1);
});

test("AI の答え：JavaScript の数と色も、線でつなげる。説明書の例も読める", () => {
  const sample = GUIDE.match(/### JavaScript の箱から、数と色を出す.*\n([\s\S]*?)\n- draw/)![1]!;
  expect(outs(sample)).toEqual(["heat number 熱さ：熱いほど 1 に近い。大きさにつなぐ", "glow color 熱の色：熱いと明るくなる"]);
  expect(play(node(sample), 0.1, [0]).box.wrong).toBeNull();
  const d = readDraft(`\`\`\`\n// 箱: 熱\n${sample}\n// 箱: 図形\n// つなぐ: 熱.熱さ -> 図形.大きさ\n// つなぐ: 熱.熱の色 -> 図形.色\n// つなぐ: 図形 -> 画面\n// 値: 熱.冷める早さ = 1\n\`\`\``)!;
  expect(d.notes).toEqual([]);
  expect(d.graph.wires.map((w) => `${w.out}>${w.slot}`)).toEqual(["heat>size", "glow>tint", "out>picture"]);
});
test("補完の return { } は、入れるとそのまま出口になる", () => {
  const code = "function draw(dt) {\n  ret\n}", found = suggestInside("js", code, code.indexOf("ret") + 3)!, pick = found.list.find((x) => x.label === "return { }")!;
  const made = code.slice(0, found.from) + pick.insert + code.slice(code.indexOf("ret") + 3);
  expect(outs(made)).toEqual(["power number 強さ：ここに説明"]);
});
