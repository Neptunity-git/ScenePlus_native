// 選んだエフェクトを、小さく動かして見せる。クリックで叩ける。描くのは、透明な画面と同じ engine。
import { useEffect, useImperativeHandle, useRef, type PointerEvent, type Ref } from "react";
import { howOf, readArgs, type Effect } from "../engine/effect";
import type { At } from "../engine/messages";
import { Stage, type BoxesPage } from "../engine/stage";

export type MonitorHandle = { shot: (e: Effect) => Promise<ArrayBuffer | null>; press: (key: string) => void; release: (key: string) => void };
type Props = {
  page: BoxesPage;
  effects: Effect[];
  /** 選んだもの。2つ以上なら、重ねて動かす */
  shown: string[];
  /** 別のものになるたびに、もう一度叩いて見せる（値を変えたとき） */
  nudge: unknown;
  onReady: () => void;
  ref: Ref<MonitorHandle>;
};
/** 自分で叩いて見せるときの、叩く場所 */
const CENTER: At = [0.5, 0.55];
/** 値を変え続けている間、叩き直す間隔（ミリ秒） */
const AGAIN = 500;

export function Monitor({ page, effects, shown, nudge, onReady, ref }: Props) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null), playedAt = useRef(0), letGo = useRef(0);
  const press = (key: string, at: At) => shown.forEach((id) => stage.current!.press(id, key, at));
  const release = (key: string) => shown.forEach((id) => stage.current!.release(id, key));
  useImperativeHandle(ref, () => ({ shot: (e) => stage.current!.shot(e, 320, 180), press: (key) => press(key, CENTER), release }));
  useEffect(() => {
    const s = (stage.current = new Stage(box.current!, page));
    onReady();
    return () => s.destroy();
  }, [page, onReady]);
  // 選んだものを先に用意する。値だけが変わったものは、動かしたまま変わる
  useEffect(() => stage.current!.prepare([...effects].sort((a, b) => Number(shown.includes(b.id)) - Number(shown.includes(a.id)))), [page, effects]);

  const play = () => {
    playedAt.current = performance.now();
    press("show", CENTER);
    clearTimeout(letGo.current);
    letGo.current = window.setTimeout(() => release("show"), 700);
  };
  // 選んだら、1回動かして見せる
  useEffect(() => {
    if (!shown.length) return;
    play();
    return () => {
      clearTimeout(letGo.current);
      release("show");
      stage.current?.clear();
    };
  }, [shown.join("\n")]); // 中身が同じなら、動かし直さない
  useEffect(() => {
    if (!nudge || !shown.length) return;
    const again = () => {
      const s = stage.current!, e = effects.find((e) => e.id === shown[0]);
      // もう一度叩くと消えるものは、出ている間は叩かない。変えた値は、そのまま映る
      const stays = !!e && s.isOn(e.id) && howOf(readArgs(e.code) ?? [], e.show).mode === "toggle";
      if (!stays) play();
    };
    const t = setTimeout(again, Math.max(playedAt.current + AGAIN - performance.now(), 60));
    return () => clearTimeout(t);
  }, [nudge]);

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
