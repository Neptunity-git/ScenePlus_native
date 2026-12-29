// 割り当てのセット（v2 の PRESET）。いくつでも足せて、入りきらない札は横に動かす。
import { useEffect, useRef, useState } from "react";
import type { Board } from "../backend";
import { setNow } from "./board";
import { tr } from "../common/tr";

type Props = { board: Board; onGo: (i: number) => void; onAdd: () => void; onRename: (name: string) => void; onClear: () => void; onDrop: () => void };
export function SetBar({ board, onGo, onAdd, onRename, onClear, onDrop }: Props) {
  const [name, setName] = useState<string | null>(null); // 名前を変えている間だけ、文字が入る
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void tabs.current?.children[board.now]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [board.now, board.sets.length]);
  // 縦のホイールでも、横に動く
  useEffect(() => {
    const t = tabs.current!;
    const wheel = (e: WheelEvent) => {
      if (t.scrollWidth <= t.clientWidth || e.deltaX) return;
      e.preventDefault();
      t.scrollLeft += e.deltaY;
    };
    t.addEventListener("wheel", wheel, { passive: false });
    return () => t.removeEventListener("wheel", wheel);
  }, []);
  const done = () => {
    if (name !== null) onRename(name);
    setName(null);
  };
  return (
    <div className="sets">
      <div className="tabs" ref={tabs}>
        {board.sets.map((s, i) => (i === board.now && name !== null
          ? <input key={i} type="text" aria-label={tr("セットの名前")} maxLength={40} value={name} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onBlur={done}
              onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "Enter") done(); if (e.key === "Escape") setName(null); }} />
          : <button key={i} aria-pressed={i === board.now} title={s.name} onClick={() => onGo(i)} onDoubleClick={() => setName(s.name)}>{s.name}</button>))}
      </div>
      <button title={tr("セットを足す")} aria-label={tr("セットを足す")} onClick={onAdd}>＋</button>
      <span className="space" />
      <button className="small" onClick={() => setName(setNow(board).name)}>{tr("セット名を変える")}</button>
      <button className="small magenta" onClick={onClear} disabled={!Object.keys(setNow(board).keys).length}>{tr("キーを全部外す")}</button>
      <button className="small magenta" onClick={onDrop} disabled={board.sets.length < 2}>{tr("セットを消す")}</button>
    </div>
  );
}
