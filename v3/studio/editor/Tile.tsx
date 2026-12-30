// 道具箱の箱1つ分の、小さな絵と名前。道具箱（Toolbox.tsx）と、つながる箱の小窓（Join.tsx）が使う。
import { useContext, useEffect, useRef } from "react";
import { boxOf, mainType, MARK, TYPE_NAME } from "../../engine/graph";
import type { Tile as Demo } from "../../engine/messages";
import { demoOf, MATERIALS, partOf, type Part } from "../../engine/parts";
import { Lab } from "../common/lab";
import { tr } from "../common/tr";

/** 引っぱっている箱の番号を入れる名前 */
export const BOX_DATA = "text/x-box";
/** いま引っぱっている箱。引っぱっている途中は、ブラウザが中身を見せてくれないので、ここに置く */
export const dragging: { part: Part | null } = { part: null };

const SIZE = [208, 117] as const;
/** 1度作った絵は、作る画面を閉じても覚えておく */
const pictures = new Map<string, ImageBitmap>();
/** 絵を覚えておく名前。自分の箱は中身が替わることがあるので、中身も入れる */
const faceKey = (p: Part) => (p.base === undefined ? p.id : JSON.stringify([p.id, p.code, p.values]));
const demo = (p: Part): Demo => ({ key: faceKey(p), graph: demoOf(p), node: 1, shot: p.shot ?? MATERIALS.find((m) => m.id === p.base)?.shot });

/** まだ無い絵を頼んで、届いたら覚えておく。いま並んでいない箱の絵も届くので、並べる側が1か所でまとめて受け取る */
export function usePictures(parts: Part[]) {
  const lab = useContext(Lab), asked = useRef(new Set<string>());
  useEffect(() => lab.hear((m) => {
    if (m.t !== "tile" || pictures.get(m.key) === m.face) return; // 道具箱をいくつも開いていると、同じ絵を何度か聞く
    pictures.get(m.key)?.close();
    pictures.set(m.key, m.face);
  }), [lab]);
  const wanted = parts.filter((p) => !pictures.has(faceKey(p)) && !asked.current.has(faceKey(p)));
  useEffect(() => {
    for (const p of wanted) asked.current.add(faceKey(p));
    if (wanted.length) lab.send({ t: "tiles", list: wanted.map(demo) });
  });
}

/** さがす言葉に合うか。名前・説明・口の名前・思いつきそうな言葉から見る */
export function matches(p: Part, query: string): boolean {
  const b = boxOf(p);
  return [p.name, b.about, p.also, ...[...b.inputs, ...b.outputs].map((a) => a.label + a.tip)].join(" ").toLowerCase().includes(query.trim().toLowerCase());
}
function tipOf(p: Part): string {
  const b = boxOf(p);
  // 用意された箱の説明は、画面の言葉に合わせる。名前を替えてあれば、もとの名前も添える
  const own = p.base !== undefined, first = partOf(p.id)?.name;
  return [p.name, own ? b.about : tr(b.about), ...(first && first !== p.name ? [`初心者ビューでの名前：${first}`] : []), ...(b.outputs.length > 1 ? b.outputs.map((o) => `${MARK[o.type]} ${o.label}：${o.tip || tr(TYPE_NAME[o.type])}`) : [])].join("\n");
}

type Props = { part: Part; onAdd: (p: Part) => void; onUsed?: () => void; /** 名前の下に、小さく出す */ note?: string };
export function Tile({ part: p, onAdd, onUsed, note }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), lab = useContext(Lab), key = faceKey(p);
  useEffect(() => {
    const draw = (face = pictures.get(key)) => {
      const c = canvas.current?.getContext("2d");
      if (!c || !face) return;
      c.clearRect(0, 0, ...SIZE);
      c.drawImage(face, 0, 0, ...SIZE);
    };
    draw();
    return lab.hear((m) => {
      if (m.t === "tile" && m.key === key) draw(m.face);
    });
  }, [lab, key]);
  // マウスを乗せたまま消えることがある（小窓で選んだとき）。そのときも、動かして見せるのをやめる
  const over = useRef(false), hover = (on: boolean) => { over.current = on; lab.send({ t: "hover", tile: on ? demo(p) : null }); };
  useEffect(() => () => { if (over.current) lab.send({ t: "hover", tile: null }); }, [lab]);
  return (
    <button className={`tile ${mainType(p)}`} data-tip={tipOf(p)} draggable onClick={() => { onAdd(p); onUsed?.(); }}
      onPointerEnter={() => hover(true)} onPointerLeave={() => hover(false)}
      onDragStart={(e) => { e.dataTransfer.setData(BOX_DATA, p.id); e.dataTransfer.effectAllowed = "copy"; dragging.part = p; }} onDragEnd={(e) => { dragging.part = null; if (e.dataTransfer.dropEffect !== "none") onUsed?.(); }}>
      <canvas ref={canvas} width={SIZE[0]} height={SIZE[1]} />
      <span className="marks">{boxOf(p).outputs.map((o) => <i key={o.name} className={`shape ${o.type} on`} />)}</span>
      <b>{p.name}</b>{note && <small>{note}</small>}
    </button>
  );
}
