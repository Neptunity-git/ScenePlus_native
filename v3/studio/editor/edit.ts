// 箱とつながりの変え方。どれも、元のものは書き換えず、新しいものを返す（「戻す」は、前のものをそのまま使う）。
import { boxOf, costOf, liveWires, MAX_COST, nodeOf, portsOf, typeOf, type Arg, type Graph, type Kind, type Node, type Value, type Wire } from "../../engine/graph";
import type { Part } from "../../engine/parts";
import { freeName } from "../common/effects";
import { arrange, freeSpot, inSpot, makeRoom, outSpot, through, wireUnder, type Spot } from "./layout";
import { tr } from "../common/tr";

export const sameWire = (a: Wire, b: Wire) => a.from === b.from && a.out === b.out && a.to === b.to && a.slot === b.slot;
export function setNode<G extends Graph>(g: G, id: number, part: Partial<Node>): G {
  return { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, ...part } : n)) };
}
/** 初めの値に戻ったものは、書かない */
export function setValue<G extends Graph>(g: G, id: number, a: Arg, v: Value): G {
  const { [a.name]: _, ...rest } = nodeOf(g, id)?.values ?? {};
  return setNode(g, id, { values: v === a.def ? rest : { ...rest, [a.name]: v } });
}
/** 線をつないだ数が、1 のときの値 */
export const setTo = <G extends Graph>(g: G, id: number, name: string, v: number): G => setNode(g, id, { to: { ...nodeOf(g, id)?.to, [name]: v } });
export const setCode = <G extends Graph>(g: G, id: number, code: string, kind?: Kind): G => setNode(g, id, { code, ...(kind && { kind }) });

/** 箱を足す。spot は左上 */
export function addPart<G extends Graph>(g: G, p: Part, spot: Spot): { next: G; id: number } {
  const id = Math.max(0, ...g.nodes.map((n) => n.id)) + 1, name = freeName(p.name, g.nodes.map((n) => n.name), "");
  const n: Node = { id, name, base: p.base ?? p.id, kind: p.kind, code: p.code, values: { ...p.values }, to: {}, x: Math.round(spot.x), y: Math.round(spot.y) };
  return { next: { ...g, nodes: [...g.nodes, n] }, id };
}
export const addFree = <G extends Graph>(g: G, p: Part, spot: Spot): { next: G; id: number } => {
  const { next, id } = addPart(g, p, spot);
  return { next: setNode(next, id, freeSpot(next, nodeOf(next, id)!)), id };
};

export const reaches = (g: Graph, from: number, to: number): boolean => from === to || g.wires.some((w) => w.from === from && reaches(g, w.to, to));
/** つなぐ。1つの入口に入る線は1本なので、前の線は外れる。つなげないときは、その理由を返す */
export function connect<G extends Graph>(g: G, w: Wire): G | string {
  if (reaches(g, w.to, w.from)) return tr("ぐるっと回るつなぎ方はできません");
  const next = { ...g, wires: [...g.wires.filter((x) => !(x.to === w.to && x.slot === w.slot)), w] };
  if (costOf(next) > MAX_COST) return tr("「光らせる」のような重い箱が重なりすぎています。1つ減らしてください");
  return next;
}
/** 「画面」のほかに箱が1つだけで、それが画面につながっているなら、その箱（ADR 0044）。
 * コードを書いている途中で読めなくなっても変わらないように、つながっているかは、書いてある線だけで見る */
export function loneOf(g: Graph): Node | null {
  const [n, ...more] = g.nodes.filter((n) => n.kind !== "screen");
  return n && !more.length && g.wires.some((w) => w.from === n.id && nodeOf(g, w.to)?.kind === "screen") ? n : null;
}
export const cut = <G extends Graph>(g: G, w: Wire): G => ({ ...g, wires: g.wires.filter((x) => !sameWire(x, w)) });
/** 箱を外す。前後は、同じ形どうしでつながったままにする */
export function removeNode<G extends Graph>(g: G, id: number): G {
  const n = nodeOf(g, id);
  if (!n || n.kind === "screen") return g;
  const live = liveWires(g), incoming = live.filter((w) => w.to === id);
  let next: G = { ...g, nodes: g.nodes.filter((x) => x !== n), wires: g.wires.filter((w) => w.from !== id && w.to !== id) };
  for (const o of live.filter((w) => w.from === id)) {
    const i = incoming.find((w) => typeOf(g, w) === typeOf(g, o)), made = i && connect(next, { from: i.from, out: i.out, to: o.to, slot: o.slot });
    if (made && typeof made !== "string") next = made;
  }
  return next;
}
/** 線 w の間に、箱 id を入れる */
export function insertInto<G extends Graph>(g: G, id: number, w: Wire): G | string {
  const way = through(nodeOf(g, id)!, typeOf(g, w));
  if (!way) return tr("形が違うので、間に入りません");
  const first = connect(cut(g, w), { from: w.from, out: w.out, to: id, slot: way.slot });
  const both = typeof first === "string" ? first : connect(first, { from: id, out: way.out, to: w.to, slot: w.slot });
  return typeof both === "string" ? both : { ...both, nodes: makeRoom(both, id, w.from, w.to) };
}
/** 箱を、そこに置く。下に線が通っていれば、間に入る */
export function place<G extends Graph>(g: G, id: number, spot: Spot): { next: G; into: boolean; why?: string } {
  const put = setNode(g, id, { x: Math.round(spot.x), y: Math.round(spot.y) }), w = wireUnder(put, nodeOf(put, id)!), made = w && insertInto(put, id, w);
  if (typeof made === "string") return { next: put, into: false, why: made };
  return made ? { next: made, into: true } : { next: put, into: false };
}
export const tidy = <G extends Graph>(g: G): G => ({ ...g, nodes: arrange(g) });

/** 線を引いている途中の、つかんでいる口 */
export type End = { dir: "in" | "out"; id: number; name: string; type: string };
/** end から、箱 id のどの口へつなげるか。空いている口で、y に近いものを選ぶ */
export function fits(g: Graph, end: End, id: number): string[] {
  const n = nodeOf(g, id);
  if (!n || id === end.id) return [];
  return (end.dir === "out" ? portsOf(n) : boxOf(n).outputs).filter((a) => a.type === end.type).map((a) => a.name);
}
/** end につながる口の名前。つながらない箱なら undefined */
export const joinOf = (end: End, p: Part): string | undefined => (end.dir === "out" ? portsOf(p) : boxOf(p).outputs).find((a) => a.type === end.type)?.name;
/** 箱を足して、end につなぐ。つながる口が spot に来るように置く（重なるなら、下へずらす） */
export function addJoined<G extends Graph>(g: G, end: End, p: Part, spot: Spot): { next: G; id: number } | string {
  const name = joinOf(end, p);
  if (!name) return tr("形が違うので、つながりません");
  const { next, id } = addPart(g, p, spot), n = nodeOf(next, id)!, at = (end.dir === "out" ? inSpot : outSpot)(n, name);
  const made = connect(setNode(next, id, freeSpot(next, { ...n, x: Math.round(2 * spot.x - at.x), y: Math.round(2 * spot.y - at.y) })), wireOf(end, id, name));
  return typeof made === "string" ? made : { next: made, id };
}
export const wireOf = (end: End, id: number, name: string): Wire => (end.dir === "out" ? { from: end.id, out: end.name, to: id, slot: name } : { from: id, out: name, to: end.id, slot: end.name });
