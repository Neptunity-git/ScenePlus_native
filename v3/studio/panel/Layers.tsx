// キーに重ねたものの一覧。上のものほど手前。行をつかんで上下に動かすと、ほかの行がよけて、順番が変わる。
import { useContext, useState, type KeyboardEvent, type PointerEvent } from "react";
import { EffectOf, isMine } from "../common/effects";
import { Name } from "../common/Name";
import { tr } from "../common/tr";

type Props = {
  /** 手前のものから順 */
  ids: string[];
  thumbs: ReadonlyMap<string, string>;
  onOrder: (ids: string[]) => void;
  onMake: (id: string) => void;
  onRemove: (id: string) => void;
  onRename: (id: string, name: string) => void;
};
/** つかんでいる行。from：元の場所 / y：動かした分 / step：1行分の高さ */
type Drag = { from: number; startY: number; y: number; step: number };

export function Layers({ ids, thumbs, onOrder, onMake, onRemove, onRename }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null), effectOf = useContext(EffectOf);
  const many = ids.length > 1;
  const inside = (i: number) => Math.min(Math.max(i, 0), ids.length - 1);
  const to = drag && inside(drag.from + Math.round(drag.y / drag.step));
  const move = (from: number, to: number) => {
    const next = ids.filter((_, i) => i !== from);
    next.splice(to, 0, ids[from]!);
    onOrder(next);
  };

  const grab = (e: PointerEvent<HTMLElement>, from: number) => {
    if (!many || e.button || (e.target as Element).closest("button:not(.grip), input")) return;
    const [a, b] = e.currentTarget.parentElement!.children as unknown as HTMLElement[];
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from, startY: e.clientY, y: 0, step: b!.offsetTop - a!.offsetTop });
  };
  const pull = (e: PointerEvent) => {
    if (!drag) return;
    const top = -drag.from * drag.step, bottom = (ids.length - 1 - drag.from) * drag.step;
    setDrag({ ...drag, y: Math.min(Math.max(e.clientY - drag.startY, top), bottom) });
  };
  const letGo = (e: PointerEvent<HTMLElement>) => {
    if (!drag || to === null) return;
    // 放した所から、入る場所まで、すべらせる
    const rest = drag.y - (to - drag.from) * drag.step;
    e.currentTarget.animate([{ transform: `translateY(${rest}px)` }, { transform: "none" }], { duration: 120, easing: "ease-out" });
    setDrag(null);
    if (to !== drag.from) move(drag.from, to);
  };
  const onKey = (e: KeyboardEvent<HTMLElement>, from: number) => {
    const next = inside(from + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0)), button = e.currentTarget;
    if (next === from) return;
    e.preventDefault();
    move(from, next);
    setTimeout(() => button.focus()); // 行が動くと、選んでいる印が外れることがある
  };
  /** つかんだ行は指について動き、間の行は1つずつよける */
  const shift = (i: number) => {
    if (!drag || to === null) return undefined;
    if (i === drag.from) return `translateY(${drag.y}px)`;
    if (i > drag.from && i <= to) return `translateY(${-drag.step}px)`;
    if (i < drag.from && i >= to) return `translateY(${drag.step}px)`;
    return undefined;
  };

  return (
    <div className={drag ? "layers moving" : "layers"}>
      {ids.map((id, i) => {
        const effect = effectOf(id), name = effect?.name ?? tr("見つからないエフェクト");
        return (
          <div key={id} className={["on", many && "grab", drag?.from === i && "held"].filter(Boolean).join(" ")} style={{ transform: shift(i) }}
            onPointerDown={(e) => grab(e, i)} onPointerMove={pull} onPointerUp={letGo} onPointerCancel={() => setDrag(null)}>
            {many && <button className="grip" aria-label={tr`${name}の順番を変える（上下の矢印キーでも動きます）`} onKeyDown={(e) => onKey(e, i)}>≡</button>}
            <span className="pic" style={{ backgroundImage: thumbs.has(id) ? `url(${thumbs.get(id)})` : undefined }} />
            <div className="what">
              <b><Name name={name} onName={effect && isMine(effect) ? (n) => onRename(id, n) : undefined} /></b>
              {effect && <button className="small yellow" onClick={() => onMake(id)}>{tr("中身を変える")}</button>}
              <button className="small magenta" onClick={() => onRemove(id)}>{tr("外す")}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
