import { expect, test } from "vitest";
import type { Folders, Mine } from "../studio/backend";
import { newOne, twinOf } from "../studio/common/effects";
import { dropFolder, folderOf, found, moveTo, newFolder, placeFolder, putFolder, renameFolder } from "../studio/panel/folders";

const two: Folders = { version: 1, list: [{ id: "a", name: "配信用", effects: ["my-1", "my-2"] }, { id: "b", name: "練習", effects: [] }] };
const inside = (f: Folders) => f.list.map((x) => `${x.name}:${x.effects.join(",")}`).join(" ");

test("1つのエフェクトが入るのは、1つのフォルダだけ", () => {
  expect(inside(moveTo(two, "my-1", "b"))).toBe("配信用:my-2 練習:my-1");
  expect(inside(moveTo(two, "my-1", null))).toBe("配信用:my-2 練習:");
  expect(inside(moveTo(two, "my-3", "b")), "入っていなかったもの").toBe("配信用:my-1,my-2 練習:my-3");
  expect(inside(moveTo(two, "my-1", "もう無い"))).toBe("配信用:my-2 練習:");
  expect(inside(two), "もとは変わらない").toBe("配信用:my-1,my-2 練習:");
});
test("変わらないときは、同じものを返す（保存し直さない）", () => {
  expect(moveTo(two, "my-1", "a")).toBe(two);
  expect(moveTo(two, "my-9", null)).toBe(two);
});
test("同じ名前のフォルダには、番号が付く", () => {
  const one = putFolder(two, newFolder(two));
  expect(newFolder(one).name).toBe("フォルダ 2");
  expect(renameFolder(two, "b", "配信用").list[1]!.name).toBe("配信用 2");
  expect(renameFolder(two, "a", "配信用").list[0]!.name).toBe("配信用");
});
test("消したフォルダを戻すと、前の場所に、中身ごと戻る。その間に移したものは、移した先に残る", () => {
  const gone = dropFolder(two, "a");
  expect(folderOf(gone, "my-1")).toBeUndefined();
  expect(putFolder(gone, two.list[0]!, 0)).toEqual(two);
  expect(inside(putFolder(moveTo(gone, "my-1", "b"), two.list[0]!, 0))).toBe("配信用:my-2 練習:my-1");
});
test("並べ替える。戻すと、もとの順になる", () => {
  const three = putFolder(two, { id: "c", name: "その他", effects: [] }), order = (f: Folders) => f.list.map((x) => x.id).join("");
  expect([placeFolder(three, "a", 2), placeFolder(three, "c", 0), placeFolder(three, "a", 1)].map(order)).toEqual(["bca", "cab", "bac"]);
  expect(placeFolder(placeFolder(three, "a", 2), "a", 0)).toEqual(three);
  expect(placeFolder(three, "b", 1), "動かなければ、同じもの").toBe(three);
  expect(placeFolder(three, "もう無い", 0)).toBe(three);
});
test("名前・フォルダの名前・中の箱の名前から、さがせる", () => {
  const e: Mine = { ...newOne([]), name: "Big 落雷" };
  expect([found(e, "big "), found(e, "配信", "配信用"), found(e, "波紋"), found(e, "花火")]).toEqual(["", "", "波紋", null]);
  expect(found(e, "画面"), "「画面」の箱は、どれにもあるので見ない").toBeNull();
});
test("コピーは、番号だけが違う名前になり、別のものとして残る", () => {
  const e: Mine = { ...newOne([]), name: "落雷" }, two = twinOf(e, ["落雷"]);
  expect(two).toMatchObject({ name: "落雷 2", nodes: e.nodes, wires: e.wires });
  expect(two.id).not.toBe(e.id);
  expect(twinOf(two, ["落雷", "落雷 2"]).name).toBe("落雷 3");
});
