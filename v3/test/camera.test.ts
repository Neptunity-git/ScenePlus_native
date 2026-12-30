// カメラを使う箱（ADR 0057）
import { expect, test } from "vitest";
import { demoMove, Motion, namedMove, readsCamera, usesCamera, type Move } from "../engine/camera";
import { touchable, type Effect } from "../engine/effect";
import { boxOf, GIVEN, keeps, liveWires, single, type Node } from "../engine/graph";
import { PARTS, partOf } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { toHtml } from "../engine/page";
import { faceShader, memoryShader, screenShader } from "../engine/shader";
import { toUnity } from "../engine/unity";
import { GIVEN_TIPS } from "../studio/code/words";

const part = (id: string, n: number, values: Node["values"] = {}): Node => { const p = partOf("box:" + id)!; return { id: n, name: p.name, base: p.id, kind: p.kind, code: p.code, values, to: {}, x: 0, y: 0 }; };
const show = (id: string): Effect => ({ id: "x", name: "x", nodes: [part(id, 1), { ...single("", "").nodes[1]!, id: 2 }], wires: [{ from: 1, out: "out", to: 2, slot: "picture" }] });
const waved: Effect = { id: "x", name: "x", nodes: [part("cameraMove", 1), part("shape", 2), { ...single("", "").nodes[1]!, id: 3 }], wires: [{ from: 1, out: "amount", to: 2, slot: "size" }, { from: 2, out: "out", to: 3, slot: "picture" }] };

test("カメラを使うのは、コードに書いてある3つの箱だけ。つなげるのは、出口と値だけ", () => {
  expect(PARTS.filter((p) => readsCamera(p.code)).map((p) => p.name)).toEqual(["カメラ", "動いた跡", "カメラの動き"]);
  for (const p of PARTS.filter((p) => readsCamera(p.code))) expect([boxOf(p).problem, boxOf(p).inputs.filter((a) => a.type === "image")]).toEqual([null, []]);
  expect(SAMPLES.filter((s) => usesCamera(s))).toEqual([]);
  expect([GIVEN.includes("cameraMove"), !!GIVEN_TIPS.cameraMove]).toEqual([true, true]);
  expect(readsCamera("// cameraImage のこと")).toBe(false);
});
test("画面につながっていない箱のためには、カメラを開かない。HTML のエフェクトには渡さない", () => {
  expect([usesCamera(show("camera")), usesCamera({ ...show("camera"), wires: [] }), usesCamera({ ...show("camera"), wires: [] }, true)]).toEqual([true, false, true]);
  expect(usesCamera({ ...show("camera"), html: {} })).toBe(false);
});
test("動いた跡の箱は、前のコマを覚えるが、触って遊ぶものとは見ない", () => {
  const e = show("cameraTrace");
  expect([keeps(e.nodes[0]!), touchable(e), touchable(show("trace"))]).toEqual([true, false, true]);
  expect(memoryShader(e, e.nodes[0]!)).toContain("cameraOld");
});

const W = 32, H = 18;
/** 灰色の部屋の、左上から数えて (x, y) に、白い物がある絵 */
const room = (x: number, y: number, base = 90) => Array.from({ length: W * H * 4 }, (_, i) => { const k = i >> 2, c = k % W, r = Math.floor(k / W); return Math.abs(c - x) < 3 && Math.abs(r - y) < 3 ? 250 : base; });
const after = (frames: number[][]): Move => { const m = new Motion(W, H); let v: Move = [0, 0, 0]; for (const f of frames) v = m.take(f); return v; };
test("じっとしていれば 0。部屋の明るさが変わっただけでも、動きと見ない", () => {
  expect(after([room(8, 4), room(8, 4), room(8, 4)])[2]).toBe(0);
  const plain = (v: number) => Array.from({ length: W * H * 4 }, () => v);
  expect(after([plain(60), plain(140), plain(90)])[2]).toBeLessThan(0.01);
});
test("動いた所を、鏡と同じ向きで数える。数え方は mouse と同じで、上が 1", () => {
  const wave = (x: number, y: number) => after(Array.from({ length: 30 }, (_, i) => room(x + (i % 2) * 3, y)));
  const [x, y, power] = wave(5, 3);
  expect(x).toBeGreaterThan(0.7); // カメラの絵の左は、鏡では右
  expect(y).toBeGreaterThan(0.7);
  expect(power).toBeGreaterThan(0.5);
  expect(wave(25, 14)[0]).toBeLessThan(0.3);
  expect(after([...Array.from({ length: 9 }, (_, i) => room(5 + (i % 2) * 3, 3)), ...Array.from({ length: 40 }, () => room(5, 3))])[2], "止まると、消える").toBeLessThan(0.02);
});
test("見本の動きは、いつも 0〜1。JavaScript には、画面の点で渡す", () => {
  for (let t = 0; t < 9; t += 0.07) for (const v of demoMove(t)) expect(v >= 0 && v <= 1).toBe(true);
  expect(namedMove([0.25, 0.75, 0.5], 1280, 720)).toEqual({ x: 320, y: 180, power: 0.5 });
});
test("グラフには、動きの記録を渡す。カメラを使わないものには、何も足さない", () => {
  expect(faceShader(waved, waved.nodes[0]!)).toContain("cameraMovePast[a]");
  const wave = part("wave", 9);
  expect(faceShader({ ...waved, nodes: [...waved.nodes, wave] }, wave)).not.toContain("cameraMovePast");
  expect(screenShader(waved, liveWires(waved)[1]!)).not.toContain("cameraSample");
  expect(screenShader(show("camera"), show("camera").wires[0]!)).toContain("uniform sampler2D cameraNow;");
});
test("書き出した HTML は、見本の人影だけで動き、カメラを頼まない。Unity では、映らないことを伝える", () => {
  const html = (e: Effect) => { const r = toHtml(e); return "html" in r ? r.html : r.problem; };
  for (const id of ["camera", "cameraTrace"]) {
    expect(html(show(id))).toContain("cameraSample(p, time)");
    expect(html(show(id))).not.toMatch(/cameraNow|cameraLive|getUserMedia/);
  }
  expect(html(show("cameraTrace")), "覚えるための部品も入る").toContain("前のコマを覚える箱（触った跡など）");
  expect(html(waved)).toContain("カメラの見本。");
  expect(html(SAMPLES[0]!)).not.toContain("カメラの見本。");
  for (const [e, word] of [[show("camera"), "cameraImage"], [waved, "cameraMove"]] as const) {
    const u = toUnity(e);
    expect("fixed" in u && u.fixed.some((f) => f.includes(word)), word).toBe(true);
  }
});
