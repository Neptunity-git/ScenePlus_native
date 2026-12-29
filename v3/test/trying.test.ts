import { expect, test } from "vitest";
import { notForTap, recount } from "../studio/common/trying";

const key = (name: string, more = {}) => ({ key: name, ctrlKey: false, altKey: false, metaKey: false, ...more });
test("叩くことに数えるキー", () => {
  for (const k of ["a", "Enter", "Delete", " ", "F5", "Tab"]) expect(notForTap(key(k)), k).toBe(false);
  for (const k of ["Control", "Shift", "PrintScreen", "AudioVolumeUp", "CapsLock"]) expect(notForTap(key(k)), k).toBe(true);
  expect(notForTap(key("z", { ctrlKey: true }))).toBe(true);
});
test("消えたものは外し、まだ出ていないものは残す", () => {
  expect(recount(["a", "b"], ["a"], [], () => false)).toEqual(["b"]);
  expect(recount(["a"], [], ["a", "live"], (id) => id === "a")).toEqual(["a"]); // キーで出した live は、数えない
});
test("消えるのと入れ違いに叩いても、見失わない", () => {
  const gone = recount(["a"], ["a"], [], () => true);
  expect(gone).toEqual([]);
  expect(recount(gone, [], ["a"], () => true)).toEqual(["a"]);
});
