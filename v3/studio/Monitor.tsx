// 選んだエフェクトを、小さく動かして見せる。クリックで叩ける。描くのは、透明な画面と同じ engine。
import { useEffect, useImperativeHandle, useRef, type PointerEvent, type Ref } from "react";
import type { Effect } from "../engine/effect";
import type { At } from "../engine/messages";
import { Stage, type BoxesPage } from "../engine/stage";

export type MonitorHandle = { shot: (e: Effect) => Promise<ArrayBuffer | null> };
type Props = { page: BoxesPage; effects: Effect[]; shown: string | null; onReady: (m: MonitorHandle) => void; ref?: Ref<MonitorHandle> };

export function Monitor({ page, effects, shown, onReady, ref }: Props) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null);
  useImperativeHandle(ref, () => ({ shot: (e) => stage.current!.shot(e, 320, 180) }));
  useEffect(() => {
    const s = (stage.current = new Stage(box.current!, page));
    s.prepare(effects);
    onReady({ shot: (e) => s.shot(e, 320, 180) });
    return () => s.destroy();
  }, [page, effects, onReady]);
  // 選んだら、1回動かして見せる
  useEffect(() => {
    const s = stage.current;
    if (!shown || !s) return;
    s.press(shown, "show", [0.5, 0.55]);
    const t = setTimeout(() => s.release(shown, "show"), 700);
    return () => {
      clearTimeout(t);
      s.release(shown, "show");
      s.clear();
    };
  }, [shown]);

  const at = (e: PointerEvent): At => {
    const r = box.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  return (
    <figure className="monitor">
      <figcaption>MONITOR</figcaption>
      <div ref={box} className={shown ? "view" : "view empty"}
        onPointerDown={(e) => { if (shown) { e.currentTarget.setPointerCapture(e.pointerId); stage.current!.press(shown, "mouse", at(e)); } }}
        onPointerMove={(e) => stage.current!.mouse(at(e))}
        onPointerUp={() => shown && stage.current!.release(shown, "mouse")} />
    </figure>
  );
}
