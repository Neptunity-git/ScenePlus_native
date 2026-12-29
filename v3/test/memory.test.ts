// 前のコマを覚える箱（ADR 0049）：読み取り・シェーダーの組み立て・進める刻み・書き出し。
import { expect, test } from "vitest";
import { catchesOf, shotOf, touchable, type Effect } from "../engine/effect";
import { boxOf, costOf, keeps, liveWires, nodeOf, portsOf, single, soloOf } from "../engine/graph";
import { Pace } from "../engine/memory";
import type { Clock } from "../engine/net";
import { toHtml } from "../engine/page";
import { PARTS } from "../engine/parts";
import { SAMPLES, stuffOf, TOUCHES } from "../engine/samples";
import { faceShader, memoryShader, screenShader, tryShader } from "../engine/shader";
import { guide, Mouse, type Hand, type Touch } from "../engine/touch";

const trace = PARTS.find((p) => p.id === "box:trace")!, frost = TOUCHES[0]!, finger = frost.nodes.find(keeps)!;
const hlsl = (code: string) => ({ kind: "hlsl" as const, code });

test("lastFrame という絵の入口があれば、覚える箱。線はつなげず、つまみにも出ない", () => {
  expect(keeps(trace)).toBe(true);
  expect(boxOf(trace).inputs.map((a) => a.name)).toEqual(["size", "stroke", "push", "undo", "burst", "scroll", "back", "blur", "drip"]);
  expect(portsOf(trace).map((a) => a.type)).not.toContain("image");
  expect(PARTS.filter(keeps).map((p) => p.name)).toEqual(["触った跡", "積もる"]);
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
  const clock = (time: number, more: Partial<Clock> = {}): Clock => ({ time, keyTime: time, keyCount: 1, keyHeld: 0, keyPlace: [0.5, 0.5], endTime: 0, mouse: [0.5, 0.5], touch: 1, wheel: 0, ...more });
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
  expect(first!.touch).toEqual({ touchLine: [-1280 / 720, 1, 1280 / 720, -1], touchHow: [1, 1, 0, 0] });
  expect(second!.touch.touchLine).toEqual([1280 / 720, -1, 1280 / 720, -1]);
  pace.laps(clock(4 / 60, { touch: 0 }), 1280, 720);
  expect(pace.laps(clock(5 / 60, { mouse: [0.5, 0.5] }), 1280, 720)[0]!.touch.touchLine, "離したあとは、前の場所とつながらない").toEqual([0, 0, 0, 0]);
  pace.lift();
  expect(pace.laps(clock(6 / 60, { mouse: [1, 0.5] }), 1280, 720)[0]!.touch.touchLine, "1コマの間に離して触り直しても、つながない").toEqual([1280 / 720, 0, 1280 / 720, 0]);
  const how = (touch: Touch, at: number) => pace.laps(clock(at / 60, { touch }), 1280, 720)[0]!.touch.touchHow;
  expect([how(1, 7), how(3, 8), how(4, 9), how(0, 10)], "右ボタンの間は、なぞったことにしない").toEqual([[1, 0, 0, 0], [0, 0, 1, 0], [1, 0, 0, 1], [0, 0, 0, 0]]);
  expect(pace.laps(clock(60), 1280, 720).length, "長く止まっていたあとも、まとめて進めすぎない").toBe(4);
  pace.restart();
  expect(pace.laps(clock(1 / 60), 1280, 720).length).toBe(1);
});
test("マウスのうち受け取るのは、画面につながっている箱が使っていて、強さが 0 でないものだけ", () => {
  const by = (e: Effect) => catchesOf(e).map((c) => c.by).join(), set = (values: Record<string, number>): Effect => ({ ...frost, nodes: frost.nodes.map((n) => (n === finger ? { ...n, values: { ...n.values, ...values } } : n)) });
  expect(TOUCHES.map(by)).toEqual(Array(3).fill("left,right,middle,wheel"));
  expect(catchesOf(frost).map((c) => c.label)).toEqual(["押す強さ", "右クリックで戻す", "ホイールクリックで広げる", "ホイールで太さが変わる"]);
  expect([by(set({ push: 0 })), by(set({ undo: 0, burst: 0 })), by(set({ push: 0, undo: 0, burst: 0, scroll: 0 }))]).toEqual(["right,middle,wheel", "left,wheel", ""]);
  expect(by({ ...set({ push: 0 }), wires: [...frost.wires, { from: 1, out: "out", to: finger.id, slot: "push" }] }), "線で受け取る").toContain("left");
  expect(by({ ...frost, wires: [] }), "画面につながっていない").toBe("");
  const own = (body: string): Effect => ({ id: "x", name: "自分の箱", ...single("自分の箱", `float4 a(float2 uv, sampler2D lastFrame) { return tex2D(lastFrame, uv)${body}; }`, "", "hlsl") });
  expect([by(own(" + touch(uv, 0.1).y")), by(own(" + touchRight(uv, 0.1)")), by(own(" * 0.9 // mouseWheel"))]).toEqual(["left", "right", ""]);
  expect(SAMPLES.filter((e) => catchesOf(e).length).length).toBe(3);
  // ホイールは、覚える箱でなくても使える
  const wheel = PARTS.find((p) => p.id === "box:wheel")!, ripple = PARTS.find((p) => p.id === "box:ripple")!, one = single("波紋", ripple.code, ripple.id, "hlsl");
  const wired: Effect = { id: "x", name: "回す", nodes: [...one.nodes, { ...one.nodes[0]!, id: 9, name: "ホイール", base: wheel.id, code: wheel.code }], wires: [...one.wires, { from: 9, out: "out", to: 1, slot: "wide" }] };
  expect([boxOf(ripple).inputs.some((a) => a.name === "wide"), by(wired), by({ ...wired, wires: one.wires })]).toEqual([true, "wheel", ""]);
  expect(by({ id: "x", name: "js", ...single("js", "function draw(ctx, mouseWheel) { ctx.fillRect(0, 0, mouseWheel, 9); }") })).toBe("wheel");
});
test("マウスの知らせを、コマごとの様子にする", () => {
  const m = new Mouse(), say = (now: number, more: Partial<Hand> = {}) => m.hear({ mouse: [0.5, 0.5], touch: 1, wheel: 0, ...more }, now);
  m.restart([0.5, 0.5], 0);
  expect(m.at(10).touch, "置いてあっただけのマウス").toBe(0);
  say(20);
  say(30, { touch: 2 });
  say(31);
  expect([m.at(40).touch, m.at(125).touch, m.at(140).touch], "1コマの間に離しても、0.1秒は押したことにする").toEqual([2, 2, 1]);
  say(200, { touch: 3 });
  expect(m.at(900).touch, "押し続けている間は、ずっと").toBe(3);
  say(1000);
  expect(m.at(1001).touch, "右ボタンを離したら、動かすまで、なぞったことにしない").toBe(0);
  say(1010, { mouse: [0.51, 0.5] });
  expect(m.at(1011).touch).toBe(0);
  say(1020, { mouse: [0.55, 0.5] });
  expect(m.at(1021).touch).toBe(1);
  say(1100, { wheel: 3 });
  const some = m.at(1110).wheel;
  expect([some > 0 && some < 3, m.at(3000).wheel > 2.99], "なめらかに追いつく").toEqual([true, true]);
  say(3000, { wheel: 40 });
  m.at(6000);
  say(6000, { wheel: -1 });
  expect(m.at(9000).wheel, "回しすぎても、すぐに戻せる").toBeCloseTo(9);
  m.restart([0.1, 0.2], 9000);
  expect(m.at(9001)).toEqual({ mouse: [0.1, 0.2], touch: 0, wheel: 0 });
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
  for (const s of [`{ 番号: ${finger.id}, 覚える: true }`, `id="shader-${finger.id}"`, 'id="shader-copy"', "const 触れる = true;", "const 受け取る = { right: true, middle: true, wheel: true };", "touch-action: none", "const 進める ="]) expect(html, s).toContain(s);
  for (const s of ["const 触れる = false;", "const 受け取る = { };", "touch-action: manipulation"]) expect(plain, s).toContain(s);
  expect(plain).not.toContain("const 進める =");
  expect(soloOf({ ...frost, nodes: [finger], wires: [] })).toBeNull();
});
