// 音を使うエフェクト（ADR 0055）：聞いてよいかをたずねるところ・使うマイクを選ぶところ・届いている音の大きさ・本物の音を MONITOR に届けるところ。
import { useContext, useEffect, useRef, useState, type RefObject } from "react";
import type { Effect } from "../../engine/effect";
import { mainType, onScreen, type Node } from "../../engine/graph";
import { hearsOf, hearsOfBox, QUIET, type Level, type Sound } from "../../engine/sound";
import type { Backend, Mic, Settings } from "../backend";
import type { MonitorHandle } from "./Monitor";
import { Prefs } from "./prefs";
import { tr } from "./tr";

/** 音を使うエフェクトなら、許しているか・何に使うかを出す。node：選んでいる箱（作る画面） */
export function HearSound({ effect, node }: { effect: Effect; node?: Node }) {
  const { settings, save } = useContext(Prefs), needs = node ? hearsOfBox(effect, node) : hearsOf(effect);
  const PC = tr("PC で鳴っている音"), MIC = tr("マイクの音");
  const all = [...(needs.pc ? [PC] : []), ...(needs.mic ? [MIC] : [])], lacks = [...(needs.pc && !settings.hearPc ? [PC] : []), ...(needs.mic && !settings.hearMic ? [MIC] : [])];
  if (!all.length) return null;
  if (lacks.length) return (
    <div className="hears off">
      <p>{tr`${lacks.join("と、")}に合わせて動くエフェクトです。いまは、見本の拍子で動かしています。`}</p>
      <button className="yellow" onClick={() => save({ ...settings, hearPc: settings.hearPc || needs.pc, hearMic: settings.hearMic || needs.mic })}>{tr`${lacks.join("と、")}を使ってよい`}</button>
      <p className="about">{tr("使うのは、大きさ・低い音・高い音の3つの数だけです。録音も、送信もしません。音を使うエフェクトが動いている間だけ聞きます。")}</p>
      <Loose effect={effect} node={node} />
    </div>
  );
  return (
    <div className="hears">
      <p>{tr`${all.join("と、")}に合わせて動きます。やめるときは、設定で変えられます。`}</p>
      {needs.pc && <Meter of="pc" label={PC} />}
      {needs.mic && <MicPick />}
      <Loose effect={effect} node={node} />
    </div>
  );
}
/** 許してあっても、つながっていなければ、画面では何も動かない。気づけるように知らせる */
export function Loose({ effect, node }: { effect: Effect; node?: Node }) {
  if (!node || onScreen(effect).some((n) => n.id === node.id)) return null;
  return <p className="loose">{mainType(node) === "image" ? tr("この箱は、まだ画面につながっていません。■ から線を引いて、「画面」か、ほかの箱の ■ につないでください。") : tr("この箱は、まだ画面の絵につながっていません。● から線を引いて、ほかの箱の ● につないでください。")}</p>;
}

/** いま届いている音の大きさ。エフェクトに渡しているものと、同じ数 */
export function Meter({ of, label }: { of: keyof Sound; label: string }) {
  const { sound } = useContext(Prefs), bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let next = 0;
    const draw = () => {
      next = requestAnimationFrame(draw);
      bar.current!.style.transform = `scaleX(${sound.current?.[of][0] ?? 0})`;
    };
    draw();
    return () => cancelAnimationFrame(next);
  }, [sound, of]);
  return <span className="meter" role="img" aria-label={tr`${label}の大きさ`}><i ref={bar} /></span>;
}
/** 使うマイクを選ぶ。選んだものが動いているかを、その場で見られる */
export function MicPick() {
  const { settings, save, mics, trouble } = useContext(Prefs), [list, setList] = useState<Mic[]>([]);
  // つなぎ直したマイクも並ぶように、開くたびに調べる
  const look = () => void mics().then(setList, () => setList([]));
  useEffect(look, [mics]);
  const usual = list.find((m) => m.usual), gone = settings.mic && list.length > 0 && !list.some((m) => m.id === settings.mic);
  return (
    <div className="mic">
      <select aria-label={tr("使うマイク")} value={settings.mic ?? ""} onPointerDown={look} onChange={(e) => save({ ...settings, mic: e.target.value || null })}>
        <option value="">{tr("いつものマイク")}{usual && `（${usual.name}）`}</option>
        {list.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        {gone && <option value={settings.mic!}>{tr("前に選んだマイク（いまは、つながっていません）")}</option>}
      </select>
      <Meter of="mic" label={tr("マイクの音")} />
      {trouble?.mic ? <p className="trouble">{trouble.text}</p> : <p className="about">{tr("話すと、棒が伸びます。伸びないときは、別のマイクを選んでください。")}</p>}
    </div>
  );
}

/** 本物の音を聞いてもらう。MONITOR で見せているものが音を使うか、設定で確かめている（test）間だけ。許されていなければ、MONITOR は見本の拍子のまま。
 * making：作る画面。画面につながっていない箱にも、本物の音を届ける。hear は、本体から届いた音を受け取る関数、now は、いまの音 */
export function useHearing(backend: Backend, monitor: RefObject<MonitorHandle | null>, settings: Settings, shown: Effect[], making: boolean, test: boolean) {
  const all = shown.map((e) => hearsOf(e, making)), okPc = !!settings.hearPc, okMic = !!settings.hearMic, now = useRef<Sound | null>(null);
  const real = (okPc && all.some((h) => h.pc)) || (okMic && all.some((h) => h.mic)), pc = okPc && (test || all.some((h) => h.pc)), mic = okMic && (test || all.some((h) => h.mic)), show = useRef(real);
  show.current = real;
  useEffect(() => {
    if (!pc && !mic) return;
    now.current = QUIET;
    // 1秒ごとに言い直す（app/src/sound.rs）。小さな絵の係は、あとから動き始めることがあるので、いまの音も渡し直す
    const say = () => { backend.hearSound(pc, mic); if (show.current) monitor.current?.sound(now.current); };
    say();
    const t = setInterval(say, 1000);
    return () => {
      clearInterval(t);
      now.current = null;
      backend.hearSound(false, false);
      monitor.current?.sound(null);
    };
  }, [backend, monitor, pc, mic, real]);
  const hear = useRef((isMic: boolean, levels: Level) => {
    if (!now.current) return;
    now.current = { ...now.current, [isMic ? "mic" : "pc"]: levels };
    if (show.current) monitor.current?.sound(now.current);
  }).current;
  return { hear, now };
}
