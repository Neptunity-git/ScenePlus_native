// 上のキーボード。キーごとに、出るものの絵と名前を見せる。引っぱって割り当て・入れ替えができる。
import { useContext, useState, type DragEvent } from "react";
import type { Board } from "../backend";
import { layersOn } from "./board";
import { EffectOf } from "../common/effects";
import { MAIN, NUMPAD } from "./keys";
import { tr } from "../common/tr";

type Props = {
  board: Board;
  labels: ReadonlyMap<string, string>;
  thumbs: ReadonlyMap<string, string>;
  /** 押されているキー */
  lit: ReadonlySet<string>;
  chosen: string | null;
  stopped: boolean;
  onPick: (code: string) => void;
  /** 2回続けてクリックした */
  onOpen: (code: string) => void;
  /** 入っているものを、全部外す。無ければ、× を出さない（割り当てる相手を選んでいる間） */
  onClear?: (code: string) => void;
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

function Key({ code, board, labels, thumbs, lit, chosen, onPick, onOpen, onClear, onDropEffect, onDropKey }: Props & { code: string }) {
  const [over, setOver] = useState(false), effectOf = useContext(EffectOf);
  // 手前のものから順。小さな絵は背景が透明なので、同じ順に重ねると、本番と同じ重なりに見える
  const list = layersOn(board, code).flatMap((id) => effectOf(id) ?? []), [first, second] = list;
  const pics = list.flatMap((e) => (thumbs.has(e.id) ? `url(${thumbs.get(e.id)})` : []));
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const id = e.dataTransfer.getData("text/x-effect"), from = e.dataTransfer.getData("text/x-key");
    if (id) onDropEffect(code, id);
    else if (from && from !== code) onDropKey(from, code);
  };
  const look = ["k", code, !first && "empty", code === chosen && "chosen", lit.has(code) && "hit", over && "over"].filter(Boolean).join(" ");
  return (
    <button className={look} data-key={code} title={list.map((e) => e.name).join(" ＋ ")} style={{ backgroundImage: pics.length ? ["linear-gradient(#0006, #0006)", ...pics].join() : undefined }}
      draggable={!!first} onClick={() => onPick(code)} onDoubleClick={() => onOpen(code)} onDragStart={(e) => e.dataTransfer.setData("text/x-key", code)}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <b>{labels.get(code)}</b>
      {list.length > 1 && <i className="count">{list.length}</i>}
      {/* ボタンの中にボタンは置けないので、span にする。キーボードからは、選んで Delete で外せる */}
      {first && onClear && <span className="off" aria-hidden title={tr("このキーから外す（キーを選んで Delete でも外せます）")} onClick={(e) => { e.stopPropagation(); onClear(code); }} onDoubleClick={(e) => e.stopPropagation()} />}
      <span className="names">
        <span>{first?.name}</span>
        {second && <span>＋{list.length > 2 ? tr`ほか${list.length - 1}つ` : second.name}</span>}
      </span>
    </button>
  );
}
