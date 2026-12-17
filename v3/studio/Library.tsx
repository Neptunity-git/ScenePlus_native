// エフェクトの一覧：自分のもの（フォルダに分けられる。ADR 0027）と、見本。
import { useState, type DragEvent, type ReactNode } from "react";
import type { Effect } from "../engine/effect";
import { SAMPLES } from "../engine/samples";
import type { Folders, Mine } from "./backend";
import { folderOf, found } from "./folders";
import { NameInput } from "./Name";

/** 自分のエフェクトを引っぱっている印。見本は、フォルダに入れられない */
export const MINE_DATA = "text/x-mine";
/** 見ている所。folder が null なら全部 */
export type View = { folder: string | null; query: string };

type Props = {
  own: Mine[];
  folders: Folders;
  view: View;
  onView: (v: View) => void;
  /** where：入っているフォルダ / note：名前の下に小さく出す */
  card: (e: Effect, where?: string, note?: string) => ReactNode;
  onNew: () => void;
  onAskAi: () => void;
  /** フォルダを足す。戻り値は、その番号 */
  onAdd: () => string;
  onRename: (id: string, name: string) => void;
  onDrop: (id: string) => void;
  onMove: (effect: string, to: string | null) => void;
};
export function Library({ own, folders, view, onView, card, onNew, onAskAi, onAdd, onRename, onDrop, onMove }: Props) {
  /** 名前を変えているフォルダ */
  const [naming, setNaming] = useState<string | null>(null);
  const q = view.query.trim(), now = folders.list.find((f) => f.id === view.folder);
  const go = (folder: string | null) => onView({ folder, query: "" });
  // さがしている間は、フォルダをまたいで、見本からも、見つかったものを全部並べる
  const hit = (e: Effect) => {
    const where = folderOf(folders, e.id)?.name, box = q ? found(e, q, where) : "";
    return box === null ? [] : [card(e, q || !now ? where : undefined, box && `箱：${box}`)];
  };
  const mine = (q || !now ? own : own.filter((e) => now.effects.includes(e.id))).flatMap(hit), samples = SAMPLES.flatMap(hit);
  return <>
    <section className="own-effects">
      <div className="listhead"><h2>わたしのエフェクト</h2><button className="small yellow" onClick={onNew}>＋ 箱をつないで、新しく作る</button><button className="small yellow" onClick={onAskAi}>AI に下書きを作ってもらう</button></div>
      {(own.length > 0 || folders.list.length > 0) && <div className="folders">
        <input type="text" placeholder="エフェクトをさがす" aria-label="エフェクトをさがす" value={view.query} onChange={(e) => onView({ ...view, query: e.target.value })} />
        <Tab name="全部" count={own.length} on={!q && !now} onGo={() => go(null)} onPut={(id) => onMove(id, null)} />
        {folders.list.map((f) => (naming === f.id
          ? <NameInput key={f.id} label="フォルダの名前" name={f.name} onName={(n) => onRename(f.id, n)} onDone={() => setNaming(null)} />
          : <Tab key={f.id} name={f.name} count={own.filter((e) => f.effects.includes(e.id)).length} on={!q && f === now} onGo={() => go(f.id)} onPut={(id) => onMove(id, f.id)} onName={() => setNaming(f.id)} />))}
        <button className="small quiet" onClick={() => setNaming(onAdd())}>＋ フォルダ</button>
        {now && !q && <span className="tools">
          <button className="small" onClick={() => setNaming(now.id)}>フォルダ名を変える</button>
          <button className="small magenta" title="中のエフェクトは消えません" onClick={() => onDrop(now.id)}>フォルダを消す</button>
        </span>}
      </div>}
      {mine.length > 0 && <div className="cards mine">{mine}</div>}
      {now && !q && !mine.length && <p className="none">まだ空です。「全部」にあるエフェクトをつかんで、「{now.name}」の上に置くと入ります。このフォルダを開いたまま新しく作ったものも、ここに入ります。</p>}
    </section>
    {samples.length > 0 && <><h2>見本</h2><div className="cards samples">{samples}</div></>}
    {q && !mine.length && !samples.length && <p className="none">見つかりませんでした</p>}
  </>;
}

function Tab({ name, count, on, onGo, onPut, onName }: { name: string; count: number; on: boolean; onGo: () => void; onPut: (effect: string) => void; onName?: () => void }) {
  const [over, setOver] = useState(false);
  const drag = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(MINE_DATA)) return;
    e.preventDefault();
    setOver(true);
  };
  return (
    <button className={over ? "small over" : "small"} aria-pressed={on} title={name} onClick={onGo} onDoubleClick={onName}
      onDragOver={drag} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData(MINE_DATA); if (id) onPut(id); }}>
      <span>{name}</span><i>{count}</i>
    </button>
  );
}
