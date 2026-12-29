import { expect, test } from "vitest";
import { addSet, assign, clearKeys, dropSet, effectsOn, forget, goSet, keysOf, known, layersOn, rename, replace, setLayers, setNow, stack, swap } from "../studio/panel/board";
import type { Board } from "../studio/backend";

const first: Board = { version: 1, now: 0, sets: [{ name: "セット 1", keys: { KeyA: ["a"], KeyB: ["b", "c"] } }] };

test("割り当てる・重ねる・外す", () => {
  expect(effectsOn(assign(first, "KeyA", ["x"]), "KeyA")).toEqual(["x"]);
  expect(effectsOn(assign(first, "KeyA", ["a", "b", "a"]), "KeyA")).toEqual(["a", "b"]);
  expect(setNow(assign(first, "KeyA", [])).keys).toEqual({ KeyB: ["b", "c"] });
  expect(effectsOn(first, "KeyA"), "元のものは変わらない").toEqual(["a"]);
});
test("置くと重なる。同じものは2つ入らない", () => {
  expect(effectsOn(stack(first, "KeyA", "x"), "KeyA"), "あとのものが後ろ").toEqual(["a", "x"]);
  expect(effectsOn(stack(first, "KeyZ", "x"), "KeyZ")).toEqual(["x"]);
  expect(stack(first, "KeyB", "b")).toBe(first);
});
test("見せる順は、手前のものから。並べ替えても、逆さにならない", () => {
  expect(layersOn(stack(first, "KeyB", "x"), "KeyB")).toEqual(["x", "c", "b"]);
  expect(effectsOn(setLayers(first, "KeyB", ["b", "c"]), "KeyB")).toEqual(["c", "b"]);
  expect(setLayers(first, "KeyB", layersOn(first, "KeyB"))).toEqual(first);
});
test("入れ替える。空のキーへは、移る", () => {
  expect(setNow(swap(first, "KeyA", "KeyB")).keys).toEqual({ KeyA: ["b", "c"], KeyB: ["a"] });
  expect(setNow(swap(first, "KeyA", "KeyZ")).keys).toEqual({ KeyZ: ["a"], KeyB: ["b", "c"] });
});
test("出るキーを、並んでいる順に返す", () => {
  expect(keysOf(assign(first, "KeyC", ["a"]), "a", ["KeyC", "KeyB", "KeyA"])).toEqual(["KeyC", "KeyA"]);
});
test("セットを足す・消す・名前を変える", () => {
  const two = addSet(first);
  expect([two.now, setNow(two).name, setNow(two).keys]).toEqual([1, "セット 2", {}]);
  expect(setNow(addSet(dropSet(goSet(addSet(two), 1)))).name, "名前が重ならない").toBe("セット 4");
  expect(dropSet(two)).toEqual(first);
  expect(dropSet(first)).toBe(first);
  expect(setNow(rename(first, " 本番 ")).name).toBe("本番");
  expect(rename(first, "  ")).toBe(first);
  expect(setNow(clearKeys(two))).toEqual(setNow(two));
});
test("1つを、重なりの順のまま、別のものに替える", () => {
  expect(effectsOn(replace(first, "KeyB", "b", "x"), "KeyB")).toEqual(["x", "c"]);
  expect(replace(first, "KeyB", "a", "x"), "無いものは、そのまま").toEqual(first);
});
test("消したエフェクトは、全部のセットから外れる", () => {
  const two = assign(addSet(first), "KeyZ", ["b"]);
  expect(forget(two, "b").sets.map((s) => s.keys)).toEqual([{ KeyA: ["a"], KeyB: ["c"] }, {}]);
});
test("アプリから無くなったものは、キーから外れる。全部あれば、何も変えない", () => {
  expect(known(first, new Set(["a", "c"])).sets[0]!.keys).toEqual({ KeyA: ["a"], KeyB: ["c"] });
  expect(known(first, new Set(["a", "b", "c", "d"]))).toBe(first);
});
