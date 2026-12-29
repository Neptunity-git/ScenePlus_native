// 前のコマを覚える箱（ADR 0049）：読み取り・シェーダーの組み立て・進める刻み・書き出し。
import { expect, test } from "vitest";
import { clickable, shotOf, touchable, type Effect } from "../engine/effect";
import { boxOf, costOf, keeps, liveWires, nodeOf, portsOf, single, soloOf } from "../engine/graph";
import { Pace } from "../engine/memory";
import type { Clock } from "../engine/net";
import { toHtml } from "../engine/page";
import { PARTS } from "../engine/parts";
import { SAMPLES, stuffOf, TOUCHES } from "../engine/samples";
import { faceShader, memoryShader, screenShader, tryShader } from "../engine/shader";
import { guide } from "../engine/touch";

const trace = PARTS.find((p) => p.id === "box:trace")!, frost = TOUCHES[0]!, finger = frost.nodes.find(keeps)!;
const hlsl = (code: string) => ({ kind: "hlsl" as const, code });

test("lastFrame という絵の入口があれば、覚える箱。線はつなげず、つまみにも出ない", () => {
  expect(keeps(trace)).toBe(true);
  expect(boxOf(trace).inputs.map((a) => a.name)).toEqual(["size", "stroke", "push", "back", "blur", "drip"]);
  expect(portsOf(trace).map((a) => a.type)).not.toContain("image");
  expect(PARTS.filter(keeps).map((p) => p.name)).toEqual(["触った跡"]);
  expect(keeps(hlsl("float4 a(float2 uv, sampler2D before) { return tex2D(before, uv); }"))).toBe(false);
  expect(boxOf(hlsl("float a(float2 uv, sampler2D lastFrame) { return tex2D(lastFrame, uv).a; }")).problem).toContain("絵1つだけ");
  expect(boxOf(hlsl("float4 a(float2 uv, sampler2D lastFrame, out float b) { b = 1.0; return tex2D(lastFrame, uv); }")).problem).toContain("絵1つだけ");
});
test("コードが動くのは、覚える箱の1コマを作るときだけ。ほかの箱は、描いておいた絵を読む", () => {
  const own = memoryShader(frost, finger), screen = screenShader(frost, liveWires(frost).find((w) => nodeOf(frost, w.to)!.kind === "screen")!), id = finger.id;
  expect(own).toContain("float4 touchTrace");
  expect(own).toContain(`#define pick_lastFrame(p) last${id}(p)`);
  expect(own).toContain("vec2 touch(vec2 uv, float size)");
  expect(screen).not.toContain("float4 touchTrace");
  expect(screen).toContain(`uniform highp sampler2D tex${id};`);
  expect(screen).toContain(`#define pick_trace(p) box${id}_out(p)`);
  // 書き間違いを見つけるときは、コードの入ったほうを組み立てる
  expect([tryShader(frost, finger) === own, tryShader(frost, stuffOf(frost)) === faceShader(frost, stuffOf(frost))]).toEqual([true, true]);
  expect(costOf(frost), "覚える箱の先の箱に、重さを足さない").toBeLessThan(10);
});
test("画面の速さが違っても、同じ回数だけ進む。速く動かした指は、線でつながる", () => {
  const clock = (time: number, more: Partial<Clock> = {}): Clock => ({ time, keyTime: time, keyCount: 1, keyHeld: 0, endTime: 0, mouse: [0.5, 0.5], touch: 1, ...more });
  for (const fps of [30, 60, 75, 144]) {
    const pace = new Pace(), times: number[] = [];
    for (let i = 0; i <= 2 * fps; i++) times.push(...pace.laps(clock(i / fps), 1920, 1080).map((l) => l.clock.time));
    expect(times.length, `${fps} コマ/秒`).toBe(120);
    expect(times[0]).toBeCloseTo(1 / 60);
    expect(times.at(-1)).toBeCloseTo(2);
  }
  const pace = new Pace();
  expect(pace.laps(clock(1 / 60, { mouse: [0, 0] }), 1280, 720)[0]!.touch.touchLine, "触り始めは、点").toEqual([-1280 / 720, 1, -1280 / 720, 1]);
  expect(pace.laps(clock(1 / 60 + 0.001, { mouse: [0.2, 0] }), 1280, 720), "まだ進める時刻ではない").toEqual([]);
  const [first, second] = pace.laps(clock(3 / 60, { mouse: [1, 1], touch: 2 }), 1280, 720);
  expect(first!.touch).toEqual({ touchLine: [-1280 / 720, 1, 1280 / 720, -1], touchHow: [1, 1] });
  expect(second!.touch.touchLine).toEqual([1280 / 720, -1, 1280 / 720, -1]);
  pace.laps(clock(4 / 60, { touch: 0 }), 1280, 720);
  expect(pace.laps(clock(5 / 60, { mouse: [0.5, 0.5] }), 1280, 720)[0]!.touch.touchLine, "離したあとは、前の場所とつながらない").toEqual([0, 0, 0, 0]);
  pace.feel(0);
  pace.feel(1);
  expect(pace.laps(clock(6 / 60, { mouse: [1, 0.5] }), 1280, 720)[0]!.touch.touchLine, "1コマの間に離して触り直しても、つながない").toEqual([1280 / 720, 0, 1280 / 720, 0]);
  pace.feel(2);
  expect(pace.laps(clock(6 / 60 + 0.001), 1280, 720), "まだ進める時刻ではない").toEqual([]);
  expect(pace.laps(clock(7 / 60), 1280, 720)[0]!.touch.touchHow, "1コマの間に押して離しても、押したことが届く").toEqual([1, 1]);
  expect(pace.laps(clock(8 / 60), 1280, 720)[0]!.touch.touchHow).toEqual([1, 0]);
  expect(pace.laps(clock(60), 1280, 720).length, "長く止まっていたあとも、まとめて進めすぎない").toBe(4);
  pace.restart();
  expect(pace.laps(clock(1 / 60), 1280, 720).length).toBe(1);
});
test("押すと反応するのは、「押す強さ」が 0 でない跡の箱が、画面につながっているときだけ", () => {
  const set = (push: number): Effect => ({ ...frost, nodes: frost.nodes.map((n) => (n === finger ? { ...n, values: { ...n.values, push } } : n)) });
  expect(TOUCHES.map(clickable)).toEqual([true, true, true]);
  expect([clickable(set(0.2)), clickable(set(0))]).toEqual([true, false]);
  expect(clickable({ ...set(0), wires: [...frost.wires, { from: 1, out: "out", to: finger.id, slot: "push" }] }), "線で受け取る").toBe(true);
  expect(clickable({ ...frost, wires: [] }), "画面につながっていない").toBe(false);
  const own = (body: string): Effect => ({ id: "x", name: "自分の箱", ...single("自分の箱", `float4 a(float2 uv, sampler2D lastFrame) { return tex2D(lastFrame, uv)${body}; }`, "", "hlsl") });
  expect([clickable(own(" + touch(uv, 0.1).y")), clickable(own(" * 0.9"))]).toEqual([true, false]);
  expect(SAMPLES.filter(clickable).length).toBe(3);
});
test("お手本の指は、画面の中を1回なぞる。一覧の絵は、なぞり終わったころに撮る", () => {
  const path = Array.from({ length: 300 }, (_, i) => guide(i / 60)), on = path.filter((h) => h.touch);
  expect(on.length).toBeGreaterThan(90);
  for (const { mouse: [x, y] } of on) expect(x > 0.1 && x < 0.9 && y > 0.1 && y < 0.9).toBe(true);
  expect([path[0]!.touch, path.at(-1)!.touch]).toEqual([0, 0]);
  const last = path.findLastIndex((h) => h.touch) / 60;
  for (const e of [...TOUCHES, { id: "x", name: "跡", ...single("跡", trace.code, "box:trace", "hlsl") } as Effect]) expect([touchable(e), shotOf(e) > last]).toEqual([true, true]);
});
test("HTML に書き出すと、覚える箱を進めるコードも入る。要らないものには入らない", () => {
  const out = (e: Effect) => { const r = toHtml(e); if ("problem" in r) throw new Error(r.problem); return r.html; };
  const html = out(frost), plain = out({ id: "x", name: "波紋", ...single("波紋", PARTS[0]!.code, "box:ripple", "hlsl") });
  for (const s of [`{ 番号: ${finger.id}, 覚える: true }`, `id="shader-${finger.id}"`, 'id="shader-copy"', "const 触れる = true;", "touch-action: none", "const 進める ="]) expect(html, s).toContain(s);
  for (const s of ["const 触れる = false;", "touch-action: manipulation"]) expect(plain, s).toContain(s);
  expect(plain).not.toContain("const 進める =");
  expect(soloOf({ ...frost, nodes: [finger], wires: [] })).toBeNull();
});
