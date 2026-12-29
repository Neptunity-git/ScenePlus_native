import { expect, test } from "vitest";
import { howOf, onlyValuesDiffer, type Effect } from "../engine/effect";
import { waitsForKey } from "../engine/pages";
import { askChangeHtml, askNewHtml, isCut, looksHtml, readHtml, shortUrl, titleOf, toolsIn } from "../studio/ask/html";

const PAGE = '<!DOCTYPE html>\n<html><head><title>花火</title></head><body><script>addEventListener("keydown", go)</script></body></html>\n';
const page = (text: string, show = {}): Effect => ({ id: "my-1", name: "花火", nodes: [], wires: [], html: { text, clear: false }, show });

test("AI の答えから、HTML を取り出す", () => {
  const want = { name: "花火", text: PAGE };
  expect(readHtml(PAGE)).toEqual(want);
  expect(readHtml("﻿" + PAGE.replace(/\n/g, "\r\n"))).toEqual(want);
  expect(readHtml("できました。\n```html\n" + PAGE + "```\n次に、こう変えられます：\n```js\nconst a = 1;\n```\nどうぞ")).toEqual(want);
  expect(readHtml("```css\nbody { }\n```\n```html\n<p>短い例</p>\n```\n```html\n" + PAGE + "```")).toEqual(want);
  expect(readHtml("囲みの無い答え。" + PAGE + "以上です")).toEqual({ name: "花火", text: PAGE });
  for (const no of ["", "作れません", "a < b かつ c > d", "```js\nconst a = 1;\n```", "// 箱：波紋\nfloat4 f(float2 uv) { return 0; }"]) expect(readHtml(no)).toBeNull();
});
test("HTML の中に ``` があっても、HTML から始まるなら、そのまま読む", () => {
  const text = PAGE.replace("go)", "() => { s = `a```b`; })");
  expect(readHtml(text)?.text).toBe(text);
});
test("途中で切れた答えが分かる", () => {
  expect(isCut(PAGE)).toBe(false);
  expect(isCut("<p>短い HTML</p><script>go()</script>")).toBe(false);
  expect(isCut(PAGE.slice(0, 70))).toBe(true);
  expect(isCut("<!DOCTYPE html><script>const a = ")).toBe(true);
});
test("名前を読む", () => {
  expect(titleOf("<title>\n 雪 &lt;3\n</title>")).toBe("雪 <3");
  expect(titleOf("<p>")).toBe("");
  expect(titleOf(`<title>${"長".repeat(60)}</title>`)).toBe("長".repeat(40) + "…");
  expect(looksHtml("<svg viewBox='0 0 1 1'></svg>")).toBe(true);
});
test("頼む文に、出し方と、いまの HTML と、まちがいが入る", () => {
  expect(askNewHtml("赤い花火")).toMatch(/3秒たつと[\s\S]*## お願い\n次のものの、HTML のコードを書いてください：赤い花火\n\n## 答えの形\n/);
  const hold = askChangeHtml("青く", page(PAGE, { mode: "hold" }), ["3行目：go is not defined"]);
  expect(hold).toContain("押している間だけ出て");
  expect(hold).toContain("```html\n" + PAGE.trim() + "\n```");
  expect(hold).toContain("- 3行目：go is not defined");
  expect(askChangeHtml("", page(PAGE.replace("go)", "() => close())"))).replace(/\{\{\w+\}\}/, "×")).toContain("必ず呼ぶ");
  for (const t of [askNewHtml(""), hold]) expect(t).not.toContain("{{");
});
test("出し方は、close( ) を呼ぶページなら自分で終わる。ほかは3秒", () => {
  const how = (code: string) => howOf(page(`<script>${code}</script>`)).mode;
  expect([how("close()"), how("window.close()"), how("setTimeout(() => { close(); }, 9)"), how("done(close )")]).toEqual(["self", "self", "self", "once"]);
  expect([how("audio.close()"), how("dialog.close()"), how("openAndclose()"), how("ctx.closePath()"), how("<!-- close() -->")]).toEqual(["once", "once", "once", "once", "once"]);
  expect(howOf(page(PAGE), { mode: "toggle", seconds: 9 })).toMatchObject({ mode: "toggle", seconds: 9 });
});
test("HTML が変わったら、作り直す", () => {
  expect(onlyValuesDiffer(page(PAGE), page(PAGE))).toBe(true);
  expect(onlyValuesDiffer(page(PAGE), page(PAGE + " "))).toBe(false);
  expect(onlyValuesDiffer(page(PAGE), { ...page(PAGE), html: { text: PAGE, clear: true } })).toBe(false);
});
test("叩かれるのを待つページだけ、先に開いておく", () => {
  expect([waitsForKey(PAGE), waitsForKey("<script>onkeydown = go</script>"), waitsForKey("function keyPressed() {}"), waitsForKey("<h1>時計</h1>")]).toEqual([true, true, true, false]);
});
test("道具の住所と、短い名前", () => {
  const html = `<link href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&display=swap"><script src='https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.min.js'></script>
    {"three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"} https://evil.example/a.js https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.min.js`;
  expect(toolsIn(html).map(shortUrl)).toEqual(["Dela Gothic One（fonts.googleapis.com）", "three.min.js（cdn.jsdelivr.net）"]);
});
