// 開いているウィンドウの場所（ADR 0052）：見えている上のふち・地面・使うエフェクトの見分け。
import { expect, test } from "vitest";
import { catchesOf, touchable, type Effect } from "../engine/effect";
import { liveWires, nodeOf, single } from "../engine/graph";
import { toHtml } from "../engine/page";
import { PARTS } from "../engine/parts";
import { PILES, SAMPLES } from "../engine/samples";
import { memoryShader, screenShader } from "../engine/shader";
import { DEMO, floorOf, LEDGES, ledgesOf, usesWindows, type Rect } from "../engine/windows";

/** [左はし, 右はし, 高さ] の並び。空きは除く */
const ledges = (rects: Rect[]) => { const all = [...ledgesOf(rects, 1, 1)]; return Array.from({ length: LEDGES }, (_, i) => all.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 100) / 100)).filter(([a, z]) => z! > a!); };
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
  expect(SAMPLES.filter(usesWindows)).toEqual(PILES);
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
  expect(out(plain)).toContain("const ウィンドウのふち = () => ({});");
  expect(PARTS.filter((p) => usesWindows({ ...single(p.name, p.code, p.id, p.kind === "js" ? "js" : "hlsl") })).map((p) => p.name)).toEqual(["積もる"]);
});
