// 叩いたキーの場所（ADR 0051）：キーボードの表・箱・書き出し。
import { expect, test } from "vitest";
import type { Effect } from "../engine/effect";
import { boxOf } from "../engine/graph";
import { placeOf, PLACES } from "../engine/keyplace";
import { toHtml } from "../engine/page";
import { partOf, showOf } from "../engine/parts";
import { toUnity } from "../engine/unity";
import { ORDER } from "../studio/panel/keys";

const x = (code: string) => PLACES[code]![0], y = (code: string) => PLACES[code]![1];
const effect = (id: string): Effect => ({ id: "x", name: "キー", ...showOf(partOf(id)!) });

test("割り当てられるキーは、どれも場所がある。余分なものも無い", () => {
  expect(Object.keys(PLACES).sort()).toEqual([...ORDER].sort());
  for (const at of Object.values(PLACES)) for (const n of at) expect(n >= 0 && n <= 1).toBe(true);
  expect(new Set(Object.entries(PLACES).filter(([k]) => /^(Key|Digit)/.test(k)).map(([, at]) => at.join())).size, "文字と数字は、どれも違う場所").toBe(36);
});
test("左のキーほど左、上の段ほど上。文字のキーだけでも、テンキーだけでも、端から端まで届く", () => {
  for (const row of ["Digit1 Digit5 Digit0 IntlYen", "KeyQ KeyT KeyP", "KeyA KeyG KeyL", "KeyZ KeyB KeyM", "ArrowLeft ArrowDown ArrowRight", "Numpad4 Numpad5 Numpad6"]) {
    const all = row.split(" ").map(x);
    expect(all, row).toEqual([...all].sort((a, b) => a - b));
  }
  const down = ["Digit4", "KeyR", "KeyF", "KeyV", "Space"].map(y);
  expect(down).toEqual([0, 0.25, 0.5, 0.75, 1]);
  expect([x("Digit1"), x("IntlYen"), x("Space"), x("Numpad1"), x("NumpadAdd")]).toEqual([0, 1, 0.5, 0, 1]);
});
test("キーでないものは真ん中。MONITOR をクリックしたときは、その場所", () => {
  expect([placeOf("show", [0.1, 0.2]), placeOf("mouse", [0.1, 0.2]), placeOf("ArrowUp", [0.1, 0.2])]).toEqual([[0.5, 0.5], [0.1, 0.2], [0.5, 0]]);
});
test("箱の口と、書き出し。表は、使うときだけ HTML に入る", () => {
  expect(boxOf(partOf("box:keySpot")!).outputs.map((o) => o.name)).toEqual(["x", "y"]);
  expect(boxOf(partOf("box:toKey")!).inputs.map((a) => a.name)).toEqual(["picture", "wide", "size"]);
  const html = (id: string) => { const made = toHtml(effect(id)); if ("problem" in made) throw new Error(made.problem); return made.html; };
  for (const id of ["box:keySpot", "box:toKey"]) expect(html(id)).toContain("KeyQ: [0.042, 0.25]");
  expect(html("box:ripple")).not.toContain("KeyQ");
  // Unity では、スクリプトが押した所・ぶつかった所を渡す。付けないときだけ、真ん中
  expect(JSON.stringify(toUnity(effect("box:toKey")))).toContain("スクリプトが無いときに、決まった値になるもの：\\n//   ・叩いたキーの場所（keyPlace）は、いつも真ん中");
});
