// 下に少しの間だけ出る、お知らせ。元に戻すボタンが付くことがある。
import { useEffect } from "react";
import { tr } from "./tr";

export type Note = { text: string; undo?: () => void; /** 同じ文が続いても、出し直すための番号 */ n: number };
export function Toast({ note, onClose }: { note: Note | null; onClose: () => void }) {
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(onClose, note.undo ? 8000 : 5000);
    return () => clearTimeout(t);
  }, [note, onClose]);
  return (
    <div className={note ? "toast on" : "toast"} role="status">
      {note && <><span>{note.text}</span>{note.undo && <button className="small yellow" onClick={() => { note.undo!(); onClose(); }}>{tr("元に戻す")}</button>}</>}
    </div>
  );
}
