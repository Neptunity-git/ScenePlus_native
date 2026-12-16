// 選んだエフェクトを、小さく動かして見せる。クリックで叩ける。描くのは、透明な画面と同じ engine。
import { useEffect, useImperativeHandle, useRef, type PointerEvent, type Ref } from "react";
import type { Effect } from "../engine/effect";
import type { At } from "../engine/messages";
import { Stage, type BoxesPage } from "../engine/stage";

export type MonitorHandle = { shot: (e: Effect) => Promise<ArrayBuffer | null> };
type Props = { page: BoxesPage; effects: Effect[]; /** 選んだもの。2つ以上なら、重ねて動かす */ shown: string[]; onReady: (m: MonitorHandle) => void; ref?: Ref<MonitorHandle> };

export function Monitor({ page, effects, shown, onReady, ref }: Props) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null);
  useImperativeHandle(ref, () => ({ shot: (e) => stage.current!.shot(e, 320, 180) }));
  useEffect(() => {
    const s = (stage.current = new Stage(box.current!, page));
    s.prepare(effects);
    onReady({ shot: (e) => s.shot(e, 320, 180) });
    return () => s.destroy();
  }, [page, effects, onReady]);
  const press = (key: string, at: At) => shown.forEach((id) => stage.current!.press(id, key, at));
  const release = (key: string) => shown.forEach((id) => stage.current!.release(id, key));
  // 選んだら、1回動かして見せる
  useEffect(() => {
    const s = stage.current;
    if (!shown.length || !s) return;
    press("show", [0.5, 0.55]);
    const t = setTimeout(() => release("show"), 700);
    return () => {
      clearTimeout(t);
      release("show");
      s.clear();
    };
  }, [shown.join("\n")]); // 中身が同じなら、動かし直さない

  const at = (e: PointerEvent): At => {
    const r = box.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  return (
    <figure className="monitor">
      <figcaption>MONITOR</figcaption>
      <div ref={box} className={shown.length ? "view" : "view empty"}
        onPointerDown={(e) => { if (shown.length) { e.currentTarget.setPointerCapture(e.pointerId); press("mouse", at(e)); } }}
        onPointerMove={(e) => stage.current!.mouse(at(e))}
        onPointerUp={() => release("mouse")} />
    </figure>
  );
}
