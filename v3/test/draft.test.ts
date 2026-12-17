import { expect, test } from "vitest";
import { howOf } from "../engine/effect";
import { boxOf, liveWires, nodeOf, type Graph } from "../engine/graph";
import { demoOf, PARTS, starter } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { readCode, toCode } from "../studio/code";
import { askText, GUIDE, onlyCode, readDraft, toDraft } from "../studio/draft";
import { setCode, setValue } from "../studio/edit";

const wires = (g: Graph) => liveWires(g).map((w) => `${nodeOf(g, w.from)!.name}.${w.out}>${nodeOf(g, w.to)!.name}.${w.slot}`).sort();
const boxes = (g: Graph) => g.nodes.map(({ name, kind, code, values, to }) => ({ name, kind, code, values, to })).sort((a, b) => (a.name < b.name ? -1 : 1));
const HEART = `はい、こちらです。
\`\`\`hlsl
// 名前: どきどきハート
// 箱: キー
// 箱: ハート
// どきどきするハートの絵
float4 heart(
  float2 uv,
  float3 tint,  // 色 = #ff3366：ハートの色
  float size    // 大きさ 0..2 = 0.8：1 で画面いっぱいになる
) {
  return float4(tint, 1.0) * step(length(uv), size);
}
// 箱: 光らせる
// つなぐ: キー.はじけ -> ハート.大きさ   // 叩くと大きくなる
// つなぐ: ハート -> 光らせる
// つなぐ: 光らせる -> 画面
// 値: ハート.大きさ = 0.5..1.2
// 値: 光らせる.強さ = 2
// 出し方: 押している間、演出 1.5 秒
\`\`\`
楽しんでください！`;

test("AI の答えを、箱とつながりにする", () => {
  const d = readDraft(HEART)!;
  expect([d.name, d.notes, d.show]).toEqual(["どきどきハート", [], { mode: "hold", seconds: null, out: 1.5 }]);
  expect(wires(d.graph)).toEqual(["キー.pop>ハート.size", "ハート.out>光らせる.picture", "光らせる.out>画面.picture"].sort());
  const heart = d.graph.nodes.find((n) => n.name === "ハート")!;
  expect([heart.values, heart.to, heart.base, heart.kind]).toEqual([{ size: 0.5 }, { size: 1.2 }, "", "hlsl"]);
  expect(new Set(d.graph.nodes.map((n) => n.x)).size, "左から右へ並ぶ").toBe(4);
});
test("コードの見た目でも、そのまま読める", () => {
  const { graph } = readDraft(HEART)!, { text, names } = toCode(graph);
  expect("next" in readCode(text, graph, names)).toBe(true);
});
test("読めないところは飛ばして知らせ、読めたところだけで動かす", () => {
  const d = readDraft(HEART.replace("// つなぐ: 光らせる -> 画面", "// つなぐ: 光らす -> 画面").replace("ハート.大きさ = 0.5..1.2", "ハート.大きさ = 0.5..9").replace("// 値: 光らせる.強さ = 2", "// 値: 光らせる.つよさ = 2\n// 箱: なぞ"))!;
  expect(d.notes).toEqual(["箱「なぞ」は、用意された箱ではなく、コードもありません", "線「光らす -> 画面」：「光らす」という箱がありません", "値「ハート.大きさ = 0.5..9」：0〜2 に収めました", "値「光らせる.つよさ = 2」：その名前の値がありません", "画面につなぐ行が読めなかったので、「光らせる」をつなぎました"]);
  expect(wires(d.graph)).toContain("光らせる.out>画面.picture");
});
test("形の違い・輪になる線は、つながない", () => {
  const d = readDraft("// 箱: 波紋\n// 箱: 動かす\n// 箱: 万華鏡\n// つなぐ: 波紋 -> 動かす.横\n// つなぐ: 動かす -> 万華鏡\n// つなぐ: 万華鏡 -> 動かす\n// つなぐ: 万華鏡 -> 画面")!;
  expect(d.notes.length).toBe(2);
  expect(wires(d.graph)).toEqual(["動かす.out>万華鏡.picture", "万華鏡.out>画面.picture"].sort());
});
test("コードが1つだけの答えは、箱1つにする。コードが無ければ、読めない", () => {
  const js = readDraft("```js\nfunction draw(ctx, w, h) {\n  ctx.fillRect(0, 0, w, h);\n}\n```")!, hlsl = readDraft("float4 f(float2 uv) { return 0.0; }")!;
  expect([js.graph.nodes[0]!.kind, wires(js.graph)]).toEqual(["js", ["AIの箱.out>画面.picture"]]);
  expect([hlsl.graph.nodes[0]!.kind, hlsl.graph.wires.length]).toEqual(["hlsl", 1]);
  expect(readDraft("すみません、作れません。")).toBe(null);
  expect(onlyCode("直しました。\n```hlsl\n// 箱: 波紋\nfloat4 f(float2 uv) {\n  return 0.0;\n}\n```\nどうぞ")).toEqual({ kind: "hlsl", code: "float4 f(float2 uv) {\n  return 0.0;\n}" });
});
test("AI に渡す書き方にして、読み直しても、同じもの", () => {
  const wave = starter(), ripple = wave.nodes.find((n) => n.name === "波紋")!, own = setCode(setValue(wave, ripple.id, boxOf(ripple).inputs[1]!, 7), ripple.id, ripple.code.replace("6.28", "3.14"));
  for (const g of [wave, own, ...SAMPLES, ...PARTS.map(demoOf)].map((g) => ({ name: "ため し", show: {}, ...g }))) {
    const text = toDraft(g), d = readDraft("```\n" + text + "\n```")!;
    if (!g.nodes.some((n) => n.kind === "screen")) { expect(d.notes.filter((n) => !n.includes("画面に")), text).toEqual([]); continue; }
    expect(d.notes, text).toEqual([]);
    expect(boxes(d.graph).map((b) => ({ ...b, to: 0 })), text).toEqual(boxes(g).map((b) => ({ ...b, to: 0 })));
    expect(wires(d.graph), text).toEqual(wires(g));
    expect(howOf(d.graph, d.show), text).toMatchObject({ mode: howOf(g, g.show).mode, seconds: howOf(g, g.show).seconds });
    expect(d.name).toBe(g.name);
  }
});
test("頼む文には、箱の一覧・点滅の注意・お願いが入る", () => {
  for (const p of PARTS.filter((x) => x.cat !== "own")) expect(GUIDE).toContain(`- ${p.name}：`);
  expect(GUIDE).not.toContain("{{");
  expect(GUIDE).toContain("点滅させない");
  expect(askText("ハートがほしい")).toMatch(/# お願い\nハートがほしい\n$/);
  expect(askText("ゆっくり", { name: "あ", ...starter() })).toContain("# いまのエフェクト\n```\n// 名前: あ\n// 箱: ゆらぎ");
});
