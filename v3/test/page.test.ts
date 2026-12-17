import { expect, test } from "vitest";
import type { Effect } from "../engine/effect";
import { boxOf, liveWires, nodeOf, single } from "../engine/graph";
import { toHtml } from "../engine/page";
import { starter } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import { allText, findSecrets, KEY_MARK } from "../engine/secrets";
import { setCode, setNode, setTo, setValue } from "../studio/edit";
import { pack, sameAs, unpack, type Unpacked } from "../studio/pack";
import { ALL, named } from "./cases";

async function html(e: Effect, not?: Set<string>) {
  const r = await pack(e, not);
  if ("problem" in r) throw new Error(`${e.name}：${r.problem}`);
  return r.html;
}
async function open(text: string): Promise<Unpacked> {
  const r = await unpack(text);
  if ("problem" in r) throw new Error(r.problem);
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
test("書き出した HTML のコードは、JavaScript として読める", async () => {
  for (const e of ALL) {
    const code = /<script type="module">([\s\S]*?)<\/script>/.exec(await html(e))![1]!;
    expect(() => new Function(`"use strict";${code}`), e.name).not.toThrow();
    expect(code, e.name).not.toMatch(/\bCALL\b|`VERTEX`|undefined/);
  }
});
test("自分のコードは、書いたまま入る", async () => {
  for (const e of SAMPLES) expect(await html(e)).toContain(e.nodes[0]!.code);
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
  const text = await html(SAMPLES.find((s) => s.name === "ドン！")!), of = async (a: string | RegExp, b: string) => { expect(text.replace(a, b)).not.toBe(text); return open(text.replace(a, b)); };
  const color = await of('color: "#ff2e63"', "color: '#F80'");
  expect([color.touched, color.effect.nodes[0]!.values]).toEqual([false, { color: "#ff8800" }]);
  expect((await of("size: 230,", "size:300  ,")).effect.nodes[0]!.values).toEqual({ size: 300 });
  expect((await of('color: "#ff2e63"', 'color: "red"')).touched).toBe(true);
  expect((await of("size: 230,", 'size: "大きく",')).touched).toBe(true);
  expect((await of("Math.exp(-keyTime * 9) * 26", "Math.exp(-keyTime * 9) * 99")).touched).toBe(true);
  expect((await of("background: #05070a", "background: #ffffff")).touched).toBe(true);
});
test("出し方も、書き換えたまま戻る", async () => {
  const text = await html(SAMPLES.find((s) => s.name === "ためて放つ")!);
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
  expect(((await bad((d) => { d.show = { mode: "変", seconds: -1, out: "x" }; d.nodes[0].values = { speed: {}, a: null }; d.shot = 1e9; })) as Unpacked).effect)
    .toMatchObject({ show: { mode: null, seconds: null, out: null }, shot: 0.5 });
  expect(await unpack("<html><body>ふつうのページ</body></html>")).toMatchObject({ problem: expect.stringContaining("入っていません") });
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
