// ノードの画面：箱を線でつなぐ（ADR 0010 判断1）。変え方は edit.ts、置き場所の計算は layout.ts。
import { useContext, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { howOf } from "../../engine/effect";
import { boxOf, liveWires, mainType, MARK, nodeOf, portsOf, typeOf, type Node, type PortType, type Wire } from "../../engine/graph";
import { firstCodeOf, partOf, type Part } from "../../engine/parts";
import type { Trouble } from "../../engine/shader";
import type { Mine, MyBox } from "../backend";
import { drag } from "../common/drag";
import { addJoined, addPart, connect, cut, fits, joinOf, loneOf, place, removeNode, sameWire, setNode, tidy, wireOf, type End } from "./edit";
import { Join } from "./Join";
import { Lab } from "../common/lab";
import { useView } from "../common/prefs";
import { CATS, groupOf } from "./kinds";
import { allSeen, curve, faceHeight, fit, heightOf, inSpot, NODE_W, outSpot, pathOf, portY, wireCurve, wireUnder, type Spot, type View } from "./layout";
import { BOX_DATA, dragging } from "./Tile";
import { tr } from "../common/tr";

export type Views = Map<string, View & { size: string }>;
/** 選んでいるもの。auto：使う人ではなく、アプリが選んでおいた（Delete キーでは外さない） */
export type Picked = { node: number; auto?: true } | { wire: Wire } | null;
type Props = {
  effect: Mine;
  picked: Picked;
  /** エフェクトごとの、前に見ていた所。画面の大きさと箱の数が同じなら、開き直したときに、そこへ戻す */
  views: Views;
  troubles: Trouble[];
  /** 道具箱に入れた、自分の箱。つながる箱の小窓に並べる */
  mine: MyBox[];
  onKeep: (b: MyBox) => void;
  onPick: (p: Picked) => void;
  /** 箱をつかんで動かしている。over：道具箱の上に来ている。放したら null */
  onCarry: (n: Node | null, over: boolean) => void;
  /** 箱を、道具箱の上で放した */
  onShelve: (n: Node) => void;
  onChange: (next: Mine, mark: string) => void;
  onSay: (text: string) => void;
};
/** 線を引いている途中。spot は、線の先 */
type Pull = { end: End; spot: Spot; without: Wire | null };

/** 「画面」の箱に出す、いまの出し方 */
const shortHow = (e: Mine) => { const h = howOf(e, e.show); return { once: tr`${h.seconds}秒で消える`, hold: tr("押している間"), toggle: tr("もう一度叩くまで"), self: tr("自分で終わる") }[h.mode]; };

export function Nodes({ effect, picked, views, troubles, mine, onKeep, onPick, onCarry, onShelve, onChange, onSay }: Props) {
  const board = useRef<HTMLDivElement>(null), lab = useContext(Lab), sort = useView();
  const [view, setView] = useState<View>(() => views.get(effect.id) ?? { x: 0, y: 0, zoom: 1 });
  /** つかんでいる箱の、いまの場所。放すまでは、しまわない。out：ノードの画面の外に出ている（箱は元の場所に見せて、名札だけを運ぶ） */
  const [held, setHeld] = useState<{ id: number; spot: Spot; out?: { x: number; y: number } } | null>(null);
  const [pull, setPull] = useState<Pull | null>(null);
  /** 線を何もない所で放して、つながる箱を選んでいる。x・y：放した所（画面の上の px） */
  const [joining, setJoining] = useState<{ end: End; spot: Spot; x: number; y: number } | null>(null);
  /** 道具箱から引っぱっている箱の場所 */
  const [coming, setComing] = useState<{ part: Part; spot: Spot } | null>(null);

  const g = held ? setNode(effect, held.id, held.spot) : effect;
  const now = () => [...size(), effect.nodes.length].join();
  const size = () => [board.current!.clientWidth, board.current!.clientHeight] as const;
  const toWorld = (e: { clientX: number; clientY: number }, v = view): Spot => {
    const r = board.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom };
  };
  const ghost = coming && addPart(g, coming.part, coming.spot), under = held?.out ? null : held ? wireUnder(g, nodeOf(g, held.id)!) : ghost && wireUnder(ghost.next, nodeOf(ghost.next, ghost.id)!);

  // 初めて開いたときと、箱が外にはみ出したときは、全部見えるようにする
  useLayoutEffect(() => { if (views.get(effect.id)?.size !== now()) setView(fit(effect, ...size())); }, [effect.id]);
  useEffect(() => void views.set(effect.id, { ...view, size: now() }), [view, effect.nodes.length]);
  const count = useRef(effect.nodes.length);
  useEffect(() => {
    if (count.current !== effect.nodes.length && !allSeen(effect, view, ...size())) setView(fit(effect, ...size()));
    count.current = effect.nodes.length;
  }, [effect.nodes.length]);
  // 枠や窓の大きさを変えて、見えていた箱がはみ出したら、また全部見えるようにする。全体を見たままなら、広げたときも合わせ直す
  const latest = useRef({ effect, view });
  latest.current = { effect, view };
  useEffect(() => {
    let old = size();
    const watch = new ResizeObserver(() => {
      const { effect, view } = latest.current, next = size();
      if (next[0] === old[0] && next[1] === old[1]) return;
      const whole = fit(effect, ...old), still = Math.abs(view.x - whole.x) + Math.abs(view.y - whole.y) < 1 && Math.abs(view.zoom - whole.zoom) < 0.001;
      if (still || (allSeen(effect, view, ...old) && !allSeen(effect, view, ...next))) setView(fit(effect, ...next));
      else views.set(effect.id, { ...view, size: [...next, effect.nodes.length].join() });
      old = next;
    });
    watch.observe(board.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const el = board.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => {
        const p = toWorld(e, v), zoom = Math.max(0.3, Math.min(1.6, v.zoom * Math.exp(-e.deltaY * 0.001)));
        return { zoom, x: v.x + p.x * (v.zoom - zoom), y: v.y + p.y * (v.zoom - zoom) };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // 箱の小さな絵は、隔離した小窓の中で描いてもらう
  const faces = useRef(new Map<number, HTMLCanvasElement>());
  useEffect(() => lab.hear((m) => {
    if (m.t !== "face") return;
    const c = faces.current.get(m.id)?.getContext("bitmaprenderer");
    if (c) c.transferFromImageBitmap(m.face);
    else m.face.close();
  }), [lab]);

  const drop = (id: number, spot: Spot, from: Mine, mark: string) => {
    const { next, into, why } = place(from, id, spot), name = nodeOf(from, id)!.name;
    onChange(next, mark);
    if (into) {
      onSay(tr`「${name}」を、線の間に入れました`);
      if (!allSeen(next, view, ...size())) setView(fit(next, ...size()));
    } else if (why) onSay(why);
  };
  const grabNode = (e: ReactPointerEvent, n: Node) => {
    onPick({ node: n.id });
    const at = (dx: number, dy: number) => ({ id: n.id, spot: { x: n.x + dx / view.zoom, y: n.y + dy / view.zoom } });
    const over = (ev: PointerEvent) => { const el = document.elementFromPoint(ev.clientX, ev.clientY); return board.current!.contains(el) ? "board" : n.kind !== "screen" && el?.closest("[data-shelf]") ? "shelf" : "out"; };
    drag(e, (ev, dx, dy) => {
      const on = over(ev);
      setHeld(on === "board" ? at(dx, dy) : { id: n.id, spot: n, out: { x: ev.clientX, y: ev.clientY } });
      if (n.kind !== "screen") onCarry(n, on === "shelf");
    }, (ev, moved) => {
      setHeld(null);
      onCarry(null, false);
      if (!moved) return;
      // 道具箱に入れるのは写しなので、箱は元の場所に残る。ほかの所で放しても、見えない所へ行かないように、元の場所に戻す
      const on = over(ev);
      if (on === "shelf") onShelve(n);
      else if (on === "board") drop(n.id, at(ev.clientX - e.clientX, ev.clientY - e.clientY).spot, effect, tr`箱${n.id}を動かす`);
    });
  };
  /** 口をつかんで線を引く。つながっている入口をつかんだら、その線の先をつかんで外す */
  const grabPort = (e: ReactPointerEvent, n: Node, dir: "in" | "out", name: string, type: PortType) => {
    const old = dir === "in" ? liveWires(effect).find((w) => w.to === n.id && w.slot === name) ?? null : null;
    const end: End = old ? { dir: "out", id: old.from, name: old.out, type } : { dir, id: n.id, name, type };
    /** つながる口。形が合わない箱の上なら "wrong" */
    const target = (ev: PointerEvent): Wire | "wrong" | null => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY), box = el?.closest<HTMLElement>(".node"), id = Number(box?.dataset.id);
      if (!box || id === end.id) return null;
      const list = fits(effect, end, id), port = el!.closest<HTMLElement>(".port"), to = nodeOf(effect, id)!, { y } = toWorld(ev);
      if (!list.length || (port && port.dataset.dir !== end.dir && port.dataset.type !== end.type)) return "wrong";
      if (port && port.dataset.dir !== end.dir && list.includes(port.dataset.name!)) return wireOf(end, id, port.dataset.name!);
      const taken = (s: string) => end.dir === "out" && liveWires(effect).some((w) => w !== old && w.to === id && w.slot === s), free = list.filter((s) => !taken(s));
      const far = (s: string) => Math.abs((end.dir === "out" ? inSpot(to, s) : outSpot(to, s)).y - y);
      return wireOf(end, id, [...(free.length ? free : list)].sort((a, b) => far(a) - far(b))[0]!);
    };
    drag(e, (ev) => {
      const t = target(ev), to = t && t !== "wrong" ? (end.dir === "out" ? inSpot(nodeOf(effect, t.to)!, t.slot) : outSpot(nodeOf(effect, t.from)!, t.out)) : toWorld(ev);
      setPull({ end, spot: to, without: old });
    }, (ev, moved) => {
      setPull(null);
      if (!moved) return onPick(old ? { wire: old } : { node: n.id });
      const t = target(ev), base = old ? cut(effect, old) : effect;
      if (t === "wrong") onSay(tr`形が違うので、つながりません（${MARK[type]} は ${MARK[type]} へ）`);
      else if (t) {
        const made = connect(base, t);
        if (typeof made === "string") onSay(made);
        else if (!old || !sameWire(old, t)) onChange(made, "つなぐ");
      } else if (old) onChange(base, "線を外す");
      else if (onEmpty(ev)) setJoining({ end, spot: toWorld(ev), x: ev.clientX, y: ev.clientY });
    });
  };
  const onEmpty = (ev: PointerEvent) => { const el = document.elementFromPoint(ev.clientX, ev.clientY); return !!el && board.current!.contains(el) && !el.closest(".node, .corner"); };
  /** 小窓で選んだ箱を足して、つなぐ */
  const join = (p: Part) => {
    const { end, spot } = joining!, made = addJoined(effect, end, p, spot);
    setJoining(null);
    if (typeof made === "string") return onSay(made);
    const n = nodeOf(made.next, made.id)!, port = (end.dir === "out" ? portsOf(n) : boxOf(n).outputs).find((a) => a.name === joinOf(end, p))!;
    onChange(made.next, `箱${made.id}をつないで足す`);
    onPick({ node: made.id });
    onSay(tr`「${n.name}」の ${MARK[port.type as PortType]} ${port.label} につなぎました`);
  };
  const nameOfEnd = ({ dir, id, name }: End) => { const n = nodeOf(effect, id)!; return `${n.name}．${(dir === "out" ? boxOf(n).outputs : portsOf(n)).find((a) => a.name === name)?.label}`; };
  const onDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const el = e.target as Element, box = el.closest<HTMLElement>(".node"), port = el.closest<HTMLElement>(".port"), wire = el.closest<SVGElement>("[data-wire]");
    if (el.closest("button")) return;
    (document.activeElement as HTMLElement | null)?.blur(); // 書きかけの欄は、ここで決まる
    if (e.button === 0 && box) {
      const n = nodeOf(effect, Number(box.dataset.id))!;
      return port ? grabPort(e, n, port.dataset.dir as "in" | "out", port.dataset.name!, port.dataset.type as PortType) : grabNode(e, n);
    }
    if (e.button === 0 && wire) return onPick({ wire: liveWires(effect)[Number(wire.dataset.wire)]! });
    if (e.button === 0) onPick(null);
    const { x, y } = view;
    drag(e, (_, dx, dy) => setView((v) => ({ ...v, x: x + dx, y: y + dy })), () => {});
  };

  const over = (e: DragEvent) => {
    if (!dragging.part || !e.dataTransfer.types.includes(BOX_DATA)) return;
    e.preventDefault();
    const p = toWorld(e), part = dragging.part, spot = { x: p.x - NODE_W / 2, y: p.y - 40 };
    if (coming?.spot.x !== spot.x || coming.spot.y !== spot.y) setComing({ part, spot });
  };
  const onDrop = (e: DragEvent) => {
    setComing(null);
    const part = dragging.part, p = toWorld(e);
    if (!part) return;
    e.preventDefault();
    const { next, id } = addPart(effect, part, { x: p.x - NODE_W / 2, y: p.y - 40 });
    drop(id, nodeOf(next, id)!, next, tr`箱${id}を足す`);
    onPick({ node: id });
  };

  const wires = liveWires(g), isPicked = (w: Wire) => !!picked && "wire" in picked && sameWire(picked.wire, w);
  const drawn = pull ?? joining, line = drawn && (drawn.end.dir === "out" ? curve(outSpot(nodeOf(g, drawn.end.id)!, drawn.end.name), drawn.spot) : curve(drawn.spot, inSpot(nodeOf(g, drawn.end.id)!, drawn.end.name)));
  return <>
    <div ref={board} className={pull ? "board pulling" : "board"} role="application" aria-label={tr("ノード：箱を線でつなぐ")} style={{ backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={onDown} onDragOver={over} onDragLeave={(e) => { if (!board.current!.contains(e.relatedTarget as Element | null)) setComing(null); }} onDrop={onDrop}>
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
        <svg className="wires">
          {wires.map((w, i) => {
            if (pull?.without && sameWire(pull.without, w)) return null;
            const d = pathOf(wireCurve(g, w));
            return (
              <g key={`${w.to} ${w.slot}`} data-wire={i} className={`${typeOf(g, w)}${isPicked(w) ? " picked" : ""}${under && sameWire(under, w) ? " target" : ""}`}
                onDoubleClick={() => { onPick(null); onChange(cut(effect, w), "線を外す"); }}>
                <path className="line" d={d} /><path className="hit" d={d} data-tip={tr`${nodeOf(g, w.from)!.name} → ${nodeOf(g, w.to)!.name}\nクリックで選び、Delete キーで外せます（2回クリックでも外れます）`} />
              </g>
            );
          })}
        </svg>
        {g.nodes.map((n) => (
          <NodeBox key={n.id} node={n} how={n.kind === "screen" ? shortHow(effect) : undefined} picked={!!picked && "node" in picked && picked.node === n.id} held={held?.id === n.id} bad={troubles.some((t) => t.box === n.id)}
            wired={wires.filter((w) => w.to === n.id && !(pull?.without && sameWire(pull.without, w))).map((w) => w.slot).join(" ")} fits={pull ? (pull.end.id === n.id ? `${pull.end.dir} ${pull.end.name}` : fits(effect, pull.end, n.id).map((s) => `${pull.end.dir === "out" ? "in" : "out"} ${s}`).join("\n")) : null}
            faces={faces.current} onRemove={() => { onPick(null); onChange(removeNode(effect, n.id), "箱を外す"); }} />
        ))}
        {line && <svg className="wires front"><g className={drawn!.end.type}><path className="draft" d={pathOf(line)} /></g></svg>}
        {ghost && <div className={`node ghost ${mainType(coming!.part)}`} style={{ left: coming!.spot.x, top: coming!.spot.y, height: heightOf(nodeOf(ghost.next, ghost.id)!) }}><div className="head"><b>{coming!.part.name}</b></div></div>}
      </div>
      {loneOf(effect) && !coming && <p className="next">{tr`「${CATS[groupOf(partOf("box:kaleido")!, sort)][1]}」の箱を、太い線の上に落としてみよう`}</p>}
      <div className="corner">
        <button className="small" onClick={() => setView(fit(effect, ...size()))} title={tr("箱を全部、画面の中に入れる")}>{tr("全体を見る")}</button>
        <button className="small" onClick={() => { const next = tidy(effect); onChange(next, "並べ直す"); setView(fit(next, ...size())); }} title={tr("つながりの順に、左から右へ並べる")}>{tr("並べ直す")}</button>
      </div>
    </div>
    {held?.out && createPortal(<div className="heldtab" style={{ left: held.out.x + 12, top: held.out.y + 12 }}>{nodeOf(effect, held.id)?.name}</div>, document.body)}
    {joining && <Join end={joining.end} from={nameOfEnd(joining.end)} x={joining.x} y={joining.y} mine={mine} onPick={join} onKeep={onKeep} onClose={() => setJoining(null)} />}
  </>;
}

type BoxProps = { node: Node; how?: string; picked: boolean; held: boolean; bad: boolean; /** 線が入っている入口 */ wired: string; /** 線を引いている間の、つながる口。引いていなければ null */ fits: string | null; faces: Map<number, HTMLCanvasElement>; onRemove: () => void };
function NodeBox({ node: n, how, picked, held, bad, wired, fits, faces, onRemove }: BoxProps) {
  const box = boxOf(n), can = fits?.split("\n"), first = firstCodeOf(n), slots = wired.split(" ");
  const port = (dir: "in" | "out", a: { name: string; label: string; tip: string; type: string }, i: number) => (
    <div key={`${dir} ${a.name}`} className={`port ${dir} ${a.type}${can?.includes(`${dir} ${a.name}`) ? " fits" : ""}`} data-dir={dir} data-name={a.name} data-type={a.type} style={{ top: portY(n, i) }}
      data-tip={`${MARK[a.type as PortType]} ${a.label}\n${a.tip}\n${dir === "in" && slots.includes(a.name) ? tr("引っぱると、線が外れる") : tr`ここから引っぱって、同じ形の口につなぐ\n何もない所で放すと、つながる箱が並ぶ`}`}>
      <i className={`shape ${a.type}${dir === "out" || slots.includes(a.name) ? " on" : ""}`} /><span>{a.label}</span>
    </div>
  );
  return (
    <div className={`node ${mainType(n)}${picked ? " picked" : ""}${held ? " held" : ""}${bad ? " bad" : ""}${can && !can[0] ? " nofit" : ""}`} data-id={n.id} style={{ left: n.x, top: n.y, height: heightOf(n) }}>
      <div className="head" data-tip={`${n.name}\n${box.about}`}>
        <b>{n.name}</b>
        {how && <span className="how">{how}</span>}
        {first && first.code !== n.code && <span className="badge">{tr("改造")}</span>}
        {n.kind !== "screen" && <button aria-label={tr`${n.name} を外す`} title={tr("外す")} onClick={onRemove}>×</button>}
      </div>
      <canvas ref={(c) => { if (c) faces.set(n.id, c); return () => { faces.delete(n.id); }; }} style={{ height: faceHeight(n) }} />
      {portsOf(n).map((a, i) => port("in", a, i))}
      {box.outputs.map((a, i) => port("out", a, i))}
    </div>
  );
}
