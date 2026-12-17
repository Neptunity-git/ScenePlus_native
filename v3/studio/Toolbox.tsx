// 道具箱：箱の一覧。左で選んだ種類だけを並べる（ADR 0025）。箱ごとに、何が起きるかが分かる小さな絵を付ける。
import { memo, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { boxOf, mainType, MARK, TYPE_NAME } from "../engine/graph";
import type { Tile as Demo } from "../engine/messages";
import { demoOf, PARTS, type Cat, type Part } from "../engine/parts";
import type { MyBox } from "./backend";
import { Lab } from "./lab";
import { NameInput } from "./Name";
import { inOrder, toPart } from "./shelf";

type Group = Cat | "mine";
const CATS: Record<Group, [name: string, short: string, color: string]> = {
  mine: ["わたしの箱", "わたし", "own"],
  make: ["絵を出す", "出す", "image"], change: ["絵を変える", "変える", "image"], mix: ["絵をまぜる", "まぜる", "image"],
  number: ["数を出す・変える", "数", "number"], color: ["色を作る", "色", "color"], own: ["自分で書く", "自作", "own"],
};
/** 最後に見ていた種類。道具箱が隠れたり、作る画面を閉じたりしても覚えておく */
let last: Group = "make";
/** 「わたしの箱」を、しぼらずに並べる数。これより多いものは「全部見る」で出す */
const FEW = 6;
/** 引っぱっている箱の番号を入れる名前 */
export const BOX_DATA = "text/x-box";
const TILE = [208, 117] as const;
/** 1度作った絵は、作る画面を閉じても覚えておく */
const pictures = new Map<string, ImageBitmap>();
/** 絵を覚えておく名前。自分の箱は中身が替わることがあるので、中身も入れる */
const faceKey = (p: Part) => (p.base === undefined ? p.id : JSON.stringify([p.id, p.code, p.values]));
const demo = (p: Part): Demo => ({ key: faceKey(p), graph: demoOf(p), node: 1 });

/** さがす言葉。名前・説明・口の名前・思いつきそうな言葉 */
const words = (p: Part) => { const b = boxOf(p); return [p.name, b.about, p.also, ...[...b.inputs, ...b.outputs].map((a) => a.label + a.tip)].join(" ").toLowerCase(); };
export function tipOf(p: Part): string {
  const b = boxOf(p);
  return [p.name, b.about, ...(b.outputs.length > 1 ? b.outputs.map((o) => `${MARK[o.type]} ${o.label}：${o.tip || TYPE_NAME[o.type]}`) : [])].join("\n");
}

type Props = {
  /** 道具箱に入れた、自分の箱 */
  mine: MyBox[];
  onAdd: (p: Part) => void;
  onKeep: (b: MyBox) => void;
  onRemove: (b: MyBox) => void;
};
export const Toolbox = memo(function Toolbox({ mine, onAdd, onKeep, onRemove }: Props) {
  const [query, setQuery] = useState(""), [now, setNow] = useState(last), lab = useContext(Lab);
  /** 自分の箱を、全部見ている。cat：種類でしぼっている */
  const [all, setAll] = useState(false), [cat, setCat] = useState<Cat | null>(null);
  // 使うたびに並びが動くと押しまちがえるので、使った時刻は、道具箱を開いたときのものを使う
  const usedAt = useRef(new Map<string, number>());
  for (const b of mine) if (!usedAt.current.has(b.id)) usedAt.current.set(b.id, b.used);
  const own = inOrder(mine, (b) => usedAt.current.get(b.id)!).map((box) => ({ box, part: toPart(box) }));

  const q = query.trim().toLowerCase(), hit = (p: Part) => !q || words(p).includes(q), found = PARTS.filter(hit), ownFound = own.filter((o) => hit(o.part));
  const short = !q && !all, kinds = (Object.keys(CATS) as Group[]).filter((c): c is Cat => own.some((o) => o.part.cat === c)), only = !q && all && cat && kinds.includes(cat) ? cat : null;
  // ★ を付けたものは、数が多くても、いつも出す
  const ownShown = short ? ownFound.filter((o, i) => i < FEW || o.box.star) : ownFound.filter((o) => !only || o.part.cat === only);
  const groups = (Object.keys(CATS) as Group[]).filter((c) => c !== "mine" || own.length > 0), at = groups.includes(now) ? now : "make";
  // さがしている間は、種類をまたいで、見つかったものを全部並べる
  const shown = q ? groups.filter((c) => (c === "mine" ? ownFound.length > 0 : found.some((p) => p.cat === c))) : [at];
  const go = (c: Group) => { last = c; setNow(c); setQuery(""); };
  // 箱を入れたら、入った所を見せる
  const had = useRef(mine.length);
  useLayoutEffect(() => {
    if (mine.length > had.current) go("mine");
    had.current = mine.length;
  }, [mine.length]);

  // 絵は、いま並んでいない種類の分も届くので、ここでまとめて受け取る
  useEffect(() => lab.hear((m) => {
    if (m.t !== "tile") return;
    pictures.get(m.key)?.close();
    pictures.set(m.key, m.face);
  }), [lab]);
  /** この道具箱で、もう絵を頼んだもの */
  const asked = useRef(new Set<string>()), wanted = [...PARTS, ...ownShown.map((o) => o.part)].filter((p) => !pictures.has(faceKey(p)) && !asked.current.has(faceKey(p)));
  useEffect(() => {
    for (const p of wanted) asked.current.add(faceKey(p));
    if (wanted.length) lab.send({ t: "tiles", list: wanted.map(demo) });
  });
  return (
    <section className="toolbox" aria-label="道具箱">
      <input type="text" placeholder="箱をさがす" aria-label="箱をさがす" value={query} onChange={(e) => setQuery(e.target.value)} />
      <nav>
        {groups.map((c) => (
          <button key={c} className={`${CATS[c][2]}${!q && c === at ? " now" : ""}`} aria-label={CATS[c][0]} aria-pressed={!q && c === at} onClick={() => go(c)}>
            <i className={`shape ${CATS[c][2]} on`} />{CATS[c][1]}
          </button>
        ))}
      </nav>
      <div className="parts" key={q ? "found" : at}>
        {shown.map((c) => (
          <div key={c}>
            <h2>{CATS[c][0]}</h2>
            {c === "mine" && !q && all && kinds.length > 1 && <div className="kinds" role="group" aria-label="種類でしぼる">
              {[null, ...kinds].map((k) => <button key={k ?? "all"} className={`small ${k ? CATS[k][2] : ""}`} aria-pressed={k === only} onClick={() => setCat(k)}>{k ? CATS[k][1] : "全部"}</button>)}
            </div>}
            <div className="tiles">{c !== "mine" ? found.filter((p) => p.cat === c).map((p) => <Tile key={p.id} part={p} onAdd={onAdd} />)
              : ownShown.map(({ box, part }) => <OwnTile key={box.id} box={box} part={part} onAdd={onAdd} onKeep={onKeep} onRemove={onRemove} />)}</div>
            {c === "mine" && !q && (all || ownFound.length > ownShown.length) && <button className="small more" onClick={() => setAll(!all)}>{all ? "少しだけ見る" : `全部見る（${ownFound.length}）`}</button>}
          </div>
        ))}
        {!shown.length && <p className="none">見つかりませんでした</p>}
      </div>
    </section>
  );
});

/** 自分の箱。★・名前・消すボタンが付く */
function OwnTile({ box, part, onAdd, onKeep, onRemove }: { box: MyBox; part: Part; onAdd: (p: Part) => void; onKeep: (b: MyBox) => void; onRemove: (b: MyBox) => void }) {
  const [naming, setNaming] = useState(false);
  return (
    <div className={box.star ? "owntile star" : "owntile"}>
      <Tile part={part} onAdd={onAdd} onUsed={() => onKeep({ ...box, used: Date.now() })} />
      <span className="tools">
        <button aria-pressed={box.star} aria-label={`「${box.name}」に ★ を付ける`} data-tip={"★ を付ける\n道具箱の先頭に並び、生成AI にも教えます"} onClick={() => onKeep({ ...box, star: !box.star })}>{box.star ? "★" : "☆"}</button>
        <button aria-label={`「${box.name}」の名前を変える`} title="名前を変える" onClick={() => setNaming(true)}>✎</button>
        <button aria-label={`「${box.name}」を道具箱から消す`} title="道具箱から消す（作ったエフェクトは変わりません）" onClick={() => onRemove(box)}>×</button>
      </span>
      {naming && <NameInput label="道具箱の箱の名前" name={box.name} onName={(name) => onKeep({ ...box, name })} onDone={() => setNaming(false)} />}
    </div>
  );
}

function Tile({ part: p, onAdd, onUsed }: { part: Part; onAdd: (p: Part) => void; onUsed?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), lab = useContext(Lab), key = faceKey(p);
  useEffect(() => {
    const draw = (face = pictures.get(key)) => {
      const c = canvas.current?.getContext("2d");
      if (!c || !face) return;
      c.clearRect(0, 0, ...TILE);
      c.drawImage(face, 0, 0, ...TILE);
    };
    draw();
    return lab.hear((m) => {
      if (m.t === "tile" && m.key === key) draw(m.face);
    });
  }, [lab, key]);
  return (
    <button className={`tile ${mainType(p)}`} data-tip={tipOf(p)} draggable onClick={() => { onAdd(p); onUsed?.(); }}
      onPointerEnter={() => lab.send({ t: "hover", tile: demo(p) })} onPointerLeave={() => lab.send({ t: "hover", tile: null })}
      onDragStart={(e) => { e.dataTransfer.setData(BOX_DATA, p.id); e.dataTransfer.effectAllowed = "copy"; dragging.part = p; }} onDragEnd={(e) => { dragging.part = null; if (e.dataTransfer.dropEffect !== "none") onUsed?.(); }}>
      <canvas ref={canvas} width={TILE[0]} height={TILE[1]} />
      <span className="marks">{boxOf(p).outputs.map((o) => <i key={o.name} className={`shape ${o.type} on`} />)}</span>
      <b>{p.name}</b>
    </button>
  );
}
/** いま引っぱっている箱。引っぱっている途中は、ブラウザが中身を見せてくれないので、ここに置く */
export const dragging: { part: Part | null } = { part: null };
