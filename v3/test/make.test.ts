import { expect, test } from "vitest";
import { onlyValuesDiffer } from "../engine/effect";
import { boxOf, valueOf } from "../engine/graph";
import { SAMPLES } from "../engine/samples";
import { JS } from "./cases";
import { setValue } from "../studio/editor/edit";
import { copyOf, freeName, newId, snap, stepOf } from "../studio/common/effects";
import { begin, change, redo, undo } from "../studio/editor/history";

test("コピーは、もとのものを変えない", () => {
  const sample = JS.find((s) => s.name === "ためて放つ")!, mine = copyOf(sample, ["わたしのためて放つ"]);
  expect(mine).toMatchObject({ name: "わたしのためて放つ 2", nodes: sample.nodes, wires: sample.wires, show: { mode: "hold", seconds: null, out: 1.3 } });
  expect(mine.id).toMatch(/^my-[a-z0-9]+$/);
  expect(onlyValuesDiffer(mine, { ...sample, id: mine.id }), "書いていない出し方と null は、同じ").toBe(true);
  const size = boxOf(mine.nodes[0]!).inputs.find((a) => a.name === "size")!, big = setValue(mine, 1, size, 200);
  expect([valueOf(mine.nodes[0]!, size), valueOf(big.nodes[0]!, size), sample.nodes[0]!.values]).toEqual([120, 200, {}]);
  expect(onlyValuesDiffer(mine, big)).toBe(true);
  expect(setValue(big, 1, size, 120).nodes[0]!.values, "初めの値に戻ったら、書かない").toEqual({});
});
test("番号は、作った順に並ぶ", async () => {
  const a = newId();
  await new Promise((r) => setTimeout(r, 3));
  expect(a < newId()).toBe(true);
});
test("重ならない名前", () => {
  expect(freeName("星", [])).toBe("星");
  expect(freeName("星", ["星", "星 2"])).toBe("星 3");
});
test("スライダーの刻みは、きりのよい数", () => {
  expect([stepOf(0, 1), stepOf(60, 420), stepOf(0.2, 3)]).toEqual([0.005, 2, 0.01]);
  expect(snap(0, 1, 0.123456)).toBe(0.125);
  expect(snap(60, 420, 231.3)).toBe(232);
  expect(snap(0.002, 0.02, 0.01234)).toBe(0.0123);
  expect([snap(60, 420, 999), snap(60, 420, -1), snap(1, 1, 5)]).toEqual([420, 60, 1]);
});
test("素材の初めの値は、スライダーの刻みに乗っている", () => {
  for (const s of SAMPLES) for (const a of s.nodes.filter((n) => n.kind !== "screen").flatMap((n) => boxOf(n).inputs)) if (a.type === "number") expect(snap(a.min, a.max, a.def as number), `${s.name} の ${a.label}`).toBe(a.def);
});
test("戻す・やり直す。続けて動かした分は、1回で戻る", () => {
  let h = change(begin(0), 1, "size", 10_000);
  for (let i = 2; i <= 5; i++) h = change(h, i, "size", 10_000 + i * 100);
  h = change(h, 6, "color", 10_700);
  h = change(h, 7, "color", 12_500);
  expect(h.past).toEqual([0, 5, 6]);
  const back = undo(undo(h));
  expect([back.now, redo(back).now, redo(redo(redo(back))).now]).toEqual([5, 6, 7]);
  expect(change(back, 9, "color", 12_600), "戻したあとに変えると、やり直しは消える").toMatchObject({ past: [0, 5], now: 9, future: [] });
  expect(undo(begin(1)).now).toBe(1);
});
