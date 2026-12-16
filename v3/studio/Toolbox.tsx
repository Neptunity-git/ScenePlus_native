// 道具箱：箱の一覧。箱ごとに、何が起きるかが分かる小さな絵を付ける。
import { memo, useContext, useEffect, useRef, useState } from "react";
import { boxOf, mainType, MARK, TYPE_NAME } from "../engine/graph";
import { demoOf, PARTS, type Cat, type Part } from "../engine/parts";
import { Lab } from "./lab";

const CATS: Record<Cat, [name: string, short: string, color: string]> = {
  make: ["絵を出す", "出す", "image"], change: ["絵を変える", "変える", "image"], mix: ["絵をまぜる", "まぜる", "image"],
  number: ["数を出す・変える", "数", "number"], color: ["色を作る", "色", "color"], own: ["自分で書く", "自作", "own"],
};
/** 引っぱっている箱の番号を入れる名前 */
export const BOX_DATA = "text/x-box";
const TILE = [208, 117] as const;
/** 1度作った絵は、作る画面を閉じても覚えておく */
const pictures = new Map<string, ImageBitmap>();

/** さがす言葉。名前・説明・口の名前・思いつきそうな言葉 */
const words = (p: Part) => { const b = boxOf(p); return [p.name, b.about, p.also, ...[...b.inputs, ...b.outputs].map((a) => a.label + a.tip)].join(" ").toLowerCase(); };
export function tipOf(p: Part): string {
  const b = boxOf(p);
  return [p.name, b.about, ...(b.outputs.length > 1 ? b.outputs.map((o) => `${MARK[o.type]} ${o.label}：${o.tip || TYPE_NAME[o.type]}`) : [])].join("\n");
}

export const Toolbox = memo(function Toolbox({ onAdd }: { onAdd: (p: Part) => void }) {
  const [query, setQuery] = useState(""), [now, setNow] = useState<Cat>("make"), list = useRef<HTMLDivElement>(null), lab = useContext(Lab);
  const q = query.trim().toLowerCase(), found = PARTS.filter((p) => !q || words(p).includes(q)), cats = (Object.keys(CATS) as Cat[]).filter((c) => found.some((p) => p.cat === c));
  useEffect(() => {
    const missing = PARTS.filter((p) => !pictures.has(p.id));
    if (missing.length) lab.send({ t: "tiles", list: missing.map((p) => ({ key: p.id, graph: demoOf(p), node: 1 })) });
  }, [lab]);
  /** 今見えている見出しに合わせて、左の目印を光らせる */
  const mark = () => {
    const l = list.current!, atEnd = l.scrollTop > 0 && l.scrollTop + l.clientHeight >= l.scrollHeight - 4;
    const heads = [...l.querySelectorAll<HTMLElement>("h2")], seen = atEnd ? heads.at(-1) : heads.filter((h) => h.offsetTop <= l.scrollTop + 40).at(-1);
    if (seen) setNow(seen.dataset.cat as Cat);
  };
  return (
    <section className="toolbox" aria-label="道具箱">
      <input type="text" placeholder="箱をさがす" aria-label="箱をさがす" value={query} onChange={(e) => setQuery(e.target.value)} />
      <nav>
        {cats.map((c) => (
          <button key={c} className={`${CATS[c][2]}${c === now ? " now" : ""}`} aria-label={CATS[c][0]}
            onClick={() => { const l = list.current!; l.scrollTo({ top: l.querySelector<HTMLElement>(`[data-cat=${c}]`)!.offsetTop, behavior: "smooth" }); }}>
            <i className={`shape ${CATS[c][2]} on`} />{CATS[c][1]}
          </button>
        ))}
      </nav>
      <div className="parts" ref={list} onScroll={mark}>
        {cats.map((c) => (
          <div key={c}>
            <h2 data-cat={c}>{CATS[c][0]}</h2>
            <div className="tiles">{found.filter((p) => p.cat === c).map((p) => <Tile key={p.id} part={p} onAdd={onAdd} />)}</div>
          </div>
        ))}
        {!cats.length && <p className="none">見つかりませんでした</p>}
      </div>
    </section>
  );
});

function Tile({ part: p, onAdd }: { part: Part; onAdd: (p: Part) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), lab = useContext(Lab);
  useEffect(() => {
    const draw = () => {
      const c = canvas.current?.getContext("2d"), face = pictures.get(p.id);
      if (!c || !face) return;
      c.clearRect(0, 0, ...TILE);
      c.drawImage(face, 0, 0, ...TILE);
    };
    draw();
    return lab.hear((m) => {
      if (m.t !== "tile" || m.key !== p.id) return;
      pictures.get(p.id)?.close();
      pictures.set(p.id, m.face);
      draw();
    });
  }, [lab, p.id]);
  return (
    <button className={`tile ${mainType(p)}`} data-tip={tipOf(p)} draggable onClick={() => onAdd(p)}
      onPointerEnter={() => lab.send({ t: "hover", key: p.id })} onPointerLeave={() => lab.send({ t: "hover", key: null })}
      onDragStart={(e) => { e.dataTransfer.setData(BOX_DATA, p.id); e.dataTransfer.effectAllowed = "copy"; dragging.part = p; }} onDragEnd={() => { dragging.part = null; }}>
      <canvas ref={canvas} width={TILE[0]} height={TILE[1]} />
      <span className="marks">{boxOf(p).outputs.map((o) => <i key={o.name} className={`shape ${o.type} on`} />)}</span>
      <b>{p.name}</b>
    </button>
  );
}
/** いま引っぱっている箱。引っぱっている途中は、ブラウザが中身を見せてくれないので、ここに置く */
export const dragging: { part: Part | null } = { part: null };
