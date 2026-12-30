// カメラを使うエフェクト（ADR 0057）：使ってよいかをたずねるところ・使うカメラを選ぶところ・本物の映像を MONITOR に届けるところ。
import { useContext, useEffect, useRef, useState, type RefObject } from "react";
import { DARK, readsCamera, SAMPLE, usesCamera } from "../../engine/camera";
import type { Effect } from "../../engine/effect";
import type { Node } from "../../engine/graph";
import { cams, Webcam, type Cam } from "../../engine/webcam";
import type { Settings } from "../backend";
import { Loose } from "./HearSound";
import type { MonitorHandle } from "./Monitor";
import { Prefs } from "./prefs";
import { tr } from "./tr";

/** カメラを使うエフェクトなら、許しているか・どのカメラかを出す。node：選んでいる箱（作る画面） */
export function SeeCamera({ effect, node }: { effect: Effect; node?: Node }) {
  const { settings, save } = useContext(Prefs);
  if (node ? !readsCamera(node.code) : !usesCamera(effect)) return null;
  if (!settings.seeCamera) return (
    <div className="hears off">
      <p>{tr("カメラに映ったもので動くエフェクトです。いまは、見本の人影で動かしています。")}</p>
      <button className="yellow" onClick={() => save({ ...settings, seeCamera: true })}>{tr("カメラを使ってよい")}</button>
      <p className="about">{tr("映像は、画面に出すためだけに使います。録画も、送信もしません。カメラを使うエフェクトが動いている間だけ開きます。")}</p>
      <Loose effect={effect} node={node} />
    </div>
  );
  return (
    <div className="hears">
      <p>{tr("カメラに映ったもので動きます。やめるときは、設定で変えられます。")}</p>
      <CamPick />
      <Loose effect={effect} node={node} />
    </div>
  );
}

/** 使うカメラを選ぶ。映っているものを、その場で見られる */
export function CamPick() {
  const { settings, save, camera: { stream, trouble } } = useContext(Prefs), [list, setList] = useState<Cam[]>([]), view = useRef<HTMLVideoElement>(null);
  const look = () => void cams().then(setList, () => setList([]));
  useEffect(look, [stream]); // 名前は、1回開いてからでないと分からない
  useEffect(() => { view.current!.srcObject = stream; }, [stream]);
  const gone = settings.camera && list.length > 0 && !list.some((c) => c.id === settings.camera);
  return (
    <div className="mic">
      <select aria-label={tr("使うカメラ")} value={settings.camera ?? ""} onPointerDown={look} onChange={(e) => save({ ...settings, camera: e.target.value || null })}>
        <option value="">{tr("いつものカメラ")}</option>
        {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        {gone && <option value={settings.camera!}>{tr("前に選んだカメラ（いまは、つながっていません）")}</option>}
      </select>
      <video ref={view} className={stream ? "cam" : "cam none"} muted autoPlay playsInline aria-label={tr("カメラに映っているもの")} />
      {trouble ? <p className="trouble">{tr(trouble)}</p> : <p className="about">{stream ? tr("映っていないときは、別のカメラを選んでください。") : tr("カメラを開いています…")}</p>}
    </div>
  );
}

/** 本物の映像を届ける。MONITOR で見せているものがカメラを使うか、設定で確かめている（test）間だけ開く。許されていなければ、MONITOR は見本の人影のまま。
 * making：作る画面。画面につながっていない箱にも、本物を届ける */
export function useCamera(monitor: RefObject<MonitorHandle | null>, settings: Settings, shown: Effect[], making: boolean, test: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null), [trouble, setTrouble] = useState<string | null>(null), webcam = useRef<Webcam>(null);
  // パネルを小さくしまっている間は、見る人がいないので閉じる
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  const real = !!settings.seeCamera && shown.some((e) => usesCamera(e, making)), on = !!settings.seeCamera && (test || real) && !hidden, id = settings.camera ?? null, show = useRef(real);
  show.current = real;
  useEffect(() => {
    const w = (webcam.current = new Webcam({ onSeen: (s) => { if (show.current) monitor.current?.camera(s); else s.frame?.close(); }, onStream: setStream, onTrouble: setTrouble }));
    return () => w.rest(true);
  }, [monitor]);
  useEffect(() => monitor.current?.camera(real ? DARK : SAMPLE), [monitor, real]);
  useEffect(() => {
    setTrouble(null);
    if (!on) return webcam.current!.rest(true);
    const say = () => webcam.current!.want(id);
    say();
    const t = setInterval(say, 1000);
    return () => clearInterval(t);
  }, [on, id]);
  return { stream, trouble };
}
