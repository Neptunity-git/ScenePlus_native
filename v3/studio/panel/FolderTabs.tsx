// フォルダの名前の並び（ADR 0027）。「全部」と「＋ フォルダ」はいつも見え、あいだのフォルダだけが横に動く。
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import type { Folders, Mine } from "../backend";
import { NameInput } from "../common/Name";
import { tr } from "../common/tr";

/** 自分のエフェクトを引っぱっている印。見本は、フォルダに入れられない */
export const MINE_DATA = "text/x-mine";
/** フォルダを引っぱっている印 */
const FOLDER_DATA = "text/x-folder";
/** 端の ‹ › に隠れる幅。style.css の .folders .arrow と合わせる */
const ARROW = 28;

type Props = {
  own: Mine[];
  folders: Folders;
  /** 開いているフォルダ。null なら全部、undefined なら（さがしている間）どれでもない */
  open: string | null | undefined;
  naming: string | null;
  onNaming: (id: string | null) => void;
  onGo: (id: string | null) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onMove: (effect: string, to: string | null) => void;
  /** 並べ替える。at：動かしたあと、左から何番目か */
  onPlace: (id: string, at: number) => void;
};
export function FolderTabs({ own, folders, open, naming, onNaming, onGo, onAdd, onRename, onMove, onPlace }: Props) {
  const strip = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  /** まだ続きがある側 */
  const [more, setMore] = useState({ left: false, right: false });
  /** 引っぱっているフォルダが入る、すき間の番号 */
  const [slot, setSlot] = useState<number | null>(null);

  useEffect(() => {
    const s = strip.current!;
    const look = () => {
      const left = s.scrollLeft > 1, right = s.scrollLeft + s.clientWidth < s.scrollWidth - 1;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    // ホイールで横に動かす。React の onWheel では、一覧が縦に動くのを止められない
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || s.scrollWidth <= s.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      s.scrollLeft += e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : 1);
    };
    const size = new ResizeObserver(look), box = s.parentElement!;
    size.observe(s);
    size.observe(inner.current!);
    s.addEventListener("scroll", look);
    box.addEventListener("wheel", wheel, { passive: false });
    return () => { size.disconnect(); s.removeEventListener("scroll", look); box.removeEventListener("wheel", wheel); };
  }, []);
  // 開いたフォルダと、名前を打つ欄が、見切れない所まで動かす
  useLayoutEffect(() => {
    const s = strip.current!, at = (s.querySelector("input") ?? s.querySelector("[aria-pressed=true]"))?.getBoundingClientRect(), r = s.getBoundingClientRect();
    if (!at) return;
    if (at.left < r.left + ARROW) s.scrollLeft += at.left - r.left - ARROW;
    else if (at.right > r.right - ARROW) s.scrollLeft += at.right - r.right + ARROW;
  }, [open, naming, folders.list.length]);

  const isFolder = (e: DragEvent) => e.dataTransfer.types.includes(FOLDER_DATA);
  const place = (e: DragEvent) => {
    const id = e.dataTransfer.getData(FOLDER_DATA), from = folders.list.findIndex((f) => f.id === id);
    setSlot(null);
    if (from < 0 || slot === null) return;
    e.preventDefault();
    onPlace(id, slot > from ? slot - 1 : slot);
  };
  const arrow = (to: -1 | 1, text: string, label: string) => (
    <button className={to < 0 ? "arrow left" : "arrow right"} aria-label={label} title={label}
      onClick={() => strip.current!.scrollBy({ left: to * strip.current!.clientWidth * 0.7, behavior: "smooth" })}
      // 引っぱったまま重ねている間、動き続ける
      onDragOver={(e) => { if (!isFolder(e) && !e.dataTransfer.types.includes(MINE_DATA)) return; e.preventDefault(); strip.current!.scrollLeft += to * 14; }}>{text}</button>
  );
  return (
    <div className="foldertabs">
      <Tab name={tr("全部")} count={own.length} on={open === null} onGo={() => onGo(null)} onPut={(id) => onMove(id, null)} />
      <div className="folderbox">
        <div className="folderstrip" ref={strip} onDrop={place}
          onDragOver={(e) => {
            if (!isFolder(e)) return;
            e.preventDefault();
            setSlot([...inner.current!.children].filter((c) => { const r = c.getBoundingClientRect(); return r.left + r.width / 2 < e.clientX; }).length);
          }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setSlot(null); }}>
          <div className="folderrow" ref={inner}>
            {folders.list.map((f, i) => (naming === f.id
              ? <NameInput key={f.id} label={tr("フォルダの名前")} name={f.name} onName={(n) => onRename(f.id, n)} onDone={() => onNaming(null)} />
              : <Tab key={f.id} id={f.id} name={f.name} count={own.filter((e) => f.effects.includes(e.id)).length} on={open === f.id}
                  mark={slot === i ? "before" : slot === i + 1 && i === folders.list.length - 1 ? "after" : ""}
                  onGo={() => onGo(f.id)} onPut={(e) => onMove(e, f.id)} onName={() => onNaming(f.id)} onEnd={() => setSlot(null)} />))}
          </div>
        </div>
        {more.left && arrow(-1, "‹", tr("左のフォルダを見る"))}
        {more.right && arrow(1, "›", tr("右のフォルダを見る"))}
      </div>
      <button className="small quiet" onClick={onAdd}>{tr("＋ フォルダ")}</button>
    </div>
  );
}

type TabProps = { id?: string; name: string; count: number; on: boolean; mark?: string; onGo: () => void; onPut: (effect: string) => void; onName?: () => void; onEnd?: () => void };
function Tab({ id, name, count, on, mark = "", onGo, onPut, onName, onEnd }: TabProps) {
  const [over, setOver] = useState(false);
  return (
    <button className={`small tab ${over ? "over" : ""} ${mark}`} aria-pressed={on} title={id ? tr`${name}（つかんで横に動かすと、並べ替えられます）` : name} onClick={onGo} onDoubleClick={onName}
      draggable={!!id} onDragStart={(e) => { if (id) { e.dataTransfer.setData(FOLDER_DATA, id); e.dataTransfer.effectAllowed = "move"; } }} onDragEnd={onEnd}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(MINE_DATA)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const effect = e.dataTransfer.getData(MINE_DATA); if (effect) { e.preventDefault(); onPut(effect); } }}>
      <span>{name}</span><i>{count}</i>
    </button>
  );
}
