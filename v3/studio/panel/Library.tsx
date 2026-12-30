// エフェクトの一覧：自分のもの（フォルダに分けられる。ADR 0027）と、初めから入っている素材（ADR 0034）。
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Effect } from "../../engine/effect";
import { CLEARS, COVERS, PILES, SCREENS, TOUCHES } from "../../engine/samples";
import type { Folders, Mine } from "../backend";
import { folderOf, found } from "./folders";
import { OpenFile } from "../export/Files";
import { FolderTabs } from "./FolderTabs";
import { tr } from "../common/tr";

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
  /** もらったファイルを入れる */
  onFile: (f: File) => void;
  /** フォルダを足す。戻り値は、その番号 */
  onAdd: () => string;
  onRename: (id: string, name: string) => void;
  onDrop: (id: string) => void;
  onMove: (effect: string, to: string | null) => void;
  onPlace: (id: string, at: number) => void;
};
export function Library({ own, folders, view, onView, card, onNew, onAskAi, onFile, onAdd, onRename, onDrop, onMove, onPlace }: Props) {
  /** 名前を変えているフォルダ */
  const [naming, setNaming] = useState<string | null>(null);
  // 上に貼り付けた帯の高さは、窓の幅やフォルダの有無で変わる。選んだエフェクトまで動かすとき、帯の下に隠れないようにする
  const top = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = top.current!, list = bar.parentElement!;
    const size = new ResizeObserver(() => { list.style.scrollPaddingTop = `${bar.offsetHeight}px`; });
    size.observe(bar);
    return () => size.disconnect();
  }, []);
  const q = view.query.trim(), now = folders.list.find((f) => f.id === view.folder);
  const go = (folder: string | null) => onView({ folder, query: "" });
  // さがしている間は、フォルダをまたいで、素材からも、見つかったものを全部並べる
  const hit = (e: Effect) => {
    const where = folderOf(folders, e.id)?.name, box = q ? found(e, q, where) : "";
    return box === null ? [] : [card(e, q || !now ? where : undefined, box && tr`箱：${box}`)];
  };
  const mine = (q || !now ? own : own.filter((e) => now.effects.includes(e.id))).flatMap(hit), covers = COVERS.flatMap(hit), clears = CLEARS.flatMap(hit), touches = TOUCHES.flatMap(hit), piles = PILES.flatMap(hit), screens = SCREENS.flatMap(hit);
  return <>
    <div className="listtop" ref={top}>
      <div className="listhead"><button className="small yellow" onClick={onNew}>{tr("＋ 箱をつないで、新しく作る")}</button><button className="small yellow" onClick={onAskAi}>{tr("AI に作ってもらう")}</button><OpenFile onFile={onFile} /></div>
      {(own.length > 0 || folders.list.length > 0) && <div className="folders">
        <input type="text" placeholder={tr("エフェクトをさがす")} aria-label={tr("エフェクトをさがす")} value={view.query} onChange={(e) => onView({ ...view, query: e.target.value })} />
        <FolderTabs own={own} folders={folders} open={q ? undefined : now?.id ?? null} naming={naming} onNaming={setNaming} onGo={go}
          onAdd={() => setNaming(onAdd())} onRename={onRename} onMove={onMove} onPlace={onPlace} />
        {now && !q && <span className="tools">
          <button className="small" onClick={() => setNaming(now.id)}>{tr("フォルダ名を変える")}</button>
          <button className="small magenta" title={tr("中のエフェクトは消えません")} onClick={() => onDrop(now.id)}>{tr("フォルダを消す")}</button>
        </span>}
      </div>}
    </div>
    {(own.length > 0 || folders.list.length > 0) && (!q || mine.length > 0) && <h2>{tr("わたしの素材と作品")}</h2>}
    {mine.length > 0 && <div className="cards mine">{mine}</div>}
    {now && !q && !mine.length && <p className="none">{tr`まだ空です。「全部」にあるエフェクトをつかんで、「${now.name}」の上に置くと入ります。このフォルダを開いたまま新しく作ったものも、ここに入ります。`}</p>}
    {covers.length > 0 && <><h2>{tr("素材：画面をおおう")}</h2><div className="cards samples">{covers}</div></>}
    {clears.length > 0 && <><h2>{tr("素材：うしろが透ける")}</h2><div className="cards samples">{clears}</div></>}
    {touches.length > 0 && <><h2>{tr("素材：マウスでなぞって遊ぶ")}</h2><div className="cards samples">{touches}</div></>}
    {piles.length > 0 && <><h2>{tr("素材：開いているウィンドウに積もる")}</h2><div className="cards samples">{piles}</div></>}
    {screens.length > 0 && <><h2>{tr("素材：デスクトップそのものが変わる")}</h2><div className="cards samples">{screens}</div></>}
    {q && !mine.length && !covers.length && !clears.length && !touches.length && !piles.length && !screens.length && <p className="none">{tr("見つかりませんでした")}</p>}
  </>;
}
