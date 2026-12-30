// 道具箱に入れた、自分の箱（ADR 0023）。入れるのは写しなので、あとで変えても消しても、作ったエフェクトは変わらない。
import { useCallback, useRef, useState } from "react";
import type { Effect } from "../../engine/effect";
import { boxOf, type Node } from "../../engine/graph";
import { firstCodeOf, PARTS, partOf, showOf, type Cat, type Part } from "../../engine/parts";
import type { Backend, MyBox } from "../backend";
import { plainName } from "../code/code";
import { freeName, newId } from "../common/effects";
import { tr } from "../common/tr";

/** 箱の種類。使う人には聞かず、口の形から決める */
export function catOf(b: { kind: MyBox["kind"]; code: string }): Cat {
  const { inputs, outputs } = boxOf(b), type = outputs[0]?.type ?? "image", images = inputs.filter((a) => a.type === "image").length;
  return type !== "image" ? type : images > 1 ? "mix" : images ? "change" : "make";
}
/** 道具箱に並べたり、つないだりできる形 */
export const toPart = (b: MyBox): Part => ({ id: b.id, name: b.name, cat: catOf(b), kind: b.kind, code: b.code, also: partOf(b.base)?.name ?? "", base: b.base, values: b.values });

/** 人に渡すファイルにするときの見本（ADR 0031 判断1）。見せたい箱は、いつも 1 番。叩くたびに変わる箱もあるので、少し長く出す */
export const showBox = (b: MyBox): Effect => ({ id: b.id, name: b.name, show: { seconds: 5 }, shot: 1, ...showOf(toPart(b)) });

/** 道具箱に入れるもの。エフェクトの中の箱か、もらった箱 */
export type BoxLook = Pick<Node, "name" | "base" | "kind" | "code" | "values">;
type Look = Pick<Node, "kind" | "code" | "values">;
const look = ({ kind, code, values }: Look) => JSON.stringify([kind, code.trim(), Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1))]);
/** 箱を道具箱に入れるとき、どうなるか。plain：用意された箱のまま / in：もう入っている（old は、それ） / old：同じ名前の、前のものがある / new：入っていない */
export function stateOf(n: BoxLook, list: MyBox[]): { is: "plain" | "new" } | { is: "in" | "old"; old: MyBox } {
  const first = firstCodeOf(n);
  if (first?.code === n.code && !Object.keys(n.values).length) return { is: "plain" };
  const same = list.find((b) => look(b) === look(n)), old = list.find((b) => b.name === n.name);
  if (same) return { is: "in", old: same };
  return old ? { is: "old", old } : { is: "new" };
}
/** 箱の写しを作る。old があれば、それと入れ替える（★ は残る） */
export const copyBox = (n: BoxLook, list: MyBox[], old?: MyBox): MyBox => ({
  version: 1, id: old?.id ?? newId(), name: old?.name ?? freeName(n.name, list.map((b) => b.name), ""), base: n.base, kind: n.kind, code: n.code, values: n.values, star: old?.star ?? false, used: Date.now(),
});
/** ★ の付いたものが先。その中は、最後に使ったものから */
export const inOrder = (list: MyBox[], usedOf = (b: MyBox) => b.used) => [...list].sort((a, b) => Number(b.star) - Number(a.star) || usedOf(b) - usedOf(a));
/** 生成AI に教える、自分の箱。長くなりすぎないように、★ を付けたものだけ。用意された箱と同じ名前のものは、番号を付けて分ける */
export function forAi(list: MyBox[]): Part[] {
  const taken = [...PARTS.map((p) => p.name), "画面"];
  return inOrder(list).filter((b) => b.star && !boxOf(b).problem).map((b) => {
    const name = freeName(plainName(b.name), taken, "");
    taken.push(name);
    return { ...toPart(b), name };
  });
}

export function useShelf(backend: Backend, first: MyBox[], onFail: (why: string) => void) {
  const [list, setList] = useState(first), told = useRef(onFail);
  told.current = onFail;
  const keep = useCallback((b: MyBox) => {
    setList((l) => (l.some((x) => x.id === b.id) ? l.map((x) => (x.id === b.id ? b : x)) : [...l, b]));
    backend.saveBox(b).catch((e: Error) => told.current(tr`保存できませんでした：${e.message}`));
  }, [backend]);
  const remove = useCallback((id: string) => {
    backend.removeBox(id).then(() => setList((l) => l.filter((b) => b.id !== id)), (e: Error) => told.current(tr`消せませんでした：${e.message}`));
  }, [backend]);
  return { list, keep, remove };
}
