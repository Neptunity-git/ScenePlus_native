import { expect, test } from "vitest";
import { GAP, layout, move, PANES, pushBar, readTree, share, spotAt, standard, STRIP, type Pane, type Rect, type Side, type Tree } from "../studio/dock";

const ALL: Rect = { x: 0, y: 108, w: 1440, h: 792 }, first = standard(ALL.w, ALL.h), panes = Object.keys(PANES) as Pane[];
const at = (t: Tree, pane: Pane, all = ALL) => layout(t, all).leaves.find((l) => l.tabs.includes(pane))!.rect;
const bar = (t: Tree, row: boolean, n = 0) => layout(t, ALL).bars.filter((b) => b.row === row)[n]!;
/** すき間なく、重ならずに並んでいる */
function whole(t: Tree, all = ALL) {
  const { leaves, bars } = layout(t, all), area = (r: Rect) => r.w * r.h;
  expect(leaves.flatMap((l) => l.tabs).sort()).toEqual([...panes].sort());
  expect([...leaves, ...bars].reduce((s, { rect }) => s + area(rect), 0)).toBe(area(all));
  for (const { rect: r } of leaves) expect(r.x >= all.x && r.y >= all.y && r.x + r.w <= all.x + all.w && r.y + r.h <= all.y + all.h && r.w > 0 && r.h > 0).toBe(true);
}

test("初めの並べ方は、右の列がパネルの右の欄と同じ幅で、MONITOR は 16:9", () => {
  for (const [w, h] of [[860, 492], [1180, 672], [1440, 792], [1920, 972]] as const) {
    const all = { x: 0, y: 108, w, h }, t = standard(w, h), m = at(t, "monitor", all);
    whole(t, all);
    expect(m.w + GAP).toBe(Math.round(Math.min(Math.max(290, w * 0.27), 440)));
    expect(Math.abs(m.h - STRIP - (m.w * 9) / 16)).toBeLessThan(1);
    expect(m.x + m.w).toBe(w);
  }
});
test("比のとおりに分け、小さくなりすぎるものは止める", () => {
  expect(share([1, 3], [10, 10], 400)).toEqual([100, 300]);
  expect(share([1, 99], [50, 50], 400)).toEqual([50, 350]);
  expect(share([1, 1], [300, 100], 200)).toEqual([150, 50]);
});
test("境目を動かすと、となりの2つだけが変わり、小さくなりすぎる前に止まる", () => {
  const wide = pushBar(first, bar(first, true, 1), -200);
  whole(wide);
  expect(at(wide, "values").w).toBe(at(first, "values").w + 200);
  expect(at(wide, "tools")).toEqual(at(first, "tools"));
  expect(at(pushBar(first, bar(first, true, 1), -9999), "code").w).toBe(250);
  expect(at(pushBar(first, bar(first, false), 9999), "code").h).toBe(PANES.code.h + STRIP);
});
test("どの見出しを、どこに移しても、すき間も抜けも無い", () => {
  for (const pane of panes) for (const near of [null, ...panes]) for (const side of ["left", "right", "top", "bottom", ...(near ? ["center"] : [])] as Side[]) {
    const t = move(first, pane, { side, near });
    whole(t);
    expect(readTree(JSON.parse(JSON.stringify(t)))).toEqual(t);
  }
});
test("コードを下の端に移すと、横いっぱいになる。枠の右に付けると、半分ずつになる", () => {
  expect(at(move(first, "code", { side: "bottom", near: null }), "code").w).toBe(ALL.w);
  const t = move(first, "wiring", { side: "right", near: "nodes" });
  expect(Math.abs(at(t, "nodes").w - at(t, "wiring").w)).toBeLessThanOrEqual(1);
  expect(at(t, "wiring").x).toBeGreaterThan(at(t, "nodes").x);
  expect(at(move(t, "wiring", { side: "center", near: "nodes" }), "wiring")).toEqual(at(first, "wiring"));
});
test("放した所で、付く場所が決まる", () => {
  const spot = (pane: Pane, x: number, y: number) => { const s = spotAt(first, ALL, pane, x, y); return s && [s.side, s.near]; }, n = at(first, "nodes"), c = at(first, "code");
  expect(spot("code", n.x + n.w / 2, n.y + n.h / 2)).toEqual(["center", "nodes"]);
  expect(spot("code", n.x + n.w - 30, n.y + n.h / 2)).toEqual(["right", "nodes"]);
  expect(spot("code", n.x + 5, n.y + 10)).toEqual(["center", "nodes"]);
  expect(spot("code", 600, ALL.y + ALL.h - 5)).toEqual(["bottom", null]);
  expect(spot("code", c.x + 100, c.y + 100)).toBeNull();
  expect(spot("wiring", n.x + n.w / 2, n.y + n.h / 2)).toBeNull();
  expect(spot("wiring", n.x + 30, n.y + n.h / 2)).toEqual(["left", "nodes"]);
});
test("しまってあった並べ方が壊れていたら、使わない", () => {
  expect(readTree(first)).toEqual(first);
  for (const bad of [null, 3, [], ["nodes"], { row: true, parts: [panes], sizes: [1] }, [...panes, "nodes"], ["x", ...panes], { row: true, parts: [panes.slice(1), [panes[0]]], sizes: [1, 0] }]) expect(readTree(bad)).toBeNull();
});
