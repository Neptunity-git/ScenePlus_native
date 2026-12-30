// つながる箱の小窓（ADR 0026）：口から線を引いて、何もない所で放すと、その口につながる箱だけが並ぶ。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { boxOf, MARK, portsOf } from "../../engine/graph";
import type { Part } from "../../engine/parts";
import type { MyBox } from "../backend";
import { joinOf, type End } from "./edit";
import { CATS, groupsOf, named, partsIn, type Group } from "./kinds";
import { useView } from "../common/prefs";
import { inOrder, toPart } from "./shelf";
import { matches, Tile, usePictures } from "./Tile";
import { tr } from "../common/tr";

type Props = {
  end: End;
  /** 線の根もとの口の名前（「ゆらぎ．なめらか」） */
  from: string;
  /** 放した所（画面の上の px） */
  x: number;
  y: number;
  mine: MyBox[];
  onPick: (p: Part) => void;
  onKeep: (b: MyBox) => void;
  onClose: () => void;
};
export function Join({ end, from, x, y, mine, onPick, onKeep, onClose }: Props) {
  const root = useRef<HTMLDivElement>(null), [query, setQuery] = useState(""), [only, setOnly] = useState<Group | null>(null);
  const view = useView(), groups = groupsOf(view);
  const all = [...inOrder(mine).map((box) => ({ box, part: toPart(box), group: "mine" as Group })), 
    // 素材は、絵の入口から引いたときだけ並べる（値の口がどれにもあるので、いつも並べると、ほかの箱が見つけにくい）
    ...groups.filter((c) => c !== "stuff" || (end.dir === "in" && end.type === "image")).flatMap((group) => partsIn(group).map((part) => ({ box: null, part: named(part, view), group })))].filter((o) => joinOf(end, o.part));
  const kinds = groups.filter((c) => all.some((o) => o.group === c)), shown = all.filter((o) => matches(o.part, query) && (!only || o.group === only));
  usePictures(all.map((o) => o.part));
  const pick = ({ box, part }: (typeof all)[number]) => { onPick(part); if (box) onKeep({ ...box, used: Date.now() }); };
  /** 同じ形の口がいくつもある箱は、どこにつながるかを出す */
  const noteOf = (p: Part) => {
    const list = (end.dir === "out" ? portsOf(p) : boxOf(p).outputs).filter((a) => a.type === end.type);
    return list.length > 1 ? `${MARK[list[0]!.type]} ${list[0]!.label}` : undefined;
  };
  // 窓の外にはみ出さない所に置く
  useLayoutEffect(() => {
    const el = root.current!, fit = (at: number, size: number, whole: number) => `${Math.max(8, Math.min(at, whole - size - 8))}px`;
    el.style.left = fit(end.dir === "out" ? x + 10 : x - el.offsetWidth - 10, el.offsetWidth, innerWidth);
    el.style.top = fit(y - 40, el.offsetHeight, innerHeight);
  }, [end, x, y]);
  // 打つ欄がそのまま消えると、フォーカスが外れた知らせが出ず、打っている途中のままになる（キーが効かなくなる）。消える前に外す
  useLayoutEffect(() => {
    const el = root.current!;
    return () => { if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); };
  }, []);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Element)) close.current(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) close.current(); };
    addEventListener("pointerdown", onDown, true);
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("pointerdown", onDown, true);
      removeEventListener("keydown", onKey);
    };
  }, []);
  return createPortal(
    <div className="join" ref={root} role="dialog" aria-label={tr("つながる箱")}>
      <p className={end.type}>{tr`「${from}」に`}<b>{tr("つながる箱")}</b></p>
      <input type="text" autoFocus placeholder={tr("さがす（Enter で、先頭の箱を足す）")} aria-label={tr("つながる箱をさがす")} value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && shown[0]) pick(shown[0]); }} />
      {kinds.length > 1 && <div className="kinds" role="group" aria-label={tr("種類でしぼる")}>
        {[null, ...kinds].map((k) => <button key={k ?? "all"} className={`small ${k ? CATS[k][2] : ""}`} aria-pressed={k === only} onClick={() => setOnly(k)}>{k ? tr(CATS[k][1]) : tr("全部")}</button>)}
      </div>}
      <div className="parts">
        {kinds.filter((c) => shown.some((o) => o.group === c)).map((c) => (
          <div key={c}><h2>{tr(CATS[c][0])}</h2>
            <div className="tiles">{shown.filter((o) => o.group === c).map((o) => <Tile key={o.part.id} part={o.part} note={noteOf(o.part)} onAdd={() => pick(o)} />)}</div></div>
        ))}
        {!shown.length && <p className="none">{tr("見つかりませんでした")}</p>}
      </div>
    </div>,
    document.body,
  );
}
