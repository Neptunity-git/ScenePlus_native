// エディターの枠の、大きさと置き場所の計算（ADR 0022）。描く部品は Workspace.tsx。
import { CATS, GROUPS, type Group } from "./kinds";

/** いつもある枠。title：見出し / w・h：これより小さくしない（px） */
const BASE = {
  tools: { title: "道具箱", w: 170, h: 120 },
  nodes: { title: "ノード", w: 250, h: 120 },
  wiring: { title: "つなぎ方のコード", w: 250, h: 120 },
  code: { title: "箱のコード", w: 250, h: 110 },
  monitor: { title: "MONITOR", w: 170, h: 90 },
  values: { title: "箱の中身", w: 230, h: 110 },
} as const;
/** 道具箱から別の枠に出した種類（ADR 0026）。あっても無くてもよく、閉じられる */
export type KindPane = `tools:${Group}`;
export type Pane = keyof typeof BASE | KindPane;
export const kindPane = (c: Group): KindPane => `tools:${c}`;
export const kindOf = (p: Pane): Group | null => GROUPS.find((c) => kindPane(c) === p) ?? null;
export const PANES = { ...BASE, ...Object.fromEntries(GROUPS.map((c) => [kindPane(c), { title: CATS[c][0], w: 130, h: 90 }])) } as Record<Pane, { title: string; w: number; h: number }>;
const ALWAYS = Object.keys(BASE) as Pane[];
export const panesIn = (t: Tree): Pane[] => (isLeaf(t) ? t : t.parts.flatMap(panesIn));

/** 箱が1つだけのときの、簡単な画面に出す枠と、その見出し（ADR 0034 判断7） */
export const SIMPLE: Partial<Record<Pane, string>> = { monitor: "MONITOR", code: "コード", values: "つまみ" };
/** HTML をまるごとエフェクトにしたものの見出し。並べ方は、簡単な画面と同じ（ADR 0036） */
export const HTML: typeof SIMPLE = { monitor: "MONITOR", code: "HTML", values: "設定" };

/** 並べ方。枠（中に見出しが1つ以上）か、分けたもの。row：横に並べる / sizes：大きさの比 */
export type Tree = Pane[] | Split;
export type Split = { row: boolean; parts: Tree[]; sizes: number[] };
export type Rect = { x: number; y: number; w: number; h: number };
/** 落とす所。center は、同じ枠に見出しを並べる */
export type Side = "left" | "right" | "top" | "bottom" | "center";
/** near：この枠のそば。null なら、画面全体の端 / before：見出しの並びの、この見出しの前に入れる。無ければ、いちばん右 */
export type Spot = { side: Side; near: Pane | null; before?: Pane; rect: Rect };

/** 見出しの高さと、枠と枠の間の線の太さ */
export const STRIP = 31, GAP = 1;
const isLeaf = (t: Tree): t is Pane[] => Array.isArray(t);
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const between = (min: number, v: number, max: number) => Math.min(Math.max(v, min), max);

/** 分けたものを作る。1つだけならそれ自身に、同じ向きの入れ子は1段にする */
function split(row: boolean, parts: Tree[], sizes: number[]): Tree {
  if (parts.length === 1) return parts[0]!;
  const flat = parts.map((p, i) => (!isLeaf(p) && p.row === row ? p.parts.map((q, k) => [q, (p.sizes[k]! / sum(p.sizes)) * sizes[i]!] as const) : [[p, sizes[i]!] as const])).flat();
  return { row, parts: flat.map(([p]) => p), sizes: flat.map(([, s]) => s) };
}

/** 初めの並べ方。w・h は、並べる所の大きさ。右の列は、パネルの右の欄と同じ幅にする（ADR 0018。style.css の --side） */
export function standard(w: number, h: number): Tree {
  const side = Math.round(between(290, w * 0.27, 440)) - GAP, tools = Math.round(between(206, w * 0.21, 290)), monitor = Math.ceil((side * 9) / 16) + STRIP;
  return {
    row: true, sizes: [tools, w - tools - side - 2 * GAP, side],
    parts: [["tools"], { row: false, parts: [["nodes", "wiring"], ["code"]], sizes: [60, 40] }, { row: false, parts: [["monitor"], ["values"]], sizes: [monitor, Math.max(h - monitor - GAP, 1)] }],
  };
}

/** 簡単な画面の、初めの並べ方。MONITOR を大きく、下にコード、右につまみ */
export function simple(w: number, h: number): Tree {
  const side = Math.round(between(290, w * 0.27, 440)) - GAP, left = w - side - GAP, monitor = Math.round(Math.min((left * 9) / 16, h * 0.62)) + STRIP;
  return { row: true, sizes: [left, side], parts: [{ row: false, parts: [["monitor"], ["code"]], sizes: [monitor, Math.max(h - monitor - GAP, 1)] }, ["values"]] };
}

// ───── 大きさ ─────
function minOf(t: Tree, row: boolean): number {
  if (isLeaf(t)) return Math.max(...t.map((p) => (row ? PANES[p].w : PANES[p].h + STRIP)));
  const each = t.parts.map((p) => minOf(p, row));
  return t.row === row ? sum(each) + GAP * (each.length - 1) : Math.max(...each);
}
/** total を、比のとおりに分ける。小さくなりすぎるものは、いちばん小さい大きさで止める */
export function share(sizes: number[], mins: number[], total: number): number[] {
  const need = sum(mins);
  if (need >= total) return mins.map((m) => (m * total) / need);
  const stuck = new Set<number>();
  for (;;) {
    const rest = total - sum([...stuck].map((i) => mins[i]!)), all = sum(sizes.filter((_, i) => !stuck.has(i))), want = (i: number) => (sizes[i]! / all) * rest;
    const low = sizes.flatMap((_, i) => (!stuck.has(i) && want(i) < mins[i]! ? [i] : []));
    if (!low.length) return sizes.map((_, i) => (stuck.has(i) ? mins[i]! : want(i)));
    low.forEach((i) => stuck.add(i));
  }
}
export type Leaf = { tabs: Pane[]; rect: Rect };
/** 枠と枠の境目。path・at：どの分け方の、何番目の境目か / lens・mins：その分け方の、いまの大きさと、いちばん小さい大きさ */
export type Bar = { path: number[]; at: number; row: boolean; rect: Rect; lens: number[]; mins: number[] };
export function layout(t: Tree, r: Rect, path: number[] = []): { leaves: Leaf[]; bars: Bar[] } {
  if (isLeaf(t)) return { leaves: [{ tabs: t, rect: r }], bars: [] };
  const mins = t.parts.map((p) => minOf(p, t.row)), lens = share(t.sizes, mins, (t.row ? r.w : r.h) - GAP * (t.parts.length - 1)), out = { leaves: [] as Leaf[], bars: [] as Bar[] };
  const part = (from: number, len: number): Rect => (t.row ? { ...r, x: r.x + from, w: len } : { ...r, y: r.y + from, h: len });
  let end = 0;
  t.parts.forEach((p, at) => {
    const from = Math.round(end) + GAP * at;
    end += lens[at]!;
    const to = Math.round(end) + GAP * at, inside = layout(p, part(from, to - from), [...path, at]);
    out.leaves.push(...inside.leaves);
    out.bars.push(...inside.bars);
    if (at < t.parts.length - 1) out.bars.push({ path, at, row: t.row, rect: part(to, GAP), lens, mins });
  });
  return out;
}
/** 境目を d px 動かす。となりの2つだけが変わる */
export function pushBar(t: Tree, { path, at, lens, mins }: Bar, d: number): Tree {
  const move = between(Math.min(mins[at]! - lens[at]!, 0), d, Math.max(lens[at + 1]! - mins[at + 1]!, 0)), sizes = lens.map((s, i) => (i === at ? s + move : i === at + 1 ? s - move : s));
  const go = (t: Tree, path: number[]): Tree => (isLeaf(t) ? t : !path.length ? { ...t, sizes } : { ...t, parts: t.parts.map((p, i) => (i === path[0] ? go(p, path.slice(1)) : p)) });
  return go(t, path);
}

// ───── 置き場所 ─────
/** 全体の端に落としたことになる幅と、枠の端に落としたことになる割合・全体の端に付けたときの割合 */
const EDGE = 22, NEAR = 0.28, OUTER = 0.3;
const half = (r: Rect, side: Side, part: number): Rect => ({
  left: { ...r, w: r.w * part }, right: { ...r, x: r.x + r.w * (1 - part), w: r.w * part }, top: { ...r, h: r.h * part }, bottom: { ...r, y: r.y + r.h * (1 - part), h: r.h * part }, center: r,
})[side];
/** 見出し pane を (x, y) で放したら、どこに付くか。動かないなら null。tabAt は、いま出ている見出しの、左右の端 */
export function spotAt(t: Tree, all: Rect, pane: Pane, x: number, y: number, tabAt: (p: Pane) => [left: number, right: number]): Spot | null {
  // 見出しの並びの上なら、見出しと見出しの間に入れる。画面の端でも、いちばん左に入れられるように、先に見る
  const strip = layout(t, all).leaves.find(({ rect: r }) => x >= r.x && x <= r.x + r.w && y >= r.y && y < r.y + STRIP), others = strip?.tabs.filter((p) => p !== pane) ?? [];
  if (strip && others.length) {
    const before = others.find((p) => x < (tabAt(p)[0] + tabAt(p)[1]) / 2), old = strip.tabs.indexOf(pane);
    if (old >= 0 && strip.tabs[old + 1] === before) return null;
    const line = before ? tabAt(before)[0] : tabAt(others.at(-1)!)[1];
    return { side: "center", near: others[0]!, before, rect: { x: between(strip.rect.x, line - 2, strip.rect.x + strip.rect.w - 4), y: strip.rect.y, w: 4, h: STRIP } };
  }
  const outer: Side | null = x < all.x + EDGE ? "left" : x > all.x + all.w - EDGE ? "right" : y < all.y ? "top" : y > all.y + all.h - EDGE ? "bottom" : null;
  if (outer) return isLeaf(t) && t.length === 1 ? null : { side: outer, near: null, rect: half(all, outer, OUTER) };
  const leaf = layout(t, all).leaves.find(({ rect: r }) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h), near = leaf?.tabs.find((p) => p !== pane);
  if (!leaf || !near) return null;
  const r = leaf.rect, fx = (x - r.x) / r.w, fy = (y - r.y - STRIP) / (r.h - STRIP), far: [Side, number][] = [["left", fx], ["right", 1 - fx], ["top", fy], ["bottom", 1 - fy]];
  const [side, d] = far.reduce((a, b) => (b[1] < a[1] ? b : a)), at: Side = fy < 0 || d > NEAR ? "center" : side;
  return at === "center" && leaf.tabs.includes(pane) ? null : { side: at, near, rect: half(r, at, 0.5) };
}
/** 見出し pane を外す。ほかに何も無ければ null */
export const take = (t: Tree, pane: Pane): Tree | null => {
  if (isLeaf(t)) return t.includes(pane) ? (t.length > 1 ? t.filter((p) => p !== pane) : null) : t;
  const kept = t.parts.flatMap((p, i) => { const now = take(p, pane); return now ? [[now, t.sizes[i]!] as const] : []; });
  return kept.length ? split(t.row, kept.map(([p]) => p), kept.map(([, s]) => s)) : null;
};
const join = (t: Tree, pane: Pane, side: Side, part: number): Tree => {
  const first = side === "left" || side === "top";
  return split(side === "left" || side === "right", first ? [[pane], t] : [t, [pane]], first ? [part, 1 - part] : [1 - part, part]);
};
/** 種類を、道具箱の下に出す。前に出したものがあれば、その下。道具箱の列の高さを、ほかのものと分け合う */
export function openKind(t: Tree, pane: KindPane): Tree {
  if (panesIn(t).includes(pane)) return t;
  const isTools = (t: Tree) => isLeaf(t) && t.some((p) => p === "tools" || kindOf(p)), home = (t: Tree) => isLeaf(t) && t.includes("tools");
  const go = (t: Tree): Tree => {
    if (isLeaf(t)) return home(t) ? split(false, [t, [pane]], [1, 1]) : t;
    const from = t.parts.findIndex(home);
    if (t.row || from < 0) return split(t.row, t.parts.map(go), t.sizes);
    let to = from + 1;
    while (to < t.parts.length && isTools(t.parts[to]!)) to++;
    const n = to - from, sizes = t.sizes.map((s, i) => (i >= from && i < to ? (s * n) / (n + 1) : s)), mine = sum(t.sizes.slice(from, to)) / (n + 1);
    return split(false, [...t.parts.slice(0, to), [pane], ...t.parts.slice(to)], [...sizes.slice(0, to), mine, ...sizes.slice(to)]);
  };
  return go(t);
}
/** 見出し pane を、spot に移す。まだ無ければ、そこに出す */
export function move(t: Tree, pane: Pane, { side, near, before }: Pick<Spot, "side" | "near" | "before">): Tree {
  const rest = take(t, pane);
  if (!rest || near === pane) return t;
  if (!near) return join(rest, pane, side, OUTER);
  const go = (t: Tree): Tree => (!isLeaf(t) ? split(t.row, t.parts.map(go), t.sizes) : !t.includes(near) ? t : side === "center" ? (before && t.includes(before) ? t.flatMap((p) => (p === before ? [pane, p] : [p])) : [...t, pane]) : join(t, pane, side, 0.5));
  return go(rest);
}

/** しまってあった並べ方を確かめる。枠が足りない・多い・形が違うなら null（初めの並べ方にする） */
export function readTree(v: unknown, isSimple = false): Tree | null {
  const need = isSimple ? (Object.keys(SIMPLE) as Pane[]) : ALWAYS;
  const seen: Pane[] = [];
  const ok = (t: unknown): t is Tree => {
    if (Array.isArray(t)) return t.length > 0 && t.every((p) => (need.includes(p) || (!isSimple && kindOf(p))) && seen.push(p));
    const s = t as Partial<Split> | null;
    return typeof s === "object" && !!s && typeof s.row === "boolean" && Array.isArray(s.parts) && s.parts.length > 1 && Array.isArray(s.sizes) && s.sizes.length === s.parts.length && s.sizes.every((n) => Number.isFinite(n) && n > 0) && s.parts.every(ok);
  };
  return ok(v) && new Set(seen).size === seen.length && need.every((p) => seen.includes(p)) ? v : null;
}
