// 選んだエフェクトを、小さく動かして見せる。クリックで叩ける。描くのは、透明な画面と同じ engine。
import { useEffect, useImperativeHandle, useRef, type CSSProperties, type PointerEvent, type Ref } from "react";
import { howOf, touchable, type Effect } from "../../engine/effect";
import type { At, FromLab } from "../../engine/messages";
import type { PageNote } from "../../engine/page-messages";
import type { PageHost, Visit } from "../../engine/pages";
import { Stage, type BoxesPage, type OnFilm } from "../../engine/stage";
import type { Mended } from "../../engine/shader";
import type { Touch } from "../../engine/touch";
import type { LabLine } from "./lab";

export type MonitorHandle = { shot: (e: Effect) => Promise<ArrayBuffer | null>; mend: (codes: string[]) => Promise<Mended[]>; film: (e: Effect, on: OnFilm) => () => void; press: (key: string) => void; release: (key: string) => void; isOn: (id: string) => boolean; lab: LabLine["send"]; /** HTML のエフェクトを、見えない所で開いて、叩いてみる */ visit: (e: Effect, seconds: number) => Promise<Visit>; /** HTML のエフェクトを開き直して、叩いて見せる */ reopen: (id: string) => void };
type Props = {
  page: BoxesPage;
  pages: PageHost;
  /** HTML のエフェクトで起きたこと */
  onNote: (id: string, note: PageNote) => void;
  effects: Effect[];
  /** 選んだもの。2つ以上なら、重ねて動かす */
  shown: string[];
  /** 別のものになるたびに、もう一度叩いて見せる（中身を変えたとき）。作る画面を開いていなければ null */
  nudge: string | null;
  onLab: (m: FromLab) => void;
  onReady: () => void;
  /** 消えたら、もう一度叩いて見せ続ける（エディター） */
  loop?: boolean;
  /** エディターでの置き場所。見えなくするときも、描く小窓は動かしておく（箱の小さな絵も、そこで描くため） */
  place?: CSSProperties;
  ref: Ref<MonitorHandle>;
};
/** 自分で叩いて見せるときの、叩く場所 */
const CENTER: At = [0.5, 0.55];
/** 消えてから、もう一度叩くまで（ミリ秒） */
const REST = 600;
/** 値を変え続けている間、叩き直す間隔（ミリ秒） */
const AGAIN = 500;

export function Monitor({ page, pages, onNote, effects, shown, nudge, onLab, onReady, loop = false, place, ref }: Props) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null), playedAt = useRef(0), letGo = useRef(0);
  // 箱ごとの小さな絵も、同じように叩く（作る画面を開いていなければ、何も起きない）
  const press = (key: string, at: At) => { shown.forEach((id) => stage.current!.press(id, key, at)); stage.current!.lab({ t: "press", key, mouse: at }); };
  const release = (key: string) => { shown.forEach((id) => stage.current?.release(id, key)); stage.current?.lab({ t: "release", key }); };
  useImperativeHandle(ref, () => ({ shot: (e) => stage.current!.shot(e, 320, 180), mend: (codes) => stage.current!.mend(codes), film: (e, on) => stage.current!.film(e, on), press: (key) => press(key, CENTER), release, isOn: (id) => stage.current!.isOn(id), lab: (m) => stage.current?.lab(m),
    visit: (e, seconds) => stage.current!.visit(e, seconds), reopen: (id) => { stage.current!.reopen(id); if (shown.includes(id)) latestPlay.current(); } }));
  const heard = useRef(onNote);
  heard.current = onNote;
  useEffect(() => {
    const s = (stage.current = new Stage(box.current!, page, pages, { onLab, onNote: (id, n) => heard.current(id, n), onCount: (n) => onCount.current(n) }));
    onReady();
    return () => s.destroy();
  }, [page, pages, onReady, onLab]);
  // 選んだものを先に用意する。値だけが変わったものは、動かしたまま変わる
  useEffect(() => stage.current!.prepare([...effects].sort((a, b) => Number(shown.includes(b.id)) - Number(shown.includes(a.id))), shown.length), [page, pages, effects, shown.join("\n")]);

  const play = () => {
    playedAt.current = performance.now();
    press("show", CENTER);
    clearTimeout(letGo.current);
    letGo.current = window.setTimeout(() => release("show"), 700);
  };
  // 見せ続けるとき：全部消えたら、少し待って、もう一度叩く
  const onCount = useRef<(n: number) => void>(() => {}), rest = useRef(0);
  onCount.current = (n) => {
    clearTimeout(rest.current);
    if (loop && !n && shown.length) rest.current = window.setTimeout(() => latestPlay.current(), REST);
  };
  // 触って遊べるものが出ている間は、押しても叩かない。押しながらなぞったことになる（ADR 0049 判断5）
  const touching = useRef(false);
  const move = (at: At, touch: Touch) => { stage.current!.mouse(at, touch); stage.current!.lab({ t: "mouse", mouse: at, touch }); };
  const down = (at: At) => {
    touching.current = effects.some((e) => shown.includes(e.id) && stage.current!.isOn(e.id) && touchable(e));
    if (touching.current) move(at, 2);
    else press("mouse", at);
  };
  const up = (at: At) => {
    if (touching.current) move(at, 1);
    else release("mouse");
    touching.current = false;
  };
  const latestPlay = useRef(play);
  latestPlay.current = play;
  useEffect(() => () => clearTimeout(rest.current), [loop]);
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
  const shownNudge = useRef(nudge);
  useEffect(() => {
    const first = shownNudge.current === null;
    shownNudge.current = nudge;
    if (first || nudge === null || !shown.length) return; // 開いたときは、上で1回動かしている
    const again = () => {
      const s = stage.current!, e = effects.find((e) => e.id === shown[0]);
      // もう一度叩くと消えるものは、出ている間は叩かない。変えた値は、そのまま映る
      const stays = !!e && s.isOn(e.id) && howOf(e, e.show).mode === "toggle";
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
    <figure className={place ? "monitor pane" : "monitor"} style={place}>
      {!place && <figcaption>MONITOR</figcaption>}
      <div ref={box} className={shown.length ? "view" : "view empty"}
        onPointerDown={(e) => { if (shown.length) { e.currentTarget.setPointerCapture(e.pointerId); down(at(e)); } }}
        onPointerMove={(e) => move(at(e), touching.current ? 2 : 1)}
        onPointerLeave={(e) => move(at(e), 0)}
        onPointerUp={(e) => up(at(e))} />
    </figure>
  );
}
