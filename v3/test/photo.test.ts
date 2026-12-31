// 使う人の画像を受け取る箱（ADR 0054）：読み取り・シェーダーの組み立て・書き出し・鍵とまちがえないこと。
import { expect, test } from "vitest";
import type { Effect } from "../engine/effect";
import { boxOf, isPhoto, liveWires, lookOf, nodeOf, PHOTO, photoOf, portsOf, shapeOf, single, takesPhoto, type Node } from "../engine/graph";
import { toHtml } from "../engine/page";
import { PARTS, partOf } from "../engine/parts";
import { SAMPLE_PHOTO } from "../engine/photo";
import { allText, findSecrets, removeSecrets } from "../engine/secrets";
import { screenShader } from "../engine/shader";
import { toUnity } from "../engine/unity";
import { unityFiles, unityPack } from "../engine/unitypack";
import { skyOf } from "../engine/sky";
import { askText } from "../studio/ask/draft";
import { isMaterial } from "../studio/ask/material";
import { askFixBox, askNewBox, readNewBox } from "../studio/ask/newbox";
import { readCode, toCode } from "../studio/code/code";
import { carryPhotos, fitSize } from "../studio/common/photo";
import { pack, unpack } from "../studio/export/pack";

const part = partOf("box:photo")!, RED = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIAAAzAAH/qDJZAAAAAElFTkSuQmCC";
const one = (url?: string): Effect => { const g = single("画像", part.code, part.id, "hlsl"); return { id: "my-1", name: "ロゴ", ...g, nodes: g.nodes.map((n) => (n.id === 1 && url ? { ...n, values: { [PHOTO]: url } } : n)) }; };

test("myImage という絵の入口があれば、画像を選べる箱。線はつなげず、つまみにも出ない", () => {
  expect(PARTS.filter(takesPhoto).map((p) => p.name)).toEqual(["画像"]);
  expect(boxOf(part).problem).toBeNull();
  expect(boxOf(part).inputs.map((a) => a.label)).toEqual(["大きさ", "画面いっぱい", "角の丸さ"]);
  expect(portsOf(part).map((a) => a.type)).not.toContain("image");
  expect(boxOf(part).args.find((a) => a.role === "photo")).toMatchObject({ label: "画像", port: false });
  expect(takesPhoto({ kind: "hlsl", code: "float4 a(float2 uv, sampler2D myPicture) { return tex2D(myPicture, uv); }" })).toBe(false);
  expect(isMaterial(nodeOf(one(), 1)!), "素材として AI に変えてもらうと、画像が消える").toBe(false);
});
test("画像の形をしていないものは、受け取らない", () => {
  expect([isPhoto(RED), isPhoto(SAMPLE_PHOTO), isPhoto('data:image/png;base64,AA"><script>'), isPhoto("data:image/svg+xml;base64,AAAA"), isPhoto("https://example.com/a.png"), isPhoto(3)]).toEqual([true, true, false, false, false, false]);
  expect([photoOf(nodeOf(one(RED), 1)!), photoOf(nodeOf(one(), 1)!)]).toEqual([RED, null]);
  const bad = toHtml(one('data:image/png;base64,AA"><script>alert(1)</script>')) as { html: string };
  expect(bad.html).not.toContain("alert(1)");
});
test("画像を替えても、シェーダーは作り直さない。小さな絵は描き直す", () => {
  expect(shapeOf(one(RED))).toBe(shapeOf(one()));
  expect(lookOf(one(RED))).not.toBe(lookOf(one()));
  expect(lookOf(one(SAMPLE_PHOTO)).length, "長い文字を、そのまま比べない").toBeLessThan(lookOf(one(RED)).length + 100);
  const s = screenShader(one(), liveWires(one())[0]!);
  expect(s).toContain("uniform sampler2D photo1;");
  expect(s).toContain("#define pick_myImage(p) photo1_at(p)");
});
test("HTML に画像が入り、アプリに戻すと、同じ画像が付いてくる", async () => {
  const made = await pack(one(RED));
  if ("problem" in made) throw new Error(made.problem);
  expect(made.html).toContain(`<img id="photo-1" hidden alt="" src="${RED}">`);
  expect(made.html).toContain("for (const 番号 of [1])");
  const back = await unpack(made.html);
  if (!("what" in back) || back.what !== "effect") throw new Error("戻らない");
  expect([photoOf(back.effect.nodes[0]!), back.touched]).toEqual([RED, false]);
  expect((toHtml(one()) as { html: string }).html, "選んでいなければ、見本").toContain(SAMPLE_PHOTO);
  expect((toHtml({ id: "x", name: "波紋", ...single("波紋", partOf("box:ripple")!.code, "", "hlsl") }) as { html: string }).html).toContain("const 画像 = {};");
});
test("画像の長い文字に、たまたま鍵の形があっても、鍵とみなさず、壊さない", () => {
  const url = `data:image/png;base64,${"AIza" + "b1".repeat(20)}`, e = one(url);
  expect(findSecrets(allText(e))).toEqual([]);
  expect(removeSecrets(e, [{ text: "AIza" + "b1".repeat(20), name: "鍵", service: "" }])).toEqual(e);
  expect(findSecrets(allText({ a: "AIza" + "b1".repeat(20) })).length, "ほかの文字からは、見つける").toBe(1);
});
test("箱を作り直しても、画像を引き継ぐ", () => {
  const n = (name: string, url?: string, id = 1): Node => ({ ...nodeOf(one(url), 1)!, name, id }), got = (list: Node[]) => list.map((x) => photoOf(x));
  expect(got(carryPhotos([n("ロゴ")], [n("ロゴ", RED)]))).toEqual([RED]);
  expect(got(carryPhotos([n("別の名前")], [n("ロゴ", RED)])), "1枚だけなら、名前が違ってもそれ").toEqual([RED]);
  expect(got(carryPhotos([n("あ"), n("い", undefined, 2)], [n("い", RED), n("う", SAMPLE_PHOTO, 2)]))).toEqual([null, RED]);
  expect(got(carryPhotos([n("ロゴ", SAMPLE_PHOTO)], [n("ロゴ", RED)])), "もう入っていれば、そのまま").toEqual([SAMPLE_PHOTO]);
});
test("つなぎ方のコードを書き換えても、画像は残る", () => {
  const e = one(RED), { text, names } = toCode(e), r = readCode(text.replace("大きさ: 1.2", "大きさ: 2"), e, names);
  if ("mistakes" in r) throw new Error(JSON.stringify(r.mistakes));
  const n = r.next.nodes.find(takesPhoto)!;
  expect([photoOf(n), n.values.size, text.includes("data:")]).toEqual([RED, 2, false]);
});
test("大きい写真は縮め、小さい絵はそのまま。SVG は大きく描く", () => {
  expect([fitSize(4000, 3000, false), fitSize(200, 100, false), fitSize(100, 50, true), fitSize(0, 0, true), fitSize(5000, 1, false)]).toEqual([[1280, 960], [200, 100], [1280, 640], [1280, 1280], [1280, 1]]);
});
test("Unity：画像が Properties に入り、パッケージに PNG と、それを指す Material が入る。背景にはできない", async () => {
  const e = one(RED), r = toUnity(e);
  if ("problem" in r) throw new Error(r.problem);
  expect(r.shader).toContain('[NoScaleOffset] photo1 ("画像：画像", 2D) = "black" {}');
  expect(r.shader).toContain("tex2Dlod(photo1,");
  expect(r.shader).not.toMatch(/textureLod|textureSize|uniform sampler2D/);
  const png = new Uint8Array([137, 80, 78, 71, 0, 255]), files = unityFiles(e, r.shader, [{ id: 1, name: "画像", png }]), photo = files.at(-1)!;
  expect([files.length, photo.path, photo.text]).toEqual([5, "Assets/ScenePlus/ロゴ/画像_1.png", png]);
  expect(files.find((f) => f.path.endsWith(".mat"))!.text).toContain(`- photo1:\n        m_Texture: {fileID: 2800000, guid: ${photo.guid}, type: 3}`);
  expect(photo.meta).toContain("nPOTScale: 0");
  expect((await unityPack(e, r.shader, [{ id: 1, name: "画像", png }])).size).toBeGreaterThan(100);
  expect(toUnity(e, skyOf(e))).toMatchObject({ js: true });
});

const CUT = `// 切り分け：画像を描く
function draw(
  ctx, w, h, myImage,
  size  // 大きさ 0.1..1.0 = 0.6：大きいほど大きい
) {
  const tall = h * size, wide = tall * myImage.width / myImage.height;
  ctx.drawImage(myImage, w / 2 - wide / 2, h / 2 - tall / 2, wide, tall);
}`;
const js = (url?: string): Effect => { const g = single("切り分け", CUT); return { id: "my-2", name: "切り分け", ...g, nodes: g.nodes.map((n) => (n.id === 1 && url ? { ...n, values: { [PHOTO]: url } } : n)) }; };
test("JavaScript の箱も、draw の引数の myImage で、画像を受け取る。線はつなげず、つまみにも出ない（ADR 0054 判断5）", () => {
  const n = nodeOf(js(RED), 1)!, box = boxOf(n);
  expect([takesPhoto(n), photoOf(n), box.problem, box.inputs.map((a) => a.label), portsOf(n).map((a) => a.type)]).toEqual([true, RED, null, ["大きさ"], ["number"]]);
  expect(box.args.find((a) => a.role === "photo")).toMatchObject({ label: "画像", port: false });
  expect(photoOf(carryPhotos([nodeOf(js(), 1)!], [nodeOf(one(RED), 1)!])[0]!), "HLSL の箱から作り直しても、引き継ぐ").toBe(RED);
});
test("JavaScript の箱の画像も、HTML に入り、アプリに戻る", async () => {
  const made = await pack(js(RED));
  if ("problem" in made) throw new Error(made.problem);
  expect(made.html).toContain(`<img id="photo-1" hidden alt="" src="${RED}">`);
  expect(made.html).toContain("draw(ctx, 今.w, 今.h, 画像を渡す(1, ctx), 値.size)");
  const back = await unpack(made.html);
  if (!("what" in back) || back.what !== "effect") throw new Error("戻らない");
  expect([photoOf(back.effect.nodes[0]!), back.touched]).toEqual([RED, false]);
});
test("「私の画像を使うもの」の説明は、お願いか、いまのコードに関係があるときだけ入る", () => {
  const has = (s: string) => s.includes("## 私の画像を使うもの"), all = (w: string) => [has(askText(w)), has(askNewBox(w, "image"))];
  for (const w of ["", "ロゴが光る", "写真が、かけらになって集まる", "自分のアイコンがはずむ"]) expect(all(w), w).toEqual([true, true]);
  for (const w of ["咲く花", "写真みたいな夜景", "イラスト風の花", "ハートのアイコン"]) expect(all(w), w).toEqual([false, false]);
  expect([has(askText("もっと速く", one(RED))), has(askFixBox("ばらばら", "image", CUT, [])), has(askNewBox("ロゴ", "number"))]).toEqual([true, true, false]);
  expect(askText("もっと速く", one(RED)), "画像の中身は、渡さない").not.toContain(RED);
  for (const w of ["", "花"]) expect(askText(w) + askNewBox(w, "image")).not.toMatch(/\{\{/);
});
test("AI が、myImage を draw の引数に書き忘れたら、足して読む", () => {
  const names = (code: string) => boxOf(readNewBox(code, "image")!).args.map((a) => a.name);
  expect(names("// あ：い\nfunction draw(ctx, w) {\n ctx.drawImage(myImage, 0, 0, w, w);\n}")).toEqual(["myImage", "ctx", "w"]);
  expect(names(CUT)).toEqual(["ctx", "w", "h", "myImage", "size"]);
  expect(names("// あ：い\nfunction draw(ctx, w) {\n const myImage = 3; ctx.fillRect(0, 0, w, myImage);\n}"), "自分で作った同じ名前").toEqual(["ctx", "w"]);
});
