// 開いているウィンドウの場所（ADR 0052）：見えている上のふち・地面・使うエフェクトの見分け。
import { expect, test } from "vitest";
import { catchesOf, touchable, type Effect } from "../engine/effect";
import { liveWires, nodeOf, single } from "../engine/graph";
import { JsBox } from "../engine/net";
import { toHtml } from "../engine/page";
import { PARTS } from "../engine/parts";
import { PILES, SAMPLES } from "../engine/samples";
import { memoryShader, screenShader } from "../engine/shader";
import { between, DEMO, Drift, floorOf, footing, LEDGES, ledgesOf, pilesUp, usesWindows, type Rect } from "../engine/windows";

/** [左はし, 右はし, 高さ] の並び。空きは除く */
const ledges = (rects: Rect[]) => { const all = [...ledgesOf(rects, 1, 1)]; return Array.from({ length: LEDGES }, (_, i) => all.slice(i * 4, i * 4 + 3).map((v) => Math.round(v * 100) / 100)).filter(([a, z]) => z! > a!); };
const BAR: Rect = [0, 0.96, 1, 1];

test("手前のウィンドウに隠れた所は、上のふちにしない", () => {
  expect(ledges([[0.25, 0.5, 0.75, 0.9]])).toEqual([[-0.49, 0.49, 0]]);
  expect(ledges([[0.4, 0.2, 0.6, 0.8], [0.1, 0.5, 0.9, 0.9]]), "真ん中だけ隠れたら、左右の2本").toEqual([[-0.19, 0.19, 0.6], [-0.79, -0.2, 0], [0.2, 0.79, 0]]);
  expect(ledges([[0, 0, 1, 1], [0.1, 0.5, 0.9, 0.9]]), "全画面のウィンドウの後ろ").toEqual([]);
  expect(ledges([[-0.2, 0.5, 0.5, 0.9]]), "画面からはみ出した分").toEqual([[-1, -0.01, 0]]);
  expect(ledges(Array.from({ length: 40 }, (_, i): Rect => [0.1, 0.9 - i * 0.02, 0.9, 0.95 - i * 0.02])).length, "多すぎたら、奥のものは使わない").toBe(LEDGES);
});
test("タスクバーは、地面になる。全画面のウィンドウにおおわれていたら、画面の下が地面", () => {
  expect(floorOf([BAR], 1)).toBeCloseTo(-0.92);
  expect(ledges([BAR]), "タスクバーに、二重に積もらない").toEqual([]);
  expect([floorOf([], 1), floorOf([[0, 0, 1, 1], BAR], 1)]).toEqual([-1, -1]);
  expect(floorOf([[0, 0, 1, 0.96], BAR], 1), "最大化したウィンドウは、タスクバーをおおわない").toBeCloseTo(-0.92);
});
test("ウィンドウの場所を使うのは、積もるものだけ。クリックは受け取らない", () => {
  expect([SAMPLES.filter(usesWindows), SAMPLES.filter(pilesUp)]).toEqual([PILES, PILES]);
  for (const e of PILES) expect([touchable(e), catchesOf(e)], `${e.name}：出ている間も、ウィンドウをつかんで動かせる`).toEqual([true, []]);
  const note: Effect = { id: "x", name: "x", ...single("x", "float4 a(float2 uv) { return float4(1.0, 1.0, 1.0, 1.0); } // windowTop", "", "hlsl") };
  expect(usesWindows(note), "コメントに書いただけ").toBe(false);
});
test("ウィンドウの場所の道具は、使うシェーダーと、書き出した HTML にだけ入る", () => {
  const snow = PILES[0]!, wire = liveWires(snow).find((w) => nodeOf(snow, w.to)!.kind === "screen")!, plain = SAMPLES[0]!;
  for (const s of [memoryShader(snow, snow.nodes[0]!), screenShader(snow, wire)]) expect(s.split("float windowTop(vec2 uv)").length).toBe(2);
  expect(screenShader(plain, liveWires(plain)[0]!)).not.toContain("windowTop");
  const out = (e: Effect) => { const r = toHtml(e); if ("problem" in r) throw new Error(r.problem); return r.html; };
  expect(out(snow)).toContain(`const ウィンドウ = ${JSON.stringify(DEMO)};`);
  expect(out(plain)).toContain("const ウィンドウのふち = () => ({}), ウィンドウの動き = ウィンドウのふち;");
  expect(PARTS.filter((p) => usesWindows({ ...single(p.name, p.code, p.id, p.kind === "js" ? "js" : "hlsl") })).map((p) => p.name)).toEqual(["積もる"]);
});
test("ウィンドウが動いた分は、絵の点にそろえて渡す", () => {
  const drift = new Drift(), at = (x: number, y = 0.5): Rect[] => [[0.1, 0.2, 0.2, 0.3], [x, y, x + 0.4, y + 0.3]];
  const go = (r: readonly Rect[]) => { const o = drift.step(r, 1, 1); return { which: o["windowLedge[0]"].four[7], ride: [...o["windowRide[0]"].four.slice(4, 6)].map((v) => Math.round(v * 180 * 1000) / 1000), speed: [...o["windowSpeed[0]"].four.slice(4, 8)] }; };
  expect(go(at(0.3)), "初めは、動いていない").toEqual({ which: 1, ride: [0, 0], speed: [0, 0, 0, 0] });
  expect([go(at(0.35)).ride, go(at(0.40)).ride]).toEqual([[18, 0], [18, 0]]);
  const small = Array.from({ length: 40 }, (_, i) => go(at(0.40 + (i + 1) * 0.001)).ride[0]!);
  expect(small.every(Number.isInteger) && small.reduce((a, b) => a + b, 0), "少しずつ動いても、足すと合う（0.04 = 14.4点）").toBe(14);
  expect(go(at(0.44, 0.4)).ride, "上へ動くと +").toEqual([0, 36]);
  expect(go([at(0.44, 0.4)[1]!, [0.7, 0.1, 0.9, 0.2]]).ride, "重なりの順が変わっても、別のウィンドウの動きにしない").toEqual([0, 0]);
});
test("急に動いたかは、場所の知らせにむらがあっても、まちがえない", () => {
  // 本物と同じように、場所は 1/60 秒より少し細かい間隔で届くので、コマごとに進む分が、多かったり少なかったりする。幅 2560 の画面で、px 点を seconds 秒で動かす
  const sudden = (px: number, seconds: number) => {
    const drift = new Drift();
    return Math.max(...Array.from({ length: 120 }, (_, i) => {
      const t = Math.min((Math.floor(i / 60 / 0.0156) * 0.0156) / seconds, 1), x = 0.1 + (Math.round(px * t * t * (3 - 2 * t))) / 2560;
      return Math.abs(drift.step([[x, 0.5, x + 0.3, 0.8]], 16 / 9, 1)["windowSpeed[0]"].four[2]!);
    }));
  };
  expect(sudden(600, 1.2), "ゆっくり。くずれやすさがはじめの値なら、0.42 から落ち始める（parts/pile.hlsl の grip）").toBeLessThan(0.42);
  expect(sudden(1200, 0.3), "急").toBeGreaterThan(3);
});
test("コマの間のウィンドウの場所は、つないで進める。開いたり閉じたりしたら、今のまま", () => {
  const a: Rect[] = [[0, 0, 0.2, 0.2]], b: Rect[] = [[0.2, 0.1, 0.4, 0.3]];
  expect(between(a, b, 0.5)[0]!.map((v) => Math.round(v * 100) / 100)).toEqual([0.1, 0.05, 0.3, 0.25]);
  expect([between(a, b, 1), between([], b, 0.5)]).toEqual([b, b]);
});

/** 足もとが点の、重さのあるもの。頼む文（studio/ask/windows.md）の手本と同じ動かし方 */
const WALKER = `const p = { x: 640, y: -20, vy: 0 };
function draw(ctx, w, h, dt, windowTop, windowMove) {
  const m = windowMove(p.x, p.y);
  p.x += m.x;
  p.y += m.y;
  p.vy += 1800 * dt;
  const far = windowTop(p.x, p.y), fall = p.vy * dt;
  if (fall >= far) { p.y += far; p.vy = 0; }
  else p.y += fall;
  (globalThis.seen ??= []).push([p.x, p.y].map(Math.round).join());
  ctx.fillRect(p.x - 9, p.y - 18, 18, 18);
}`;
const js = (code: string): Effect => ({ id: "x", name: "x", ...single("x", code) });

test("JavaScript の箱に渡すふちは、描く場所と同じ数え方。隠れた所と、タスクバーも同じ", () => {
  const far = (rects: Rect[], x: number, y: number) => Math.round(footing(rects, rects, 1280, 720).windowTop(x, y));
  const one: Rect[] = [[0.25, 0.5, 0.75, 0.9]];
  expect([far(one, 640, 100), far(one, 100, 100), far(one, 640, 400)], "ふちまで・横の外・ふちより下").toEqual([260, 620, 320]);
  expect(far(one, 640, 361), "端数で少し下にいても、立っている").toBe(-1);
  expect(far([[0.4, 0.2, 0.6, 0.8], [0.1, 0.5, 0.9, 0.9]], 640, 200), "手前のウィンドウに隠れたふちには、乗らない").toBe(520);
  expect(far([BAR], 640, 100)).toBe(Math.round(720 * 0.96) - 100);
  expect(far([], 640, 900), "画面の下より下").toBeGreaterThan(9999);
});
test("立っているウィンドウが動いた分だけを返す", () => {
  const was: Rect[] = [[0.1, 0.1, 0.2, 0.2], [0.25, 0.5, 0.75, 0.9]], now: Rect[] = [[0.35, 0.4, 0.85, 0.8], [0.1, 0.1, 0.2, 0.2]], move = (x: number, y: number) => { const m = footing(was, now, 1280, 720).windowMove(x, y); return [m.x, m.y].map(Math.round); };
  expect([move(640, 360), move(640, 300), move(170, 72)], "立っている・浮いている・動いていない窓（重なりの順が変わった）").toEqual([[128, -72], [0, 0], [0, 0]].map((m) => m.map((v) => v + 0)));
  expect(footing(was, [was[0]!], 1280, 720).windowMove(640, 360), "閉じた").toEqual({ x: 0, y: 0 });
});
test("JavaScript の箱で、着地して、ウィンドウと一緒に動き、閉じると落ちる", () => {
  const box = new JsBox(js(WALKER).nodes[0]!, { canvas: { width: 1280, height: 720 }, reset() {}, scale() {}, fillRect() {} } as unknown as OffscreenCanvasRenderingContext2D), seen = ((globalThis as { seen?: string[] }).seen = []) as string[];
  box.restart();
  const run = (from: number, to: number, at: (t: number) => Rect[]) => { for (let i = from; i < to; i++) box.paint({ time: i / 60, keyTime: i / 60, keyCount: 1, keyHeld: 0, keyPlace: [0.5, 0.5], endTime: 0, mouse: [0.5, 0.5], touch: 0, wheel: 0, windows: at(i / 60) }); return seen.at(-1); };
  expect(run(0, 90, () => [[0.25, 0.5, 0.75, 0.9]]), "上のふちに着地").toBe("640,360");
  expect(run(90, 150, (t) => { const k = t - 1.5; return [[0.25 + 0.1 * k, 0.5 - 0.2 * k, 0.75 + 0.1 * k, 0.9 - 0.2 * k]]; }), "右上へ動くと、一緒に動く").toBe("766,218");
  expect(run(150, 260, () => []), "閉じると、画面の下まで落ちる").toBe("766,720");
});
test("ウィンドウの場所を使う JavaScript の箱は、1つだけの作品でも、混ざった作品でも、書き出せる", () => {
  const out = (e: Effect) => { const r = toHtml(e); if ("problem" in r) throw new Error(r.problem); return r.html; }, e = js(WALKER);
  expect([usesWindows(e), pilesUp(e), touchable(e)]).toEqual([true, false, false]);
  expect(out(e)).toContain("足もと(今).windowTop, 足もと(今).windowMove)");
  expect(out(e)).toContain(`const ウィンドウ = ${JSON.stringify(DEMO)};`);
  expect(out(js("function draw(ctx, w) { ctx.fillRect(0, 0, w, 9); }"))).not.toContain("ウィンドウ");
});
