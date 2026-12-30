// 名前の欄。打ち終わってから（Enter か、ほかの所を押したとき）決まる。Esc でやめる。
import { useEffect, useRef, useState } from "react";
import { tr } from "./tr";

type InputProps = { label: string; name: string; onName: (name: string) => void; /** 付けると、出たときに全部選び、打ち終わったら呼ぶ */ onDone?: () => void };
export function NameInput({ label, name, onName, onDone }: InputProps) {
  const [text, setText] = useState(name), stop = useRef(false);
  useEffect(() => setText(name), [name]);
  const done = () => {
    const next = text.trim();
    if (!stop.current && next && next !== name) onName(next);
    else setText(name);
    stop.current = false;
    onDone?.();
  };
  return <input type="text" aria-label={label} maxLength={40} value={text} autoFocus={!!onDone} onFocus={(e) => onDone && e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={done}
    onKeyDown={(e) => {
      if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
      stop.current = e.key === "Escape";
      e.currentTarget.blur();
    }} />;
}

/** その場で変えられる名前。✎ か、名前を2回続けてクリックすると、欄になる。onName が無ければ（見本なら）、変えられない */
export function Name({ name, onName }: { name: string; onName?: (name: string) => void }) {
  const [on, setOn] = useState(false);
  if (!onName) return <span className="name">{name}</span>;
  return (
    <span className="rename" onClick={(e) => on && e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); setOn(true); }}>
      {on ? <NameInput label={tr("エフェクトの名前")} name={name} onName={onName} onDone={() => setOn(false)} /> : <>
        <span className="name" title={tr("2回続けてクリックすると、名前を変えられます")}>{name}</span>
        <button className="pen" title={tr("名前を変える")} aria-label={tr`「${name}」の名前を変える`} onClick={(e) => { e.stopPropagation(); setOn(true); }}>✎</button>
      </>}
    </span>
  );
}
