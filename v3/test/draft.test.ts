import { expect, test } from "vitest";
import { howOf } from "../engine/effect";
import { boxOf, liveWires, nodeOf, toOf, valueOf, type Graph } from "../engine/graph";
import { demoOf, PARTS, starter } from "../engine/parts";
import { PILES, SAMPLES, TOUCHES } from "../engine/samples";
import { readCode, toCode } from "../studio/code/code";
import { CODE_FIRST, CODE_LAST } from "../studio/ask/answer";
import { askChangeHtml, askNewHtml } from "../studio/ask/html";
import { askChangeText, askNewText, withoutTools } from "../studio/ask/material";
import { askFixBox, askNewBox } from "../studio/ask/newbox";
import { askAgainText, askBoxText, askText, fixText, GUIDE, lostWires, onlyCode, readBox, readDraft, toDraft } from "../studio/ask/draft";
import { setCode, setValue } from "../studio/editor/edit";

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
  const d = readDraft(HEART.replace("// つなぐ: 光らせる -> 画面", "// つなぐ: 光らす -> 画面").replace("// 値: 光らせる.強さ = 2", "// 値: 光らせる.強さ = 99\n// 値: 光らせる.つよさ = 2\n// 箱: なぞ"))!;
  expect(d.notes).toEqual(["箱「なぞ」は、用意された箱ではなく、コードもありません", "線「光らす -> 画面」：「光らす」という箱がありません", "値「光らせる.強さ = 99」：0〜4 に収めました", "値「光らせる.つよさ = 2」：その名前の値がありません", "画面につなぐ行が読めなかったので、「光らせる」をつなぎました"]);
  expect(wires(d.graph)).toContain("光らせる.out>画面.picture");
});
test("AI が作った箱の値が、自分で書いた範囲の外なら、範囲を広げる", () => {
  // 2026-12-17 の「びっくり箱」：範囲を 1..8 と書いた箱に、0.2..1.5 を入れていた
  const d = readDraft(HEART.replace("大きさ 0..2 = 0.8", "大きさ 1..8 = 4").replace("= 0.5..1.2", "= 0.2..1.5"))!, heart = d.graph.nodes.find((n) => n.name === "ハート")!;
  expect([d.notes, heart.values, heart.to]).toEqual([[], { size: 0.2 }, { size: 1.5 }]);
  expect(boxOf(heart).inputs[1]).toMatchObject({ label: "大きさ", min: 0.2, max: 8, def: 4, tip: "1 で画面いっぱいになる" });
  // 範囲を書いていない値は、広げようがないので、0〜1 に収める
  expect(readDraft(HEART.replace("大きさ 0..2 = 0.8", "大きさ = 0.8"))!.notes).toEqual(["値「ハート.大きさ = 0.5..1.2」：0〜1 に収めました"]);
});
test("線をつないでいない値に、幅が書いてあったら、初めの値のままにする", () => {
  const d = readDraft(HEART.replace(/\/\/ つなぐ: キー.*\n/, ""))!;
  expect(d.notes[0]).toBe("値「ハート.大きさ = 0.5..1.2」：線がつながっていないので、初めの値（0.8）のままにしました");
  expect(d.graph.nodes.find((n) => n.name === "ハート")).toMatchObject({ values: {}, to: {} });
});
test("形の違い・輪になる線は、つながない", () => {
  const d = readDraft("// 箱: 波紋\n// 箱: 動かす\n// 箱: 万華鏡\n// つなぐ: 波紋 -> 動かす.横\n// つなぐ: 動かす -> 万華鏡\n// つなぐ: 万華鏡 -> 動かす\n// つなぐ: 万華鏡 -> 画面")!;
  expect(d.notes.length).toBe(3);
  expect(wires(d.graph), "つなげなかった波紋は、重ねて出す").toEqual(["動かす.out>万華鏡.picture", "万華鏡.out>重ねる.front", "波紋.out>重ねる.back", "重ねる.over>画面.picture"].sort());
});
test("コードが1つだけの答えは、箱1つにする。コードが無ければ、読めない", () => {
  const js = readDraft("```js\nfunction draw(ctx, w, h) {\n  ctx.fillRect(0, 0, w, h);\n}\n```")!, hlsl = readDraft("float4 f(float2 uv) { return 0.0; }")!;
  expect([js.graph.nodes[0]!.kind, wires(js.graph)]).toEqual(["js", ["AIの箱.out>画面.picture"]]);
  expect([hlsl.graph.nodes[0]!.kind, hlsl.graph.wires.length]).toEqual(["hlsl", 1]);
  expect(readDraft("すみません、作れません。")).toBe(null);
  expect(onlyCode("直しました。\n```hlsl\n// 箱: 波紋\nfloat4 f(float2 uv) {\n  return 0.0;\n}\n```\nどうぞ")).toEqual({ kind: "hlsl", code: "float4 f(float2 uv) {\n  return 0.0;\n}" });
});
/** 本物の生成AI の答え（2026-12-17）。見出しの頭の「//」が無く、絵の入口がない箱に絵をつないでいる */
const REAL = `箱: キー
箱: 虹の色
箱: 図形
箱: 図形2 = 図形
箱: 回転する幾何模様
// 幾何学模様がゆっくり回転しながら、幾重にも重なる芸術的なリングを描く
float4 geometryArt(
  float2 uv,
  float3 tint,        // 色 = #35d9ff：模様の基本色
  float size,         // 大きさ 0.1..1.5 = 0.85：模様全体の大きさ
  float rotation,     // 回転 0.0..6.28 = 0.0：模様の回転角度
  float complexity    // 細かさ 1.0..12.0 = 8.0：幾何模様の細かさ
) {
  float2 p = uv / size;
  float a = atan2(p.y, p.x) + rotation;
  float r = length(p);
  float sector = 6.2831853 / complexity;
  float angle = abs(frac(a / sector + 0.5) - 0.5) * sector;
  float d = abs(r - (0.42 + 0.12 * cos(angle * complexity)));
  float line = 1.0 - smoothstep(0.006, 0.018, d);
  float inner = 1.0 - smoothstep(0.008, 0.02, abs(r - 0.24));
  float outer = 1.0 - smoothstep(0.008, 0.02, abs(r - 0.68));
  float glow = exp(-d * 18.0) * 0.35;
  float alpha = saturate(line + inner + outer + glow);
  float3 col = tint * (0.65 + 0.35 * cos(a * 3.0 + r * 8.0));
  return float4(col * alpha, alpha);
}

箱: 波紋
箱: 光の粒
箱: 重ねる
箱: 光らせる

つなぐ: キー.はじけ -> 虹の色.虹のどこか
値: 虹の色.白っぽさ = 0.25
つなぐ: 虹の色.色 -> 図形.色
値: 図形.角の数 = 6
値: 図形.大きさ = 0.85
値: 図形.とがり = 0.65
値: 図形.回転 = 0.15
値: 図形.中をぬく = 0.8
つなぐ: 図形 -> 回転する幾何模様
つなぐ: キー.でたらめ -> 回転する幾何模様.回転
値: 回転する幾何模様.大きさ = 0.85
値: 回転する幾何模様.細かさ = 8.0

値: 波紋.色 = #35d9ff
値: 波紋.輪の数 = 5
値: 波紋.輪の太さ = 0.08
値: 波紋.広がり = 1.4

値: 光の粒.色 = #ff55cc
値: 光の粒.粒の数 = 12
値: 光の粒.粒の大きさ = 0.12
値: 光の粒.のぼる速さ = 0.25

つなぐ: 回転する幾何模様 -> 重ねる.うしろの絵
つなぐ: 波紋 -> 重ねる.手前の絵
値: 重ねる.手前の濃さ = 0.75
つなぐ: 重ねる.重ねた絵 -> 光らせる
値: 光らせる.広がり = 0.08
値: 光らせる.強さ = 1.2
つなぐ: 光らせる -> 画面

出し方: 叩くと 3 秒`;
test("見出しの頭の「//」が抜けていても、読める", () => {
  const d = readDraft(REAL)!;
  expect(d.graph.nodes.length).toBe(13);
  expect(d.notes).toEqual(["線「図形 -> 回転する幾何模様」：つなげる入口がありません", "「図形」「図形2」「光の粒」は、画面に届いていなかったので、「重ねる」でうしろに足しました。要らなければ、線を外してください"]);
  expect(d.show.seconds).toBe(3);
  expect(wires(d.graph)).toEqual(["キー.pop>虹の色.place", "虹の色.out>図形.tint", "キー.dice>回転する幾何模様.rotation", "回転する幾何模様.out>重ねる.back", "波紋.out>重ねる.front", "重ねる.over>光らせる.picture", "光らせる.out>重ねる2.front", "図形.out>重ねる2.back", "重ねる2.over>重ねる3.front", "図形2.out>重ねる3.back", "重ねる3.over>重ねる4.front", "光の粒.out>重ねる4.back", "重ねる4.over>画面.picture"].sort());
  const bare = readDraft(HEART.replace(/^\/\/ (名前|箱|つなぐ|値|出し方):/gm, "$1:"))!;
  expect(bare).toEqual(readDraft(HEART));
  expect(onlyCode("箱: あ\nfloat4 f(float2 uv) {\n  return 0.0;\n}")?.code).toBe("float4 f(float2 uv) {\n  return 0.0;\n}");
});
test("画面に届いていない絵は、重ねて画面に出す", () => {
  // 2026-12-17 の2回目の答えの形：図形・波紋・光の粒を作ったのに、画面には模様しかつないでいない
  const some = "// 箱: 万華鏡\n// 箱: 図形\n// 箱: 波紋\n// 箱: 重ねる\n// 箱: 光の粒\n// つなぐ: 図形 -> 重ねる.手前の絵\n// つなぐ: 波紋 -> 重ねる.うしろの絵\n";
  const d = readDraft(some + "// つなぐ: 万華鏡 -> 画面")!;
  expect(d.notes).toEqual(["「重ねる」「光の粒」は、画面に届いていなかったので、「重ねる」でうしろに足しました。要らなければ、線を外してください"]);
  expect(wires(d.graph)).toEqual(["図形.out>重ねる.front", "波紋.out>重ねる.back", "万華鏡.out>重ねる2.front", "重ねる.over>重ねる2.back", "重ねる2.over>重ねる3.front", "光の粒.out>重ねる3.back", "重ねる3.over>画面.picture"].sort());
  // 画面に何本もつないだとき：あとに書いたものが手前
  const many = readDraft("// 箱: 図形\n// 箱: 波紋\n// つなぐ: 図形 -> 画面\n// つなぐ: 波紋 -> 画面")!;
  expect(many.notes).toEqual(["画面につなげる絵は1枚なので、2枚を「重ねる」でまとめました"]);
  expect(wires(many.graph)).toEqual(["波紋.out>重ねる.front", "図形.out>重ねる.back", "重ねる.over>画面.picture"].sort());
  // 絵を出さない箱は、知らせるだけ
  expect(readDraft("// 箱: キー\n// 箱: 波紋\n// つなぐ: 波紋 -> 画面")!.notes).toEqual(["「キー」は、画面に届いていないので、何も起きません"]);
});
/** 本物の生成AI の5回目の答え（2026-12-17。「連打するとたまって、いっぱいになると爆発する」）から、絵の箱の中身を短くしたもの */
const CHARGE = `// 名前: 連打チャージ爆発
// 箱: 連打ゲージ
// 箱: 爆発タイミング
// 連打でエネルギーがたまり、満タンになると勢いよく爆発して火花が散る数
float charge(
  float amount,    // 爆発後の余韻 0.1..2 = 0.7：大きいほど余韻が長い
  out float burst  // 爆発の勢い：満タンになった瞬間に1になる
) {
  float cycle = frac(keyTime * 0.0 + keyCount * 0.0);
  float hit = saturate((keyTime - 0.0) * 0.0);
  burst = 0.0;
  return saturate(hit + cycle + amount * 0.0);
}
// 箱: 爆発の色
// ためている間は熱く赤くなり、爆発すると黄色から白へ変わる色
float3 fireColor(
  float charge,  // 充電量 0..1 = 0：満タンに近いほど明るくなる
  float burst    // 爆発の勢い 0..1 = 0：爆発時に白く輝く
) {
  float3 hot = lerp(float3(0.8, 0.04, 0.01), float3(1.0, 0.35, 0.02), charge);
  return lerp(hot, float3(1.0, 0.9, 0.55), burst);
}
// 箱: 爆発
// 火の玉がふくらんで消える
float4 explosion(
  float2 uv,
  float3 tint,    // 色 = #ff5a08：爆発の基本色
  float power     // 勢い 0..1 = 0.8：大きいほど爆発が大きくなる
) {
  float a = step(length(uv), saturate(keyTime / 0.16) * power);
  return float4(tint * a, a);
}
// 箱: 波紋
// 箱: 重ねる
// つなぐ: 連打ゲージ.ゲージ -> 爆発.勢い
// つなぐ: 爆発の色 -> 爆発.色
// つなぐ: 爆発 -> 重ねる.手前の絵
// つなぐ: 波紋 -> 重ねる.うしろの絵
// つなぐ: 重ねる.重ねた絵 -> 画面
// 値: 爆発.勢い = 0.15..1.0
// 出し方: 叩くと 3 秒`;
test("いつも同じものしか出さない、数や色の箱を知らせる", () => {
  expect(readDraft(CHARGE)!.notes).toEqual(["「爆発タイミング」は、画面に届いていないので、何も起きません", "「爆発タイミング」の出口「爆発の勢い」は、いつも同じ数なので、つないでも動きません", "「爆発の色」は、入口に何もつながっていないので、ずっと同じ色のままです"]);
  const one = (code: string, wire = "") => readDraft(`// 箱: 力\n${code}\n// 箱: キー\n// 箱: 波紋\n${wire}// つなぐ: 力 -> 波紋.広がり\n// つなぐ: キー.でたらめ -> 波紋.輪の太さ\n// つなぐ: 波紋 -> 画面`)!.notes;
  const half = "float f(\n  float a // もと 0..1 = 0：もとの数\n) {\n  return a * 0.05 + 0.5;\n}";
  expect(one(half)).toEqual(["「力」は、入口に何もつながっていないので、ずっと同じ数のままです"]);
  expect(one(half, "// つなぐ: キー.はじけ -> 力.もと\n")).toEqual([]);
  expect(one("float f() {\n  return keyTime * 0.0;\n}")).toEqual(["「力」は、式の中で 0 を掛けているので、思ったとおりに動かないかもしれません"]);
  expect(one("float f() {\n  return 1.0;\n}")).toHaveLength(1);
  // 場合で分けて、違う数を返すもの・あとから足すものは、動く
  expect(one("float f() {\n  if (keyTime < 0.5) return 1.0;\n  return 0.0;\n}")).toEqual([]);
  expect(one("void f(\n  out float a // 力：あ\n) {\n  a = 0.0;\n  a += exp(-keyTime);\n}")).toEqual([]);
});
test("口のコメントの書き方がゆれても、名前を読み取る", () => {
  const read = (lines: string) => boxOf({ kind: "js", code: `// あ\nfunction draw(\n  dt,\n${lines}\n) {\n  return { a: 0 };\n}` }).inputs.map((a) => [a.name, a.label, a.min, a.max, a.def, a.tip]);
  for (const note of ["進み 0..1 = 0：す", "進み 0〜1 = 0：す", "進み 0...1 = 0：す", "進み（0..1）= 0：す", "進み(0.0〜1.0) = 0：す", "進み0..1 = 0：す", "進み、0..1 ＝ 0：す", "「進み」 0..1 = 0：す", "●進み 0..1 = 0: す"]) expect(read(`  go // ${note}`), note).toEqual([["go", "進み", 0, 1, 0, "す"]]);
  expect(read("  go // 進み 0..4：す"), "初めの値が無ければ、まん中").toEqual([["go", "進み", 0, 4, 2, "す"]]);
  expect(read("  // 進み 0..1 = 0：す\n  go"), "説明が、上の行にある").toEqual([["go", "進み", 0, 1, 0, "す"]]);
  expect(read("  go = 0.2, // 進み 0..1：す\n  size = 3 /* 大きさ 1..5 = 4：お */")).toEqual([["go", "進み", 0, 1, 0.2, "す"], ["size", "大きさ", 1, 5, 4, "お"]]);
  expect(boxOf({ kind: "hlsl", code: "void f(\n  float3 c, // 色2 = #ff0000：あ\n  out float go // 進み 0〜1：い\n) {\n}" })).toMatchObject({ inputs: [{ label: "色2", type: "color", def: "#ff0000" }], outputs: [{ label: "進み", tip: "い" }] });
});
/** 本物の生成AI の6回目の答え（2026-12-17）の注意から、形だけを起こしたもの。ためる箱の数を、無い名前の入口につないでいた */
const lost = (args: string, wires = "") => readDraft(`// 箱: 連打ゲージ\n// 箱: 爆発の進み\n// 進む数\nlet a = 0;\nfunction draw(\n  dt,\n${args}\n) {\n  a += dt;\n  return {\n    go: a // 進み：す\n  };\n}\n// 箱: 波紋\n// つなぐ: 連打ゲージ.ゲージ -> 爆発の進み.進み\n${wires}// つなぐ: 爆発の進み.進み -> 波紋.輪の太さ\n// つなぐ: 波紋 -> 画面`)!;
/** 本物の ChatGPT の答え（2026-12-18）と haiku の答えから、形だけを起こしたもの。出口が1つの箱の出口に、入口の名前を書いていた。文字の箱の言葉は、書き方を知らなかった */
test("出口が1つだけの箱は、出口の名前が違っても、そこから出す。文字の箱の言葉を読む", () => {
  const d = readDraft(`// 箱: 種\n// 叩くたびに変わる数\nfloat seed(\n  float dice // でたらめ 0..1 = 0.5：す\n) {\n  return frac(dice + keyCount * 0.37);\n}\n// 箱: 文字\n// つなぐ: 種.でたらめ -> 文字.はずむ量\n// つなぐ: 文字 -> 画面\n// 値: 文字.文字 = "COMBO!"`)!;
  expect(d.notes).toEqual(["線「種.でたらめ -> 文字.はずむ量」：「でたらめ」という出口が無いので、「数」から出しました"]);
  expect(wires(d.graph)).toContain("種.out>文字.bounce");
  expect(d.graph.nodes.find((n) => n.name === "文字")!.values).toMatchObject({ text: "COMBO!" });
  expect(GUIDE).toContain('// 値: 文字.文字 = "やったね"');
});
test("無い名前の入口への線は、合う入口が1つだけなら、そこにつなぐ。違えば、ある入口を教える", () => {
  const one = lost("  fill, // たまり 0..1 = 0：す\n  long // かかる秒 1..4 = 2：す");
  expect(one.notes).toEqual(["線「連打ゲージ.ゲージ -> 爆発の進み.進み」：「進み」という入口が無いので、「たまり」につなぎました"]);
  expect(wires(one.graph)).toContain("連打ゲージ.power>爆発の進み.fill");
  const why = "線「連打ゲージ.ゲージ -> 爆発の進み.進み」：「進み」という入口がありません（「爆発の進み」";
  expect(lost("  need, // いる回数 2..20 = 6：す\n  long // かかる秒 1..4 = 2：す").notes[0]).toBe(why + "の入口は「いる回数」「かかる秒」）");
  expect(lost("  keyCount").notes[0]).toBe(why + "には、線をつなげる入口がありません）");
  // あとの行でつながる入口は、余りに数えない
  expect(lost("  fill // たまり 0..1 = 0：す", "// つなぐ: 連打ゲージ.進み -> 爆発の進み.たまり\n").notes[0]).toBe(why + "の入口は「たまり」）");
});
test("見出しを先に並べて、コードをあとにまとめて書いた答えも、順番に箱へ分ける", () => {
  const ball = "// 玉の絵\nfloat4 ball(\n  float2 uv,\n  float fill // ふくらみ 0..1 = 0.3：す\n) {\n  if (uv.x > 2.0) {\n    return float4(0.0, 0.0, 0.0, 0.0);\n  }\n  return float4(1.0, 1.0, 1.0, 1.0) * step(length(uv), fill);\n}";
  const spark = "// 火花の絵\nfloat noise(float n) {\n  return frac(n * 7.1);\n}\nfloat4 spark(\n  float2 uv,\n  float go // 進み 0..1 = 0：す\n) {\n  return float4(1.0, 1.0, 1.0, 1.0) * noise(go);\n}";
  const wire = "// つなぐ: 連打ゲージ.ゲージ -> 玉.ふくらみ\n// つなぐ: 連打ゲージ.進み -> 火花.進み\n// つなぐ: 玉 -> 重ねる.手前の絵\n// つなぐ: 火花 -> 重ねる.うしろの絵\n// つなぐ: 重ねる -> 画面";
  const right = readDraft(["// 箱: 連打ゲージ", "// 箱: 玉", ball, "// 箱: 火花", spark, "// 箱: 重ねる", wire].join("\n"))!, piled = (...codes: string[]) => readDraft(["// 箱: 連打ゲージ", "// 箱: 玉", "// 箱: 火花", "// 箱: 重ねる", ...codes, wire].join("\n"))!;
  expect(right.notes).toEqual([]);
  expect(piled(ball, spark)).toEqual(right);
  expect(piled(ball).notes, "数が合わなければ、分けない").toContain("箱「火花」は、用意された箱ではなく、コードもありません");
});
test("同じ入口に線が2本あったら、外した線を知らせる", () => {
  const two = (a: string, b: string) => readDraft(`// 箱: キー\n// 箱: ゆらぎ\n// 箱: 波紋\n// つなぐ: ゆらぎ -> 波紋.輪の太さ\n// つなぐ: ${a} -> 波紋.広がり\n// つなぐ: ${b} -> 波紋.広がり\n// つなぐ: 波紋 -> 画面`)!;
  const d = two("キー.はじけ", "ゆらぎ");
  expect(d.notes).toEqual(["「波紋」の入口「広がり」に線が2本あったので、先に書いてあった「キー」の「はじけ」からの線を外しました", "「キー」は、画面に届いていないので、何も起きません"]);
  expect(two("キー.はじけ", "キー.はじけ").notes, "同じ線を2回書いただけなら、言わない").toEqual([]);
});
test("気になるところを、AI に直してもらう文", () => {
  const { notes } = readDraft(CHARGE)!, s = askAgainText("たまったら爆発", "どうぞ。\n```hlsl\n" + CHARGE + "\n```\n楽しんで！", notes);
  for (const part of ["## たまってから始まる動き", "もとのお願い：\nたまったら爆発", "```\n" + CHARGE + "\n```", ...notes.map((n) => "- " + n)]) expect(s).toContain(part);
  expect(s).not.toContain("楽しんで！");
  expect(s, "お願いにも、前の答えにも出てこない話は、入れない").not.toContain("## 触って遊ぶもの");
});
test("説明書の例は、どれも、そのまま動く", () => {
  const all = [...GUIDE.matchAll(/^### 例.*\n([\s\S]*?)(?=\n##)/gm)].map((m) => readDraft(m[1]!)!);
  expect(all.map((d) => [d.name, d.notes])).toEqual([["墨のしずく", []], ["空間の裂け目", []], ["はずむ苔玉", []], ["われる風船", []], ["みがける鉄板", []]]);
});
test("AI に渡す書き方にして、読み直しても、同じもの", () => {
  const wave = starter(), ripple = wave.nodes.find((n) => n.name === "波紋")!, own = setCode(setValue(wave, ripple.id, boxOf(ripple).inputs[1]!, 7), ripple.id, ripple.code.replace("6.28", "3.14"));
  for (const g of [wave, own, ...SAMPLES, ...PARTS.map((p) => demoOf(p))].map((g) => ({ name: "ため し", show: {}, ...g }))) {
    const text = toDraft(g), d = readDraft("```\n" + text + "\n```", [], g.nodes)!;
    if (!g.nodes.some((n) => n.kind === "screen")) { expect(d.notes.filter((n) => !n.includes("画面に")), text).toEqual([]); continue; }
    expect(d.notes, text).toEqual([]);
    // 読み直すと、質感の道具の中身は、いつも初めに並ぶ。順番のほかは同じ
    const same = (x: Graph) => boxes(x).map((b) => ({ ...b, to: 0, code: b.kind === "hlsl" ? withoutTools(b.code) : b.code, has: b.kind === "hlsl" ? [...boxOf(b).functions].sort() : [] }));
    expect(same(d.graph), text).toEqual(same(g));
    expect(wires(d.graph), text).toEqual(wires(g));
    expect(howOf(d.graph, d.show), text).toMatchObject({ mode: howOf(g, g.show).mode, seconds: howOf(g, g.show).seconds });
    expect(d.name).toBe(g.name);
  }
});
test("頼む文には、箱の一覧・点滅の注意・お願いが入る", () => {
  for (const p of PARTS.filter((x) => x.cat !== "own")) expect(GUIDE).toContain(`- ${p.name}：`);
  expect(GUIDE).not.toContain("{{");
  expect(GUIDE).toContain("点滅させない");
  expect(askText("ハートがほしい")).toContain("# お願い\n次のエフェクトの、箱とつながりのコードを書いてください：ハートがほしい\n\n" + CODE_LAST);
  expect(askText("ゆっくり", { name: "あ", ...starter() })).toContain("# いまのエフェクト\n```\n// 名前: あ\n// 箱: ゆらぎ");
});
test("箱の答えが呼んでいる質感の道具は、中身を足す。頼む文には、中身を抜いて渡す（ADR 0047）", () => {
  const text = "```\n// 箱: 岩\n// ごつごつした岩の絵\nfloat4 rock(\n  float2 uv,\n  float fine // 細かさ 1..9 = 3：細かくなる\n) {\n  float h = cloud(uv * fine);\n  return float4(film(float3(h, h, h)), 1.0);\n}\n// 箱: 数\nfloat pulse(\n  float quick // 速さ 1..9 = 3：速くなる\n) {\n  return noise(float2(time * quick, 0.0));\n}\n// つなぐ: 数 -> 岩.細かさ\n// つなぐ: 岩 -> 画面\n```", d = readDraft(text)!, [rock, num] = d.graph.nodes as [Graph["nodes"][number], Graph["nodes"][number]];
  expect(d.notes).toEqual([]);
  for (const name of ["float cloud(", "float noise(", "float dice(", "float3 film("]) expect(rock.code.split(name).length, name).toBe(2);
  expect(rock.code.startsWith("// ごつごつした岩の絵\n")).toBe(true);
  expect([num.code.startsWith("// 数\n"), num.code.includes("float noise("), num.code.includes("float cloud(")]).toEqual([true, true, false]);
  const again = askText("青く", { ...d.graph, name: "あ" });
  for (const s of [again, askBoxText("青く", { ...d.graph, name: "あ" }, rock), fixText(rock, [{ line: 1, text: "だめ", raw: "" }])]) expect(s).not.toContain("float cloud(float2 p) {");
  expect(readBox("```\n" + withoutTools(rock.code) + "\n```", "岩", rock.code)?.code).toBe(rock.code);
  // 自分で書いた、道具と同じ名前の関数は、変えてもらっても残る
  const mine = "// 岩\nfloat noise(float2 p) {\n  return 0.5;\n}\nfloat4 rock(float2 uv) {\n  return float4(1.0, 1.0, 1.0, 1.0) * noise(uv);\n}";
  expect(readBox("```\n" + mine + "\n```", "岩", mine)?.code).toBe(mine);
});
test("「たまってから始まる動き」の説明は、お願いに関係があるときだけ入る（ADR 0047）", () => {
  const has = (s: string) => [s.includes("## たまってから始まる動き"), s.includes("### 例4：")];
  for (const w of ["", "連打すると割れる風船", "10回叩いたら爆発", "いっぱいになったら光る", "ためて放つビーム"]) expect(has(askText(w)), w).toEqual([true, true]);
  for (const w of ["ハートがほしい", "溶岩のかたまり", "たまごが割れる"]) expect(has(askText(w)), w).toEqual([false, false]);
  for (const s of [askText(""), askText("ハート")]) expect(s).not.toMatch(/\{\{|\}\}/);
});
test("「触って遊ぶもの」の説明も、お願いに関係があるときだけ入る（ADR 0049）", () => {
  const has = (s: string) => [s.includes("## 触って遊ぶもの"), s.includes("### 例5：")];
  for (const w of ["", "くもったガラスを、指でなぞると、外が見える", "石をこすったら金が出る", "さわると融ける氷", "マウスで掘れる地面", "なでると毛が寝る"]) expect(has(askText(w)), w).toEqual([true, true]);
  for (const w of ["ハートがほしい", "連打すると割れる風船", "さわやかな風", "雪の夜"]) expect(has(askText(w)), w).toEqual([false, false]);
  expect(has(askText("もっと青く", TOUCHES[0]!)), "いまのエフェクトが、触って遊ぶもの").toEqual([true, true]);
});
test("「開いているウィンドウを使うもの」の説明も、お願いに関係があるときだけ入る（ADR 0052 判断8）", () => {
  const has = (s: string) => [s.includes("windowTop(x, y)"), s.includes("用意された箱「積もる」を使う")];
  for (const w of ["", "ウィンドウの上をカエルが跳ねる", "落ち葉が積もる", "アプリの窓の上に草"]) expect(has(askText(w)), w).toEqual([true, true]);
  for (const w of ["ハートがほしい", "雨の窓", "雪の積もった地面を、なぞると、草が生えてくる"]) expect(has(askText(w)), w).toEqual([false, false]);
  expect(has(askText("もっと青く", PILES[0]!)), "いまのエフェクトが、積もるもの").toEqual([true, true]);
});
test("どの頼む文も、コードの注文で始まり、コードの注文で終わる（絵の言葉で終わると、画像が返ってくる。ADR 0046）", () => {
  const g = { name: "あ", ...starter() }, n = g.nodes.find((x) => x.name === "波紋")!, bad = [{ line: 1, text: "だめ", raw: "" }], page = { ...g, html: { name: "あ", text: "<html></html>" } } as unknown as Parameters<typeof askChangeHtml>[1];
  const all = ["夜の街", ""].flatMap((w) => [askNewText(w), askNewText(w, n), askChangeText(w, n), askChangeText(w, n, bad), askNewBox(w, "image"), askNewBox(w, "number"), askNewBox(w, "color"), askFixBox(w, "image", n.code, bad), askNewHtml(w), askChangeHtml(w, page), askText(w), askText(w, g), askBoxText(w, g, n), askAgainText(w, HEART, ["だめ"]), fixText(n, bad)]);
  for (const s of all) {
    expect(s.startsWith(CODE_FIRST + "\n"), s.slice(0, 80)).toBe(true);
    expect(s.endsWith("\n" + CODE_LAST + "\n"), s.slice(-80)).toBe(true);
    expect(s.split(CODE_LAST).length, "2回は入れない").toBe(2);
  }
});
test("箱1つだけを頼むとき、答えがどの形でも、その箱のコードだけを取り出す", () => {
  const g = { name: "あ", ...starter() }, ripple = g.nodes.find((n) => n.name === "波紋")!, code = "float4 f(float2 uv) {\n  return 0.0;\n}";
  const ask = askBoxText("ゆっくり", g, ripple, [{ line: 3, text: "だめ", raw: "bad" }]);
  for (const part of ["# いまのエフェクト", "箱「波紋」だけを", "ゆっくり", ripple.code.trim(), "」の行：だめ（bad）"]) expect(ask).toContain(part);
  expect(askBoxText("", g, ripple)).not.toContain("うまく動かないところ");
  expect(readBox("はい。\n```hlsl\n" + code + "\n```", "波紋")).toEqual({ kind: "hlsl", code });
  // 頼んだのと違って、エフェクトの全部が返ってきたとき
  const all = "```\n// 箱: ゆらぎ\n// 箱: 波 紋 2\n" + code + "\n// つなぐ: 波 紋 2 -> 画面\n```";
  expect(readBox(all.replaceAll("波 紋 2", "波_紋_2"), "波 紋 2")).toEqual({ kind: "hlsl", code });
  expect(readBox(all, "虹の色")).toBeNull();
  expect(readBox("できません", "波紋")).toBeNull();
  expect(lostWires(g, setCode(g, ripple.id, ripple.code.replace("float speed", "float pace")))).toEqual([]);
  expect(lostWires(g, setCode(g, ripple.id, code))).toEqual(["「虹の色」から「波紋」への線が、外れます"]);
});
/** 本物の ChatGPT の答え（2026-12-29 の「ぷるぷるのスライム」）から、形だけを起こしたもの。見出しは「ぷるぷる本体」なのに、線と値では「スライム」と呼び、「スライムの色」の「揺れ」には、つなぎ忘れていた */
const RENAMED = `// 箱: ぷるん
// 反応
void jiggle(
  float stop,     // 止まる早さ 1..8 = 2.8：す
  out float tall, // 高さ：す
  out float hit   // 揺れ：す
) {
  hit = exp(-keyTime * stop);
  tall = 0.5 - 0.5 * hit * cos(keyTime * 18.0);
}
// 箱: スライムの色
// 色
float3 slimeColor(
  float3 base, // 基本色 = #42e89b：す
  float hit    // 揺れ 0..1 = 0：す
) {
  return base * (1.0 + hit);
}
// 箱: ゼリー質感
// 質感
float4 jelly(
  float2 uv,
  float3 tint, // 色 = #42e89b：す
  float hit    // 揺れ 0..1 = 0：す
) {
  return float4(tint * (1.0 - hit), 1.0);
}
// 箱: ぷるぷる本体
// 形
float4 slime(
  float2 uv,
  sampler2D skin, // 質感：す
  float size,     // 大きさ 0.5..1.2 = 0.85：す
  float tall,     // 高さ 0.65..1.4 = 1：す
  float hit       // 揺れ 0..1 = 0：す
) {
  return tex2D(skin, uv) * step(length(uv), size * tall + hit);
}
// 箱: ふちと影
// つなぐ: ぷるん.高さ -> スライム.高さ
// つなぐ: ぷるん.揺れ -> スライム.揺れ
// つなぐ: ぷるん.揺れ -> ゼリー質感.揺れ
// つなぐ: スライムの色 -> ゼリー質感.色
// つなぐ: ゼリー質感 -> スライム.質感
// つなぐ: スライム -> ふちと影.絵
// つなぐ: ふちと影 -> 画面
// 値: スライム.大きさ = 1.1
// 値: スライム.高さ = 0.65..1.35`;
test("線で呼ぶ箱の名前が、見出しと違っても、口の名前が合う箱が1つだけなら、その箱につなぐ（ADR 0048）", () => {
  const d = readDraft(RENAMED)!, body = d.graph.nodes.find((n) => n.name === "ぷるぷる本体")!;
  expect(d.notes).toEqual([]);
  expect(d.mended).toEqual(["「スライム」という箱が無いので、口の名前が合う「ぷるぷる本体」のことだと読みました", "「スライムの色」の「揺れ」に線が無かったので、同じ名前の「ぷるん.揺れ」からつなぎました"]);
  expect([body.values, body.to]).toEqual([{ size: 1.1, tall: 0.65 }, { tall: 1.35 }]);
  expect(wires(d.graph)).toEqual(["ぷるん.hit>ぷるぷる本体.hit", "ぷるん.hit>スライムの色.hit", "ぷるん.hit>ゼリー質感.hit", "ぷるん.tall>ぷるぷる本体.tall", "スライムの色.out>ゼリー質感.tint", "ゼリー質感.out>ぷるぷる本体.skin", "ぷるぷる本体.out>ふちと影.picture", "ふちと影.out>画面.picture"].sort());
  expect(readDraft(HEART)!.mended).toEqual([]);
});
test("用意された箱の見出しを書き忘れていたら、その箱を足す（ADR 0048）", () => {
  const right = readDraft(RENAMED)!, d = readDraft(RENAMED.replace("// 箱: ふちと影\n", ""))!;
  expect([d.notes, d.mended.filter((n) => !right.mended.includes(n))]).toEqual([[], ["「ふちと影」の見出しが無かったので、用意された箱から足しました"]]);
  expect([boxes(d.graph), wires(d.graph)]).toEqual([boxes(right.graph), wires(right.graph)]);
  // 別の名前を付けた用意された箱を、もとの名前で呼んでいるときは、2つに増やさない
  const alias = readDraft(RENAMED.replace("// 箱: ふちと影\n", "// 箱: 仕上げ = ふちと影\n"))!;
  expect([alias.graph.nodes.length, wires(alias.graph).length]).toEqual([right.graph.nodes.length, wires(right.graph).length]);
});
test("どの箱のことか、1つに決まらない名前は、直さずに知らせる", () => {
  // 口の名前が合わない
  const wrong = readDraft(RENAMED.replaceAll("スライム.高さ", "スライム.背たけ"))!;
  expect([wrong.mended.filter((n) => n.includes("という箱")), wrong.notes[0]]).toEqual([[], "線「ぷるん.高さ -> スライム.背たけ」：「スライム」という箱がありません"]);
  // 合う箱が2つある
  const same = (name: string) => `// 箱: ${name}\nfloat4 f(\n  float2 uv,\n  float size // 大きさ 0..1 = 0.5：す\n) {\n  return float4(1.0, 1.0, 1.0, 1.0) * step(length(uv), size);\n}\n`;
  const two = readDraft(`${same("あ")}${same("い")}// 箱: キー\n// つなぐ: キー.はじけ -> 玉.大きさ\n// つなぐ: 玉 -> 画面`)!;
  expect([two.mended, two.notes.filter((n) => n.includes("「玉」という箱がありません")).length]).toEqual([[], 2]);
  // 手がかりが無くても、余っている箱が1つだけなら、それにする
  expect(readDraft(`${same("あ")}// つなぐ: 玉 -> 画面`)!).toMatchObject({ notes: [], mended: ["「玉」という箱が無いので、口の名前が合う「あ」のことだと読みました"] });
});
test("わざと入れた値がある入口や、同じ名前の出口が2つあるときは、つなぎ足さない", () => {
  const set = readDraft(RENAMED + "\n// 値: スライムの色.揺れ = 0.4")!;
  expect([set.mended.length, set.notes]).toEqual([1, ["「スライムの色」は、入口に何もつながっていないので、ずっと同じ色のままです"]]);
  const more = readDraft(RENAMED.replace("// 箱: ふちと影\n", "// 箱: ばね2\nvoid more(\n  out float a // 揺れ：す\n) {\n  a = exp(-keyTime);\n}\n// 箱: ふちと影\n"))!;
  expect(more.mended.some((n) => n.includes("つなぎました"))).toBe(false);
});
test("幅を書いていない線は、0〜1 の入口なら、来た数をそのまま渡す。初めの値が最大でも、逆さまにしない（ADR 0048）", () => {
  // 2026-12-29 の haiku の「どきどきするハート」：「消え 0..1 = 1」に、ふだん 1 の数をつないだら、消えたままになった
  const at = (arg: string, value = "") => { const n = readDraft(`// 箱: キー\n// 箱: ハート\n// 絵\nfloat4 heart(\n  float2 uv,\n  float show // ${arg}：す\n) {\n  return float4(1.0, 1.0, 1.0, 1.0) * show;\n}\n// つなぐ: キー.はじけ -> ハート.見え方\n// つなぐ: ハート -> 画面${value}`)!.graph.nodes.find((n) => n.name === "ハート")!, a = boxOf(n).inputs[0]!; return [valueOf(n, a), toOf(n, a)]; };
  expect([at("見え方 0..1 = 1"), at("見え方 0..1 = 0.3"), at("見え方 0..1 = 0"), at("見え方 0..4 = 4")]).toEqual([[0, 1], [0, 1], [0, 1], [0, 4]]);
  expect(at("見え方 0.4..1.7 = 1.2"), "大きさのような幅は、初めの値から").toEqual([1.2, 1.7]);
  expect(at("見え方 0..1 = 1", "\n// 値: ハート.見え方 = 1..0.2"), "書いてあれば、そのまま").toEqual([1, 0.2]);
});
test("見出しを先に並べて、初めの箱だけ見出しを付けずにコードを書いた答えも、正しい箱に渡す", () => {
  // 2026-12-29 の haiku の「くもったガラス」から、形だけを起こしたもの
  const num = "// 息の数\nfloat breath(\n  float slow // 早さ 0..4 = 1：す\n) {\n  return saturate(slow * exp(-keyTime));\n}", pic = (f: string, ins: string, back: string) => `// ${f} の絵\nfloat4 ${f}(\n  float2 uv,\n${ins}\n) {\n  return ${back};\n}`;
  const glass = pic("frost", "  float fog // くもり 0..1 = 0.5：す", "float4(fog, fog, fog, 1.0)"), wipe = pic("wipe", "  sampler2D before, // 前の素材：す\n  sampler2D trace // 触った跡：す", "tex2D(before, uv) * (1.0 - tex2D(trace, uv).a)");
  const wires4 = "// つなぐ: 息 -> くもりガラス.くもり\n// つなぐ: くもりガラス -> 拭きとり.前の素材\n// つなぐ: 触った跡 -> 拭きとり.触った跡\n// つなぐ: 拭きとり -> 画面";
  const right = readDraft(["// 箱: 触った跡", "// 箱: 息", num, "// 箱: くもりガラス", glass, "// 箱: 拭きとり", wipe, wires4].join("\n"))!;
  expect(right.notes).toEqual([]);
  const twice = readDraft(["// 箱: 触った跡", "// 箱: 息", "// 箱: くもりガラス", "// 箱: 拭きとり", num, "// 箱: くもりガラス", glass, "// 箱: 拭きとり", wipe, wires4].join("\n"))!;
  expect([twice.notes, boxes(twice.graph), wires(twice.graph)]).toEqual([[], boxes(right.graph), wires(right.graph)]);
  // 渡す先が決まらないときは、勝手に決めない
  expect(readDraft(["// 箱: 触った跡", "// 箱: 息", "// 箱: 光", "// 箱: 拭きとり", num, "// 箱: くもりガラス", glass, "// 箱: 拭きとり", wipe, wires4].join("\n"))!.notes).toContain("箱「光」は、用意された箱ではなく、コードもありません");
});
test("見出しを先に全部並べて、あとからコードを付けてもう一度書いた答えは、箱を2重に数えない", () => {
  const again = readDraft("// 箱: ぷるん\n// 箱: スライムの色\n// 箱: ゼリー質感\n// 箱: ぷるぷる本体\n// 箱: ふちと影\n\n" + RENAMED)!, right = readDraft(RENAMED)!;
  expect(again.notes).toEqual([]);
  expect(boxes(again.graph)).toEqual(boxes(right.graph));
  expect(wires(again.graph)).toEqual(wires(right.graph));
});
test("名前の違う値でも、初めの色と同じ色なら、知らせない", () => {
  const d = (color: string) => readDraft(HEART.replace("// 値: 光らせる.強さ = 2", `// 値: ハート.ハートの色 = ${color}`))!.notes;
  expect([d("#FF3366"), d("#00ff00")]).toEqual([[], ["値「ハート.ハートの色 = #00ff00」：その名前の値がありません"]]);
});
