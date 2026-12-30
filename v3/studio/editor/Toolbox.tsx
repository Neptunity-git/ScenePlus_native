// 道具箱：箱の一覧。左で選んだ種類だけを並べる（ADR 0025）。見比べたい種類は、別の枠に出せる（ADR 0026）。
import { memo, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { MATERIALS, PARTS, type Part } from "../../engine/parts";
import type { MyBox } from "../backend";
import { CATS, groupOf, groupsOf, named, partsIn, type Group } from "./kinds";
import { useView } from "../common/prefs";
import { NameInput } from "../common/Name";
import { inOrder, toPart } from "./shelf";
import { matches, Tile, usePictures } from "./Tile";
import { tr } from "../common/tr";

/** 最後に見ていた種類と、自分の箱を全部見ていたか。道具箱が隠れたり、作る画面を閉じたりしても覚えておく */
const last: { kind: Group; all: boolean } = { kind: "make", all: false };
/** 次に道具箱を開いたときに、「わたしの箱」を見せる */
export const seeMine = () => { last.kind = "mine"; };
/** 「わたしの箱」を、しぼらずに並べる数。これより多いものは「全部見る」で出す */
const FEW = 6;

type Shelf = {
  /** 道具箱に入れた、自分の箱 */
  mine: MyBox[];
  onAdd: (p: Part) => void;
  onKeep: (b: MyBox) => void;
  onRemove: (b: MyBox) => void;
  /** 人に渡すファイルにする */
  onGive: (b: MyBox) => void;
};
type Props = Shelf & {
  /** 新しい箱を、生成AI に作ってもらう */
  onAskAi: () => void;
  /** 「わたしの箱」が、別の枠で見えている */
  mineSeen: boolean;
  /** 種類を、別の枠に出す */
  onApart: (c: Group) => void;
  /** 種類をつかんで、枠を置く所まで引っぱる */
  onGrab: (e: ReactPointerEvent, c: Group) => void;
};
export const Toolbox = memo(function Toolbox({ onAskAi, mineSeen, onApart, onGrab, ...shelf }: Props) {
  const { mine } = shelf, [query, setQuery] = useState(""), [now, setNow] = useState(last.kind), q = query.trim();
  const view = useView();
  // 分け方を替えたすぐあとは、前に見ていた種類が無い。そのときは、絵を出す箱から
  const all = groupsOf(view), groups = all.filter((c) => c !== "mine" || mine.length > 0), at = groups.includes(now) ? now : all[2]!;
  // さがしている間は、種類をまたいで、見つかったものを全部並べる
  const shown = q ? groups.filter((c) => (c === "mine" ? mine.map(toPart) : partsIn(c).map((p) => named(p, view))).some((p) => matches(p, q))) : [at];
  const go = (c: Group) => { last.kind = c; setNow(c); setQuery(""); };
  // 箱を入れたら、入った所を見せる
  const had = useRef(mine.length);
  useLayoutEffect(() => {
    if (mine.length > had.current && !mineSeen) go("mine");
    had.current = mine.length;
  }, [mine.length]);
  usePictures(shown.includes("stuff") ? [...PARTS, ...MATERIALS] : PARTS); // 素材は組み立てに時間がかかるので、見るときに作る
  return (
    <section className="toolbox" aria-label={tr("道具箱")}>
      <input type="text" placeholder={tr("箱をさがす")} aria-label={tr("箱をさがす")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <button className="small yellow" data-tip={tr("ほしい箱が無いとき\n書いたとおりの箱を1つ、生成AI に作ってもらいます")} onClick={onAskAi}>{tr("AI に箱を作ってもらう")}</button>
      <nav>
        {groups.map((c) => (
          <button key={c} className={`${CATS[c][2]}${!q && c === at ? " now" : ""}`} aria-label={tr(CATS[c][0])} aria-pressed={!q && c === at} onClick={() => go(c)}
            data-tip={tr`${tr(CATS[c][0])}\nつかんで引っぱると、別の枠として、好きな所に置けます。`} onPointerDown={(e) => onGrab(e, c)}>
            <i className={`shape ${CATS[c][2]} on`} />{tr(CATS[c][1])}
          </button>
        ))}
      </nav>
      <div className="parts" key={q ? "found" : at}>
        {shown.map((c) => (
          <div key={c}>
            <div className="kindhead"><h2>{tr(CATS[c][0])}</h2>
              {!q && <button aria-label={tr`「${tr(CATS[c][0])}」を別の枠で開く`} data-tip={tr("別の枠で開く\nほかの種類と並べて、同時に見られます。")} onClick={() => onApart(c)}>⧉</button>}</div>
            {c === "mine" ? <MyTiles {...shelf} query={q} /> : <div className="tiles">{partsIn(c).map((p) => named(p, view)).filter((p) => matches(p, q)).map((p) => <Tile key={p.id} part={p} onAdd={shelf.onAdd} />)}</div>}
          </div>
        ))}
        {!shown.length && <p className="none">{tr("見つかりませんでした")}</p>}
      </div>
    </section>
  );
});

/** 別の枠に出した、1つの種類 */
export const KindPane = memo(function KindPane({ kind, ...shelf }: Shelf & { kind: Group }) {
  const view = useView(), parts = partsIn(kind).map((p) => named(p, view));
  usePictures(parts);
  return (
    <section className="parts apart" aria-label={tr(CATS[kind][0])}>
      {kind !== "mine" ? <div className="tiles">{parts.map((p) => <Tile key={p.id} part={p} onAdd={shelf.onAdd} />)}</div>
        : shelf.mine.length ? <MyTiles {...shelf} query="" /> : <p className="none">{tr("まだありません。値やコードを変えた箱を、ノードの画面からここへ引っぱってくるか、もらった箱のファイルを画面に放り込むと、ここに並びます。")}</p>}
    </section>
  );
});

/** 自分の箱の並び。数が多いときは、少しだけ出す */
function MyTiles({ mine, query: q, ...does }: Shelf & { query: string }) {
  const view = useView();
  /** cat：種類でしぼっている */
  const [all, setAll] = useState(last.all), [cat, setCat] = useState<Group | null>(null);
  // 使うたびに並びが動くと押しまちがえるので、使った時刻は、並べ始めたときのものを使う
  const usedAt = useRef(new Map<string, number>());
  for (const b of mine) if (!usedAt.current.has(b.id)) usedAt.current.set(b.id, b.used);
  const own = inOrder(mine, (b) => usedAt.current.get(b.id)!).map((box) => ({ box, part: toPart(box) })), found = own.filter((o) => !q || matches(o.part, q));
  const kinds = groupsOf(view).filter((c) => own.some((o) => groupOf(o.part, view) === c)), only = !q && all && cat && kinds.includes(cat) ? cat : null;
  // ★ を付けたものは、数が多くても、いつも出す
  const shown = !q && !all ? found.filter((o, i) => i < FEW || o.box.star) : found.filter((o) => !only || groupOf(o.part, view) === only);
  usePictures(shown.map((o) => o.part));
  return <>
    {!q && all && kinds.length > 1 && <div className="kinds" role="group" aria-label={tr("種類でしぼる")}>
      {[null, ...kinds].map((k) => <button key={k ?? "all"} className={`small ${k ? CATS[k][2] : ""}`} aria-pressed={k === only} onClick={() => setCat(k)}>{k ? tr(CATS[k][1]) : tr("全部")}</button>)}
    </div>}
    <div className="tiles">{shown.map(({ box, part }) => <OwnTile key={box.id} box={box} part={part} {...does} />)}</div>
    {!q && (all || found.length > shown.length) && <button className="small more" onClick={() => { last.all = !all; setAll(!all); }}>{all ? tr("少しだけ見る") : tr`全部見る（${found.length}）`}</button>}
  </>;
}

/** 自分の箱。★・名前・渡す・消すボタンが付く */
function OwnTile({ box, part, onAdd, onKeep, onRemove, onGive }: Omit<Shelf, "mine"> & { box: MyBox; part: Part }) {
  const [naming, setNaming] = useState(false);
  return (
    <div className={box.star ? "owntile star" : "owntile"}>
      <Tile part={part} onAdd={onAdd} onUsed={() => onKeep({ ...box, used: Date.now() })} />
      <span className="tools">
        <button aria-pressed={box.star} aria-label={tr`「${box.name}」に ★ を付ける`} data-tip={tr("★ を付ける\n道具箱の先頭に並び、生成AI にも教えます")} onClick={() => onKeep({ ...box, star: !box.star })}>{box.star ? "★" : "☆"}</button>
        <button aria-label={tr`「${box.name}」の名前を変える`} title={tr("名前を変える")} onClick={() => setNaming(true)}>✎</button>
        <button aria-label={tr`「${box.name}」を書き出す`} data-tip={tr("人に渡す\nこの箱だけを、HTML のファイルに書き出します")} onClick={() => onGive(box)}>↗</button>
        <button aria-label={tr`「${box.name}」を道具箱から消す`} title={tr("道具箱から消す（作ったエフェクトは変わりません）")} onClick={() => onRemove(box)}>×</button>
      </span>
      {naming && <NameInput label={tr("道具箱の箱の名前")} name={box.name} onName={(name) => onKeep({ ...box, name })} onDone={() => setNaming(false)} />}
    </div>
  );
}
