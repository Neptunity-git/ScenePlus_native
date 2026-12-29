// ノードの画面の、置き場所と大きさの計算。描く部品は Nodes.tsx。
import { boxOf, liveWires, mainType, nodeOf, portsOf, type Graph, type Node, type PortType, type Wire } from "../../engine/graph";

export const NODE_W = 184;
const HEAD = 30, ROW = 24, GAP_X = 44, GAP_Y = 26;
export type Spot = { x: number; y: number };

/** 小さな絵の高さ。数の箱は、出口の数だけグラフを縦に並べる（engine/lab.ts の faceSize と合わせる） */
export const faceHeight = (n: Node) => ({ image: 104, color: 34, number: Math.min(26 * boxOf(n).outputs.length, 208) })[mainType(n)];
export const heightOf = (n: Node) => HEAD + faceHeight(n) + 8 + ROW * Math.max(portsOf(n).length, boxOf(n).outputs.length) + 4;
/** 口の行の上端 */
export const portY = (n: Node, i: number) => HEAD + faceHeight(n) + 6 + ROW * i;
export const inSpot = (n: Node, slot: string): Spot => ({ x: n.x - 4, y: n.y + portY(n, portsOf(n).findIndex((a) => a.name === slot)) + ROW / 2 });
export const outSpot = (n: Node, out: string): Spot => ({ x: n.x + NODE_W + 2, y: n.y + portY(n, boxOf(n).outputs.findIndex((o) => o.name === out)) + ROW / 2 });

type Curve = [Spot, Spot, Spot, Spot];
export function curve(a: Spot, b: Spot): Curve {
  const d = Math.max(36, Math.abs(b.x - a.x) * 0.45);
  return [a, { x: a.x + d, y: a.y }, { x: b.x - d, y: b.y }, b];
}
export const pathOf = ([a, b, c, d]: Curve) => `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;
const along = (c: Curve, t: number): Spot => {
  const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: c.reduce((s, p, i) => s + p.x * k[i]!, 0), y: c.reduce((s, p, i) => s + p.y * k[i]!, 0) };
};
export const wireCurve = (g: Graph, w: Wire) => curve(outSpot(nodeOf(g, w.from)!, w.out), inSpot(nodeOf(g, w.to)!, w.slot));

/** 箱の中で、種類 type の線を通せる入口と出口 */
export function through(n: Node, type: PortType | null): { slot: string; out: string } | null {
  const i = portsOf(n).find((a) => a.type === type), o = boxOf(n).outputs.find((a) => a.type === type);
  return i && o ? { slot: i.name, out: o.name } : null;
}
/** まだどこにもつながっていない箱 n の下に、間に入れられる線が通っていれば、その線 */
export function wireUnder(g: Graph, n: Node): Wire | null {
  const wires = liveWires(g);
  if (wires.some((w) => w.from === n.id || w.to === n.id)) return null;
  const h = heightOf(n);
  return wires.find((w) => {
    if (!through(n, boxOf(nodeOf(g, w.from)!).outputs.find((o) => o.name === w.out)!.type)) return false;
    const c = wireCurve(g, w);
    return Array.from({ length: 23 }, (_, i) => along(c, (i + 1) / 24)).some((p) => p.x > n.x + 10 && p.x < n.x + NODE_W - 10 && p.y > n.y && p.y < n.y + h);
  }) ?? null;
}

/** つながりの順に、左から右へ並べる */
export function arrange(g: Graph): Node[] {
  const wires = liveWires(g), depth = new Map<number, number>();
  const visit = (id: number): number => {
    if (!depth.has(id)) depth.set(id, Math.max(-1, ...wires.filter((w) => w.from === id).map((w) => visit(w.to))) + 1);
    return depth.get(id)!;
  };
  const max = Math.max(...g.nodes.map((n) => visit(n.id))), placed = new Map<number, Node>();
  for (let d = 0; d <= max; d++) {
    // つなぐ相手の口の高さに合わせて並べ、線の交わりを減らす
    const want = (n: Node) => {
      const ys = wires.filter((w) => w.from === n.id && placed.has(w.to)).map((w) => inSpot(placed.get(w.to)!, w.slot).y);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
    };
    const column = g.nodes.filter((n) => depth.get(n.id) === d).map((n) => ({ n, at: want(n) })).sort((a, b) => a.at - b.at).map(({ n }) => n);
    let y = -column.reduce((s, n) => s + heightOf(n) + GAP_Y, -GAP_Y) / 2;
    for (const n of column) {
      placed.set(n.id, { ...n, x: (max - d) * (NODE_W + GAP_X), y: Math.round(y) });
      y += heightOf(n) + GAP_Y;
    }
  }
  return g.nodes.map((n) => placed.get(n.id)!);
}
/** n が、ほかの箱と重ならない所まで下げる */
export function freeSpot(g: Graph, n: Node): Node {
  const h = heightOf(n), hits = (y: number) => g.nodes.some((o) => o.id !== n.id && Math.abs(o.x - n.x) < NODE_W + 20 && o.y < y + h + 16 && y < o.y + heightOf(o) + 16);
  let { y } = n;
  while (hits(y)) y += 20;
  return { ...n, y };
}
/** 間に入れた箱 id のために、重なったら右側をまとめてずらす */
export function makeRoom(g: Graph, id: number, from: number, to: number): Node[] {
  const left = nodeOf(g, from)!, me = nodeOf(g, id)!, right = nodeOf(g, to)!, x = Math.max(me.x, left.x + NODE_W + GAP_X), shift = Math.max(x + NODE_W + GAP_X - right.x, 0);
  const after = new Set<number>(), visit = (i: number) => { if (!after.has(i)) { after.add(i); liveWires(g).forEach((w) => w.from === i && visit(w.to)); } };
  visit(to);
  return g.nodes.map((n) => (n.id === id ? { ...n, x } : shift && after.has(n.id) ? { ...n, x: n.x + shift } : n));
}

export type View = { x: number; y: number; zoom: number };
const bounds = (g: Graph) => {
  const left = Math.min(...g.nodes.map((n) => n.x)), top = Math.min(...g.nodes.map((n) => n.y));
  return { left, top, width: Math.max(...g.nodes.map((n) => n.x)) + NODE_W - left, height: Math.max(...g.nodes.map((n) => n.y + heightOf(n))) - top };
};
/** 全部の箱が見えるようにする。大きくはしない。上の案内と、左下のボタンの分を空ける（枠が低いときは、箱を小さくしすぎないように、空けない） */
export function fit(g: Graph, width: number, height: number): View {
  const [top, low] = height > 260 ? [40, 54] : [24, 24], b = bounds(g), zoom = Math.max(0.3, Math.min(1, (width - 48) / b.width, (height - top - low) / b.height));
  return { zoom, x: (width - b.width * zoom) / 2 - b.left * zoom, y: top + (height - top - low - b.height * zoom) / 2 - b.top * zoom };
}
export function allSeen(g: Graph, v: View, width: number, height: number): boolean {
  const b = bounds(g), x = b.left * v.zoom + v.x, y = b.top * v.zoom + v.y;
  return x >= 0 && y >= 0 && x + b.width * v.zoom <= width && y + b.height * v.zoom <= height;
}
