// エディターの枠（ADR 0022）。境目を引っぱると大きさが、見出しを引っぱると置き場所が変わる。計算は dock.ts。
// 中身は、どこへ動かしても作り直さない（MONITOR の小窓は、置き場所の要素が替わると読み込み直しになるため）。だから、位置だけを渡す。
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { HTML, kindOf, kindPane, layout, move, openKind, PANES, panesIn, pushBar, readTree, SIMPLE, simple, spotAt, standard, STRIP, take, type Bar, type Leaf, type Pane, type Rect, type Spot, type Tree } from "./dock";
import { drag } from "../common/drag";
import { GROUPS, type Group } from "./kinds";

/** 上の2本の帯の高さ（style.css の .panel と合わせる） */
const TOP = 108;
/** 並べ方は、ふつうの画面と、箱が1つだけの簡単な画面とで、別々に覚える */
const keptAt = (isSimple: boolean) => (isSimple ? "sceneplus.layout.simple" : "sceneplus.layout");
const load = (isSimple: boolean): Tree | null => { try { return readTree(JSON.parse(localStorage.getItem(keptAt(isSimple)) ?? "null"), isSimple); } catch { return null; } };
const save = (t: Tree | null, isSimple: boolean) => { try { if (t) localStorage.setItem(keptAt(isSimple), JSON.stringify(t)); else localStorage.removeItem(keptAt(isSimple)); } catch { /* しまえなくても、いまの並べ方で使える */ } };
const box = ({ x, y, w, h }: Rect): CSSProperties => ({ left: x, top: y, width: w, height: h });
const inside = ({ x, y, w, h }: Rect): Rect => ({ x, y: y + STRIP, w, h: h - STRIP });
/** 見出しの左右の端。閉じるボタンがあれば、それも含める */
function tabAt(p: Pane): [number, number] {
  const tab = document.querySelector(`.strip [data-pane="${p}"]`)!, shut = tab.nextElementSibling;
  return [tab.getBoundingClientRect().left, (shut?.matches(".shut") ? shut : tab).getBoundingClientRect().right];
}

export type Dock = {
  /** 見出しが手前に出ているか */
  shown: (p: Pane) => boolean;
  style: (p: Pane) => CSSProperties;
  /** 見出しを手前に出す */
  show: (p: Pane) => void;
  /** 初めの並べ方から変えてあれば、戻す */
  reset?: () => void;
  /** 道具箱から別の枠に出してある種類（ADR 0026） */
  kinds: Group[];
  /** 種類を、別の枠に出す。もうあれば、手前に出す */
  openKind: (c: Group) => void;
  /** 種類をつかんで、置く所まで引っぱる */
  grabKind: (e: ReactPointerEvent, c: Group) => void;
  /** 見出し・境目・落とす所の印 */
  frame: ReactNode;
};
/** isHtml なら、isSimple も true で渡す */
export function useDock(isSimple: boolean, isHtml = false): Dock {
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  /** 変えた並べ方。変えていなければ null（窓の大きさに合わせて、初めの並べ方を作り直す） */
  const [owns, setOwns] = useState(() => ({ full: load(false), simple: load(true) })), own = isSimple ? owns.simple : owns.full;
  const setOwn = (t: Tree | null) => setOwns((o) => (isSimple ? { ...o, simple: t } : { ...o, full: t }));
  /** 手前に出した見出し。新しいものから */
  const [front, setFront] = useState<Pane[]>([]);
  const [held, setHeld] = useState<{ pane: Pane; x: number; y: number; spot: Spot | null } | null>(null);
  useEffect(() => {
    const look = () => setSize({ w: innerWidth, h: innerHeight });
    look();
    addEventListener("resize", look);
    return () => removeEventListener("resize", look);
  }, []);

  const all: Rect = { x: 0, y: TOP, w: size.w, h: Math.max(size.h - TOP, 1) }, tree = own ?? (isSimple ? simple : standard)(all.w, all.h), { leaves, bars } = layout(tree, all);
  const keep = (t: Tree | null) => { setOwn(t); save(t, isSimple); };
  const title = (p: Pane) => (isHtml ? HTML[p] : isSimple && SIMPLE[p]) || PANES[p].title;
  const show = (p: Pane) => setFront((f) => [p, ...f.filter((x) => x !== p)]);
  const onOf = ({ tabs }: Leaf) => front.find((p) => tabs.includes(p)) ?? tabs[0]!;
  const leafOf = (p: Pane) => leaves.find((l) => l.tabs.includes(p));
  /** つかんで引っぱり、放した所に置く */
  const grab = (e: ReactPointerEvent, p: Pane) => {
    if (e.button !== 0) return;
    drag(e, (ev) => setHeld({ pane: p, x: ev.clientX, y: ev.clientY, spot: spotAt(tree, all, p, ev.clientX, ev.clientY, tabAt) }), (ev, moved) => {
      setHeld(null);
      const spot = moved && spotAt(tree, all, p, ev.clientX, ev.clientY, tabAt);
      if (!spot) return;
      keep(move(tree, p, spot));
      show(p);
    });
  };
  const open = (p: ReturnType<typeof kindPane>) => { if (!panesIn(tree).includes(p)) keep(openKind(tree, p)); show(p); };
  // 道具箱は、値を動かすたびに描き直さないように、いつも同じ関数を受け取る
  const latest = useRef({ open, grab });
  latest.current = { open, grab };
  const openIt = useCallback((c: Group) => latest.current.open(kindPane(c)), []), grabIt = useCallback((e: ReactPointerEvent, c: Group) => latest.current.grab(e, kindPane(c)), []);

  const frame = <>
    {leaves.map((l) => (
      <div key={l.tabs[0]} className="strip" role="tablist" style={{ ...box(l.rect), height: STRIP }}>
        {l.tabs.map((p) => (
          <Fragment key={p}>
            <button role="tab" data-pane={p} aria-selected={p === onOf(l)} data-tip={`${title(p)}\nつかんで引っぱると、左右の順番を変えたり、ほかの場所へ動かしたりできます。大きさは、枠の境目を引っぱって変えます。`} onClick={() => show(p)} onPointerDown={(e) => grab(e, p)}>{title(p)}</button>
            {kindOf(p) && <button className="shut" aria-label={`「${PANES[p].title}」の枠を閉じる`} title="この枠を閉じる（箱は、道具箱に残ります）" onClick={() => keep(take(tree, p))}>×</button>}
          </Fragment>
        ))}
      </div>
    ))}
    {bars.map((b: Bar) => (
      <div key={[...b.path, b.at].join()} className={b.row ? "bar upright" : "bar"} role="separator" aria-orientation={b.row ? "vertical" : "horizontal"} aria-label="枠の大きさを変える" style={box(b.rect)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const to = (dx: number, dy: number) => pushBar(tree, b, b.row ? dx : dy);
          drag(e, (_, dx, dy) => setOwn(to(dx, dy)), (ev, moved) => keep(moved ? to(ev.clientX - e.clientX, ev.clientY - e.clientY) : own));
        }} />
    ))}
    {held?.spot && <div className={held.spot.rect.w > 4 ? "spot" : "spot between"} style={box(held.spot.rect)} />}
    {held && <div className="heldtab" style={{ left: held.x + 12, top: held.y + 12 }}>{title(held.pane)}</div>}
  </>;
  return { shown: (p) => { const l = leafOf(p); return !!l && onOf(l) === p; }, style: (p) => box(inside(leafOf(p)!.rect)), show, reset: own ? () => { keep(null); setFront([]); } : undefined, kinds: GROUPS.filter((c) => leafOf(kindPane(c))), openKind: openIt, grabKind: grabIt, frame };
}
