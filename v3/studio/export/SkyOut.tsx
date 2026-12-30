// ワールドの背景への書き出し（ADR 0035）：書き出す前に、引っぱって見回せる窓。ここで見えるものが、そのまま Unity の空になる。
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Effect } from "../../engine/effect";
import { looksAround, SKY_EVERY, skyOf, type Sky } from "../../engine/sky";
import { Stage, type BoxesPage } from "../../engine/stage";
import { tr } from "../common/tr";

/** 見えている横の広さ（1周が 1）。引っぱった分だけ、絵がついてくる */
const WIDE = 0.28;
/** 触るまで、ゆっくり回して見せる速さ（1秒に何周） */
const TURN = 0.012;
type Look = { turn: number; up: number; touched: boolean };

/** 見回す絵。effect が変わるときは、key を変えて作り直す */
function Around({ page, effect, look }: { page: BoxesPage; effect: Effect; look: { current: Look } }) {
  const box = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const stage = new Stage(box.current!, page, { open: () => Promise.reject(new Error(tr("HTML は、背景にできません"))) }), at = (): [number, number] => [0.5 + look.current.turn, 0.5 - look.current.up];
    stage.prepare([effect]);
    stage.press(effect.id, "show", at());
    let last = performance.now(), frame = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      if (!look.current.touched && !still) look.current.turn += (Math.min(now - last, 100) / 1000) * TURN;
      last = now;
      stage.mouse(at());
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); stage.destroy(); };
  }, []);
  const move = (dx: number, dy: number) => {
    const l = look.current;
    [l.turn, l.up, l.touched] = [l.turn + dx, Math.min(Math.max(l.up + dy, -0.5), 0.5), true];
  };
  const drag = (e: PointerEvent) => {
    if (!from.current) return;
    const w = box.current!.clientWidth;
    move(((from.current.x - e.clientX) / w) * WIDE, ((e.clientY - from.current.y) / w) * WIDE * 2);
    from.current = { x: e.clientX, y: e.clientY };
  };
  return <div ref={box} className="view around" tabIndex={0} role="application" aria-label={tr("引っぱって見回す（矢印のキーでも動く）")}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY }; look.current.touched = true; }}
    onPointerMove={drag} onPointerUp={() => (from.current = null)} onPointerCancel={() => (from.current = null)}
    onKeyDown={(e) => {
      const to = ({ ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.03], ArrowDown: [0, -0.03] } as Record<string, [number, number]>)[e.key];
      if (to) { e.preventDefault(); move(...to); }
    }} />;
}

type Props = { page: BoxesPage; effect: Effect; onExport: (sky: Sky) => void; onClose: () => void };
export function SkyDialog({ page, effect, onExport, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), look = useRef<Look>({ turn: 0, up: 0, touched: false });
  const first = useMemo(() => skyOf(effect), [effect]), [again, setAgain] = useState(first.every > 0);
  const sky = { ...first, every: again ? SKY_EVERY : 0 };
  useEffect(() => { dialog.current!.showModal(); }, []);
  const close = () => dialog.current!.close();
  return (
    <dialog ref={dialog} className="exported skyout" aria-label={tr("ワールドの背景に書き出す")} onClose={onClose}>
      <h1>{tr("ワールドの背景にする")}</h1>
      <p>{tr("Unity・VRChat のワールドを囲む空（スカイボックス）にします。")}<b>{tr("引っぱると、後ろも真上も見回せます。")}</b></p>
      <Around key={String(again)} page={page} effect={{ ...effect, id: "sky", show: { mode: "toggle" }, sky }} look={look} />
      <label className="check"><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />{tr` ${SKY_EVERY}秒ごとに、叩いたことにする（稲妻のような、叩いた瞬間だけ見えるもの向き。真っ黒なときは、入れてみてください）`}</label>
      <p className="about">{looksAround(effect)
        ? tr("街・海・空のような、見わたす景色を描く道具を使っているので、そこは、どちらを向いても続きます。空や雲を平らな絵で描いているときは、真横を向くと、空に鏡のような合わせ目が見えます。")
        : tr("平らな絵を、丸いレンズのように広げています。真横を向くと、鏡のような合わせ目が見えます。「夜の街」「海」「夕焼けの空」のような見わたす景色を AI に頼むと、どちらを向いても続きます。")}</p>
      <div className="row"><button onClick={close}>{tr("やめる")}</button><span className="space" /><button className="yellow" onClick={() => { close(); onExport(sky); }}>{tr("書き出す")}</button></div>
    </dialog>
  );
}
