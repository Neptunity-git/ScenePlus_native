// 上のキーボード。キーごとに、出るものの絵と名前を見せる。引っぱって割り当て・入れ替えができる。
import { useState, type DragEvent } from "react";
import { effectOf } from "./App";
import type { Board } from "./backend";
import { effectsOn } from "./board";
import { MAIN, NUMPAD } from "./keys";

type Props = {
  board: Board;
  labels: ReadonlyMap<string, string>;
  thumbs: ReadonlyMap<string, string>;
  /** 押されているキー */
  lit: ReadonlySet<string>;
  chosen: string | null;
  stopped: boolean;
  onPick: (code: string) => void;
  onDropEffect: (code: string, id: string) => void;
  onDropKey: (from: string, to: string) => void;
};
export function Keyboard(p: Props) {
  const rows = (list: string[][]) => list.map((row) => (
    <div key={row[0]} className="keyrow">{row.filter((c) => p.labels.has(c)).map((c) => <Key key={c} code={c} {...p} />)}</div>
  ));
  return (
    <div className={p.stopped ? "keyboard stopped" : "keyboard"}>
      <div className="main">{rows(MAIN)}</div>
      <div className="numpad">{rows(NUMPAD)}</div>
    </div>
  );
}

function Key({ code, board, labels, thumbs, lit, chosen, onPick, onDropEffect, onDropKey }: Props & { code: string }) {
  const [over, setOver] = useState(false);
  const list = effectsOn(board, code).flatMap((id) => effectOf(id) ?? []), first = list[0];
  const thumb = first && thumbs.get(first.id);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const id = e.dataTransfer.getData("text/x-effect"), from = e.dataTransfer.getData("text/x-key");
    if (id) onDropEffect(code, id);
    else if (from && from !== code) onDropKey(from, code);
  };
  const look = ["k", code, !first && "empty", code === chosen && "chosen", lit.has(code) && "hit", over && "over"].filter(Boolean).join(" ");
  return (
    <button className={look} data-key={code} title={list.map((e) => e.name).join(" ＋ ")} style={{ backgroundImage: thumb ? `linear-gradient(#0006, #0006), url(${thumb})` : undefined }}
      draggable={!!first} onClick={() => onPick(code)} onDragStart={(e) => e.dataTransfer.setData("text/x-key", code)}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <b>{labels.get(code)}</b>
      {list.length > 1 && <i className="count">{list.length}</i>}
      <span>{first?.name}</span>
    </button>
  );
}
