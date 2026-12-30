// 透明な背景の連番画像と、コマ割り画像の書き出し（ADR 0028・0032）。描くのは MONITOR の小窓の中、置くのは本体。
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { howOf, type Effect } from "../../engine/effect";
import { FILM, lengthOf, LONGEST } from "../../engine/film";
import type { Backend, Exported, OpenHow } from "../backend";
import { guideText, type Filmed } from "./filmGuide";
import type { MonitorHandle } from "../common/Monitor";
import { tr } from "../common/tr";

export type Filming = { made: Exported; frames: number; expect: number; done: Filmed | null };

export function useFilmOut(backend: Backend, monitor: RefObject<MonitorHandle | null>, say: (text: string) => void) {
  const [filming, setFilming] = useState<Filming | null>(null);
  /** いま動いているものを止める。やめたあとに届いた返事は、これで見分けて捨てる */
  const stop = useRef<(() => void) | null>(null), starting = useRef(false);
  const start = useCallback(async (effect: Effect) => {
    const m = monitor.current;
    if (stop.current || starting.current || !m) return;
    starting.current = true;
    let made: Exported;
    try {
      // 1枚描いてみて、動かないものは書き出さない
      if (!(await m.shot(effect))) return say(tr("うまく動いていないところがあるので、書き出せません。中身を直してから、もう一度押してください"));
      made = await backend.startFrames(effect.name);
    } catch (why) {
      return say(tr`書き出せませんでした：${(why as Error).message}`);
    } finally {
      starting.current = false;
    }
    const how = howOf(effect, effect.show), name = made.file.replace(/（連番画像）( \(\d+\))?$/, "");
    let sheet: Filmed["sheet"] = null;
    setFilming({ made, frames: 0, expect: Math.round(lengthOf(how) * FILM.fps), done: null });
    const mine = () => stop.current === end;
    const fail = (text: string) => {
      if (!mine()) return;
      end();
      void backend.endFrames(false);
      setFilming(null);
      say(text);
    };
    const end = m.film(effect, async (part) => {
      if (!mine()) return;
      try {
        if (part.is === "fail") return fail(tr`書き出せませんでした：${part.text}`);
        if (part.is === "frame") {
          await backend.putFrames({ is: "frame", n: part.n }, new Blob([part.png]));
          if (mine()) setFilming((f) => f && { ...f, frames: part.n });
        } else if (part.is === "sheet") {
          sheet = { cols: part.cols, rows: part.rows, count: part.count };
          await backend.putFrames({ is: "sheet", cols: part.cols, rows: part.rows }, new Blob([part.png]));
        } else if (!part.frames) {
          fail(tr("絵が1枚も描かれなかったので、書き出しませんでした"));
        } else {
          const done: Filmed = { name, how, frames: part.frames, cut: part.cut, sheet };
          await backend.putFrames({ is: "guide" }, new Blob([guideText(done)]));
          await backend.endFrames(true);
          stop.current = null;
          setFilming((f) => f && { ...f, frames: part.frames, done });
        }
      } catch (why) {
        fail(tr`書き出せませんでした：${(why as Error).message}`);
      }
    });
    stop.current = end;
  }, [backend, monitor, say]);
  /** 途中でやめる。置いたものは消す */
  const cancel = useCallback(() => {
    if (!stop.current) return setFilming(null);
    stop.current();
    stop.current = null;
    void backend.endFrames(false);
    setFilming(null);
    say(tr("書き出すのをやめました。途中まで作った画像は消しました"));
  }, [backend, say]);
  return { filming, start, cancel, close: () => setFilming(null) };
}

type Props = { f: Filming; onOpen: (how: OpenHow) => void; onCancel: () => void; onClose: () => void };
export function FilmDialog({ f, onOpen, onCancel, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), { made, done } = f;
  useEffect(() => { dialog.current!.showModal(); }, []);
  if (!done) return (
    <dialog ref={dialog} className="exported" aria-label={tr("画像に書き出しています")} onClose={onCancel}>
      <h1>{tr("画像に書き出しています")}</h1>
      <p>{tr`「${made.folder}」のフォルダの `}<b>{made.file}</b>{tr(" に、1コマずつ置いています。")}</p>
      <progress max={f.expect} value={Math.min(f.frames, f.expect)} />
      <p className="about">{tr`${f.frames} コマ目（だいたい ${f.expect} コマ）`}</p>
      <div className="row"><span className="space" /><button onClick={() => dialog.current!.close()}>{tr("やめる")}</button></div>
    </dialog>
  );
  const { sheet } = done;
  return (
    <dialog ref={dialog} className="exported" aria-label={tr("書き出しました")} onClose={onClose}>
      <h1>{tr("書き出しました")}</h1>
      <p>{tr`「${made.folder}」のフォルダに、`}<b>{made.file}</b>{tr` を作りました。背景が透明な画像が ${done.frames} 枚`}{sheet && tr("と、コマ割り画像が1枚")}{tr("入っています。")}{done.cut && tr`長いので、${LONGEST}秒で切りました。`}</p>
      <div className="row"><button className="yellow" onClick={() => onOpen("browser")}>{tr("フォルダを開く")}</button></div>
      <h2>{tr("この画像でできること")}</h2>
      <ul>
        <li><b>{tr("動画に重ねる")}</b>{tr("：DaVinci Resolve などの動画編集ソフトに読み込むと、番号の続く画像が1本の動画になります。ほかの映像の上に置くと、透明なところから下の映像が見えます")}</li>
        <li><b>{tr("Blender で使う")}</b>{tr("：Video Sequencer の「Add → Image/Sequence」で、画像を全部選んで読み込みます")}</li>
        {sheet && <li><b>{tr("Unity の粒にする")}</b>{tr`：コマ割り画像を、Particle System の「Texture Sheet Animation」に入れます（Tiles は X=${sheet.cols}、Y=${sheet.rows}）`}</li>}
      </ul>
      <p className="about">{tr("くわしい使い方は、フォルダの中の「使い方.txt」に書きました。")}</p>
      <div className="row"><span className="space" /><button onClick={() => dialog.current!.close()}>{tr("閉じる")}</button></div>
    </dialog>
  );
}
