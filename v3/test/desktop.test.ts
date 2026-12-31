// 画面の絵を使う箱（ADR 0058）
import { expect, test } from "vitest";
import { readsDesktop, Shared, usesDesktop } from "../engine/desktop";
import { catchesOf, touchable, type Effect } from "../engine/effect";
import { boxOf, single } from "../engine/graph";
import { toHtml } from "../engine/page";
import { PARTS, partOf } from "../engine/parts";
import { SAMPLES, SCREENS, stuffOf } from "../engine/samples";
import { screenShader } from "../engine/shader";
import { toUnity } from "../engine/unity";

const plain: Effect = { id: "x", name: "x", ...single("画面を撮る", partOf("box:desktop")!.code, "box:desktop", "hlsl") };

test("画面の絵を読むのは、「画面を撮る」の箱だけ。3つの素材は、その絵を受け取る（ほかの絵もつなげる）", () => {
  expect(PARTS.filter((p) => readsDesktop(p.code)).map((p) => p.name)).toEqual(["画面を撮る"]);
  expect(SAMPLES.filter((s) => usesDesktop(s))).toEqual(SCREENS);
  for (const s of SCREENS) {
    const stuff = stuffOf(s), wire = s.wires.find((w) => w.to === stuff.id && w.slot === "picture");
    expect(readsDesktop(stuff.code), s.name).toBe(false);
    expect(boxOf(stuff).inputs.map((a) => a.name)).toContain("picture");
    expect(s.nodes.find((n) => n.id === wire?.from)?.base).toBe("box:desktop");
    expect(usesDesktop({ ...s, wires: s.wires.filter((w) => w !== wire) }), "画面を外せば、撮らない").toBe(false);
  }
  expect(readsDesktop("// screenImage のこと")).toBe(false);
});
test("画面につながっていなければ撮らない。HTML のエフェクトのためにも撮らない", () => {
  expect([usesDesktop(plain), usesDesktop({ ...plain, wires: [] }), usesDesktop({ ...plain, html: {} })]).toEqual([true, false, false]);
});
test("水になる画面は、なぞるだけで遊べて、クリックは下のアプリに届く", () => {
  expect([touchable(SCREENS[0]!), catchesOf(SCREENS[0]!)]).toEqual([true, []]);
});
test("書き出した HTML には、見本の画面を入れる。Unity では何も映らないと知らせる", () => {
  expect(screenShader(plain, plain.wires[0]!)).toContain("desktopNow");
  for (const s of [plain, ...SCREENS]) {
    const r = toHtml(s), html = "html" in r ? r.html : r.problem;
    expect(html).not.toContain("desktopNow");
    expect(html, "透けている所のうしろにも、見本の画面を敷く").toContain("deskUnder(");
    const u = toUnity(s);
    expect("fixed" in u && u.fixed.some((f) => f.includes("screenImage")), s.name).toBe(true);
  }
});
test("本体と同じメモリから、いちばん新しい絵だけを写す", () => {
  const all = new ArrayBuffer(64 + 3 * 8), head = new Uint32Array(all, 0, 1), bytes = new Uint8Array(all, 64), s = new Shared(all, 2, 1);
  for (let i = 0; i < 3; i++) bytes.fill(i + 1, i * 8, i * 8 + 8);
  head[0] = 4;
  const first = s.copy(undefined);
  expect([s.newest, ...new Uint8Array(first)]).toEqual([4, ...Array(8).fill(2)]);
  head[0] = 5;
  expect(s.copy(first), "入れ物は使い回す").toBe(first);
  expect(new Uint8Array(first)[0]).toBe(3);
  expect(s.copy(new ArrayBuffer(4)).byteLength, "大きさが違えば作り直す").toBe(8);
});
