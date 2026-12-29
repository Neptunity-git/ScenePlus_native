import { expect, test } from "vitest";
import { howOf, type Effect } from "../engine/effect";
import { boxOf, liveWires, nodeOf, single } from "../engine/graph";
import { toHtml } from "../engine/page";
import { PARTS, partOf, showOf, starter } from "../engine/parts";
import { allText, findSecrets, KEY_MARK } from "../engine/secrets";
import { setCode, setNode, setTo, setValue } from "../studio/editor/edit";
import type { MyBox } from "../studio/backend";
import { pack, packBox, packHtml, sameAs, unpack, type GotBox, type GotEffect } from "../studio/export/pack";
import { stateOf } from "../studio/editor/shelf";
import { ALL, JS, named } from "./cases";

async function html(e: Effect, not?: Set<string>) {
  const r = await pack(e, not);
  if ("problem" in r) throw new Error(`${e.name}：${r.problem}`);
  return r.html;
}
async function open(text: string): Promise<GotEffect> {
  const r = await unpack(text);
  if ("problem" in r || r.what !== "effect") throw new Error("problem" in r ? r.problem : r.what);
  return r;
}
const box = (part: Partial<MyBox>): MyBox => ({ version: 1, id: "my-a", name: "わたしの箱", base: "", kind: "hlsl", code: "", values: {}, star: false, used: 0, ...part });
async function boxHtml(b: MyBox, not?: Set<string>) {
  const r = await packBox(b, not);
  if ("problem" in r) throw new Error(`${b.name}：${r.problem}`);
  return r.html;
}
async function openBox(text: string): Promise<GotBox> {
  const r = await unpack(text);
  if ("problem" in r || r.what !== "box") throw new Error("problem" in r ? r.problem : r.what);
  return r;
}

test("確かめるのに使うエフェクトは、線が全部つながっている", () => {
  for (const e of ALL) expect(liveWires(e).length, e.name).toBe(e.wires.length);
});
test("見本と、箱40種のどれも、書き出して開くと、同じ箱に戻る", async () => {
  for (const e of ALL) {
    const text = await html(e);
    for (const t of [text, "\uFEFF" + text.replaceAll("\n", "\r\n")]) {
      const back = await open(t);
      expect({ name: back.effect.name, touched: back.touched, keys: back.keys }, e.name).toEqual({ name: e.name, touched: false, keys: [] });
      expect(sameAs([e], back.effect), e.name).toBe(e);
    }
  }
});
/** 書き出したコードはモジュールなので、いちばん外でも await が使える（画像を読むのを待つ） */
const Module = (async () => {}).constructor as FunctionConstructor;
test("書き出した HTML のコードは、JavaScript として読める", async () => {
  for (const e of ALL) {
    const code = /<script type="module">([\s\S]*?)<\/script>/.exec(await html(e))![1]!;
    expect(() => new Module(`"use strict";${code}`), e.name).not.toThrow();
    expect(code, e.name).not.toMatch(/\bCALL\b|`VERTEX`|undefined/);
  }
});
test("自分のコードは、書いたまま入る", async () => {
  for (const e of JS) expect(await html(e)).toContain(e.nodes[0]!.code);
});
test("「変えて遊べる値」は、どの行を書き換えても、その値で箱に戻る", async () => {
  let count = 0;
  for (const e of ALL) {
    const text = await html(e), table = /\nconst 値 = \{\n([\s\S]*?)\n\};/.exec(text)![1]!;
    for (const row of table.split("\n")) {
      const m = /^ {2}(\S+): (".*?"|[-\d.e]+), {2}\/\/ /.exec(row);
      if (!m) continue;
      count++;
      const now = JSON.parse(m[2]!) as string | number, next = typeof now === "number" ? now + 0.25 : /^#/.test(now) ? "#123456" : "かえた";
      const { effect, touched } = await open(text.replace(row, row.replace(`: ${m[2]},`, () => `: ${JSON.stringify(next)},`)));
      expect(touched, `${e.name} ${row}`).toBe(false);
      const [, kind, id, name] = /^([pq])(\d+)_(.+)$/.exec(m[1]!) ?? [], n = id ? nodeOf(effect, Number(id))! : effect.nodes.find((n) => n.kind === "js")!;
      expect(kind === "q" ? n.to[name!] : n.values[name ?? m[1]!], `${e.name} ${row}`).toBe(next);
    }
  }
  expect(count).toBeGreaterThan(150);
});
test("メモ帳でありそうな書き方も読む。読めない値や、値のほかの直しは、手で直したものと見分ける", async () => {
  const text = await html(JS.find((s) => s.name === "ドン！")!), of = async (a: string | RegExp, b: string) => { expect(text.replace(a, b)).not.toBe(text); return open(text.replace(a, b)); };
  const color = await of('color: "#ff2e63"', "color: '#F80'");
  expect([color.touched, color.effect.nodes[0]!.values]).toEqual([false, { color: "#ff8800" }]);
  expect((await of("size: 230,", "size:300  ,")).effect.nodes[0]!.values).toEqual({ size: 300 });
  expect((await of('color: "#ff2e63"', 'color: "red"')).touched).toBe(true);
  expect((await of("size: 230,", 'size: "大きく",')).touched).toBe(true);
  expect((await of("Math.exp(-keyTime * 9) * 26", "Math.exp(-keyTime * 9) * 99")).touched).toBe(true);
  expect((await of("background: #05070a", "background: #ffffff")).touched).toBe(true);
});
test("出し方も、書き換えたまま戻る", async () => {
  const text = await html(JS.find((s) => s.name === "ためて放つ")!);
  expect(text).toContain('mode: "hold"');
  const { effect, touched } = await open(text.replace('mode: "hold"', 'mode: "once"').replace("seconds: 3", "seconds: 5").replace("out: 1.3", "out: 2"));
  expect([effect.show, touched]).toEqual([{ mode: "once", seconds: 5, out: 2 }, false]);
  expect((await open(text.replace('mode: "hold"', 'mode: "ずっと"'))).touched).toBe(true);
});
test("変えた値・線の 1 のときの値・置き場所・コメントも、そのまま戻る", async () => {
  const size = boxOf(starter().nodes[2]!).inputs.find((a) => a.type === "number")!;
  const e = named("いろいろ", setNode(setTo(setValue(starter(), 3, size, size.max), 2, "place", 0.3), 1, { memo: "ひとこと", x: -12.5 }));
  expect((await open(await html(e))).effect).toMatchObject({ nodes: e.nodes, wires: e.wires });
});
test("名前やコードに HTML の印があっても、ページが壊れない", async () => {
  const code = 'function draw(ctx, w, h,\n  word  // 文字 = "a"：</script> の説明\n) { const a = "</script><script>alert(1)</script><!--"; }';
  const g = single("箱</script>\n--> <b>", code), e = named("題</title>\n\nconst 値 = {\n<script>x</script>", { ...g, nodes: g.nodes.map((n) => (n.id === 1 ? { ...n, values: { word: '</script>"\\<!--' } } : n)) });
  const text = await html(e);
  expect(text.match(/<\/script>/g)).toHaveLength(3); // 知らせる所・エフェクト・箱のデータ
  expect(text).not.toContain("<b>");
  const { effect, touched } = await open(text);
  expect([effect.nodes[0]!.code, effect.nodes[0]!.values, touched]).toEqual([code, { word: '</script>"\\<!--' }, false]);
  expect(effect.name).not.toContain("\n");
});
test("書き出せないときは、理由を言う", async () => {
  const g = starter();
  expect(toHtml(named("a", { ...g, wires: g.wires.slice(0, 2) }))).toMatchObject({ problem: expect.stringContaining("つながっていません") });
  expect(toHtml(named("a", setCode(g, 3, "float x")))).toMatchObject({ problem: expect.stringContaining("箱「波紋」") });
});
test("ふつうの HTML は、まるごとエフェクトになる。HTML でないものは断る", async () => {
  const page = "<!DOCTYPE html>\r\n<title>花火 &amp; 音</title><body>";
  expect(await unpack(page, "x.html")).toEqual({ what: "html", name: "花火 & 音", html: { text: page.replace("\r", ""), clear: false }, keys: [] });
  expect(await unpack("<body>名前の無いページ", "もらった.HTML")).toMatchObject({ what: "html", name: "もらった" });
  expect(await unpack("こんにちは", "x.html")).toMatchObject({ problem: expect.stringContaining("HTML のファイルではない") });
});
test("手で直した HTML は、直したまま動かすこともできる。アプリの中では、消えたことを自分で知らせる", async () => {
  const e = JS.find((s) => s.name === "ためて放つ")!, text = (await html(e)).replace("<title>", "<title>直した"), got = await unpack(text);
  if ("problem" in got || got.what !== "effect") throw new Error();
  expect(got.touched).toBe(true);
  expect(got.plain).toMatchObject({ what: "html", name: "直したためて放つ", html: { text, clear: true } });
  expect(howOf({ nodes: [], wires: [], html: got.plain.html })).toMatchObject({ mode: "self", usesClose: true });
});
test("HTML のエフェクトを渡すときは、鍵だけを抜く", () => {
  const key = "sk-" + "proj-nise0kagi1nise2kagi3nise4", page = { id: "my-1", name: "a", nodes: [], wires: [], html: { text: `<script>const K = "${key}"; f(K)</script>`, clear: false } };
  const got = packHtml(page) as { html: string; secrets: { text: string }[] };
  expect([got.html.includes(key), got.html.includes("f(K)</script>"), got.secrets.map((s) => s.text)]).toEqual([false, true, [key]]);
  expect(packHtml(page, new Set([key]))).toMatchObject({ html: page.html.text });
});
test("壊れたデータ・わざとおかしくしたデータは、断る", async () => {
  const text = await html(named("a", starter())), line = text.split("\n").find((l) => l.startsWith('{"what"'))!, data = JSON.parse(line);
  const bad = async (change: (d: any) => void) => { const d = structuredClone(data); change(d); return unpack(text.replace(line, () => JSON.stringify(d))); };
  const broken = { problem: expect.stringContaining("壊れていて") };
  expect(await bad(() => {})).toHaveProperty("effect");
  expect(await bad((d) => d.wires.push({ from: 3, out: "out", to: 1, slot: "speed" }))).toMatchObject(broken); // 輪になる
  expect(await bad((d) => d.wires.push({ from: 99, out: "out", to: 1, slot: "speed" }))).toMatchObject(broken);
  expect(await bad((d) => (d.nodes[0].id = 2))).toMatchObject(broken);
  expect(await bad((d) => (d.nodes[0].id = "my/../x"))).toMatchObject(broken);
  expect(await bad((d) => (d.nodes[0].code = 5))).toMatchObject(broken);
  expect(await bad((d) => (d.nodes = d.nodes.slice(0, 3)))).toMatchObject(broken);
  expect(await bad((d) => (d.nodes = null))).toMatchObject(broken);
  expect(await bad((d) => (d.version = 2))).toMatchObject({ problem: expect.stringContaining("新しい ScenePlus+") });
  expect(((await bad((d) => { d.show = { mode: "変", seconds: -1, out: "x" }; d.nodes[0].values = { speed: {}, a: null }; d.shot = 1e9; })) as GotEffect).effect)
    .toMatchObject({ show: { mode: null, seconds: null, out: null }, shot: 0.5 });
  expect(await unpack(text.replace(line, "{"))).toMatchObject(broken);
});

// にせの鍵。そのまま書くと、GitHub の見張りが本物と間違えるので、つないで作る
const fake = { openai: "sk-" + "proj-nise0kagi1nise2kagi3nise4", google: "AI" + "za" + "Nise0Kagi1Nise2Kagi3Nise4Kagi5Nise6", github: "gh" + "p_" + "nise0kagi1nise2kagi3nise4" };
test("鍵らしい文字を見つける。用意された箱と見本では、間違えない", () => {
  for (const s of [
    `const OPENAI_KEY = "${fake.openai}";`, `headers: { "x-api-key": "${fake.openai}" }`, `"Authorization": "Bearer ${fake.openai}"`, `fetch("https://example.com/?key=${fake.google}")`,
    `let token = '${fake.github}'`, "const apiKey = `abcd1234efgh5678`", `const 鍵 = "abcd1234efgh5678"`, `{ client_secret: "abcd1234efgh5678" }`, `new Client("${fake.openai}")`, `const x = "${fake.google}"`,
  ]) expect(findSecrets(s), s).toHaveLength(1);
  for (const e of ALL) expect(findSecrets(allText(e.nodes)), e.name).toEqual([]);
  for (const s of [`const apiKey = "ここに自分の鍵を入れる:apiKey"`, `const API_KEY = "YOUR_API_KEY_123"`, `const color = "#ff8800"`]) expect(findSecrets(s), s).toEqual([]);
});
test("書き出したファイルには鍵が入らない。手元のものは変わらない。鍵ではないと言えば、そのまま入る", async () => {
  const code = `const OPENAI_KEY = "${fake.openai}";\nfunction draw(ctx, w, h) { ctx.fillText(OPENAI_KEY, 0, 0); }`, e = named("鍵", single("鍵", code)), r = await pack(e);
  if ("problem" in r) throw new Error(r.problem);
  expect(r.html).not.toContain(fake.openai);
  expect(r.secrets).toEqual([{ text: fake.openai, name: "OPENAI_KEY", service: "OpenAI" }]);
  expect(r.html).toContain("needkey");
  expect(e.nodes[0]!.code).toBe(code);
  const back = await open(r.html);
  expect([back.keys, back.touched, back.effect.nodes[0]!.code.includes(KEY_MARK + "OPENAI_KEY")]).toEqual([["OPENAI_KEY"], false, true]);
  const kept = await html(e, new Set([fake.openai]));
  expect(kept).toContain(fake.openai);
  expect(kept).not.toContain("needkey");
});

// ───── 箱1つだけを渡す（ADR 0031） ─────
test("箱40種のどれも、箱だけを書き出して開くと、値ごと同じ箱に戻る", async () => {
  for (const p of PARTS) {
    const a = boxOf(p).inputs.find((x) => x.type !== "image" && x.type !== "text"), values = a ? { [a.name]: a.type === "color" ? "#123456" : a.max } : {};
    const b = box({ name: p.name, base: p.id, kind: p.kind, code: p.code, values }), text = await boxHtml(b);
    for (const t of [text, text.replaceAll("\n", "\r\n")]) expect(await openBox(t), p.name).toEqual({ what: "box", box: { name: p.name, base: p.id, kind: p.kind, code: p.code, values }, touched: false, keys: [] });
    expect(liveWires(showOf(p)).length, p.name).toBe(showOf(p).wires.length);
    expect(() => new Module(`"use strict";${/<script type="module">([\s\S]*?)<\/script>/.exec(text)![1]!}`), p.name).not.toThrow();
  }
});
test("見本は、箱の値のまま動く。メモ帳で変えた値だけが入る。見本のために動かしている値は、混ざらない", async () => {
  const p = partOf("box:glow")!, b = box({ name: "ひかり", base: p.id, code: p.code, values: { power: 3 } }), text = await boxHtml(b);
  expect((await openBox(text)).box.values).toEqual({ power: 3 });
  expect(text).toContain("p1_power: 3,");
  const calc = partOf("box:calc")!, slot = boxOf(calc).inputs.find((a) => a.type === "number")!, moved = box({ base: calc.id, code: calc.code, values: { [slot.name]: 0.4 } });
  expect(showOf({ ...calc, values: moved.values }).wires, "数を変えるだけの箱には、動く数をつなぐ").toContainEqual(expect.objectContaining({ to: 1, slot: slot.name }));
  expect((await openBox(await boxHtml(moved))).box.values).toEqual({ [slot.name]: 0.4 });
  const now = /\n {2}p1_size: ([\d.]+),/.exec(text)!, got = await openBox(text.replace(now[0], "\n  p1_size: 0.75,"));
  expect([got.box.values, got.touched]).toEqual([{ power: 3, size: 0.75 }, false]);
  const other = /\n {2}(p[2-9]_\w+): ([\d.]+),/.exec(text)!;
  expect((await openBox(text.replace(other[0], `\n  ${other[1]}: ${Number(other[2]) + 0.1},`))).box.values, "見本用の箱を変えても、箱は変わらない").toEqual({ power: 3 });
  expect((await openBox(text.replace("float4 glow(", "/* 直した */ float4 glow("))).touched).toBe(true);
});
test("箱のページには、紹介とコードが、印を避けて入る", async () => {
  const code = '// 説明 <b>太い</b>\nfunction draw(ctx, w, h) { const a = "</pre></script><script>alert(1)</script><!--"; }', text = await boxHtml(box({ name: "<i>箱\n-->", kind: "js", code }));
  expect(text).toContain("<title>箱「&lt;i>箱 -->」</title>");
  expect(text).toContain("<p>説明 &lt;b>太い&lt;/b></p>");
  expect(text.match(/<\/script>/g)).toHaveLength(3);
  expect(text.match(/<\/pre>/g)).toHaveLength(2); // 紹介と、動かすコードの文字の中
  expect((await openBox(text)).box.code).toBe(code);
});
test("箱のデータも信じない。動かない形の箱・画面は断る", async () => {
  const p = partOf("box:wave")!, text = await boxHtml(box({ name: "ゆら", base: p.id, code: p.code })), line = text.split("\n").find((l) => l.startsWith('{"what"'))!;
  const bad = async (change: (d: any) => void) => { const d = JSON.parse(line); change(d); return unpack(text.replace(line, () => JSON.stringify(d))); };
  const broken = { problem: expect.stringContaining("壊れていて") };
  expect(await bad((d) => (d.nodes[0].code = "だめ"))).toMatchObject(broken);
  expect(await bad((d) => { d.nodes = d.nodes.filter((n: any) => n.kind === "screen").map((n: any) => ({ ...n, id: 1 })); d.wires = []; })).toMatchObject(broken);
  expect(await bad((d) => (d.what = "theme"))).toMatchObject({ problem: expect.stringContaining("新しい ScenePlus+") });
  expect(await bad((d) => { d.own = { speed: {}, a: "x", b: null }; d.nodes[0].base = "box:nai"; })).toMatchObject({ box: { base: "", values: { a: "x" } } });
  expect(((await bad((d) => (d.own = null))) as GotBox).box.values).toEqual({});
});
test("箱に書いた鍵も抜く。もらった箱が、もう道具箱にあるかが分かる", async () => {
  const code = `// 鍵を使う\nconst OPENAI_KEY = "${fake.openai}";\nfunction draw(ctx) { ctx.fillText(OPENAI_KEY, 0, 0); }`, b = box({ kind: "js", code }), text = await boxHtml(b);
  expect(text).not.toContain(fake.openai);
  expect((await openBox(text)).keys).toEqual(["OPENAI_KEY"]);
  const got = (await openBox(await boxHtml(b, new Set([fake.openai])))).box;
  expect([stateOf(got, [b]).is, stateOf(got, [{ ...b, code: code + " " + "//" }]).is, stateOf(got, []).is]).toEqual(["in", "old", "new"]);
});
