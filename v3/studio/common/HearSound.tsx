// 音を使うエフェクト（ADR 0055）：聞いてよいかをたずねるところと、本物の音を MONITOR に届けるところ。
import { useContext, useEffect, useRef, type RefObject } from "react";
import type { Effect } from "../../engine/effect";
import { hearsOf, QUIET, type Level, type Sound } from "../../engine/sound";
import type { Backend, Settings } from "../backend";
import type { MonitorHandle } from "./Monitor";
import { Prefs } from "./prefs";

const PC = "PC で鳴っている音", MIC = "マイクの音";
/** 音を使うエフェクトなら、許しているか・何に使うかを出す */
export function HearSound({ effect }: { effect: Effect }) {
  const { settings, save } = useContext(Prefs), needs = hearsOf(effect);
  const all = [...(needs.pc ? [PC] : []), ...(needs.mic ? [MIC] : [])], lacks = [...(needs.pc && !settings.hearPc ? [PC] : []), ...(needs.mic && !settings.hearMic ? [MIC] : [])];
  if (!all.length) return null;
  if (!lacks.length) return <p className="hears">{all.join("と、")}に合わせて動きます。やめるときは、設定で変えられます。</p>;
  return (
    <div className="hears off">
      <p>{lacks.join("と、")}に合わせて動くエフェクトです。いまは、見本の拍子で動かしています。</p>
      <button className="yellow" onClick={() => save({ ...settings, hearPc: settings.hearPc || needs.pc, hearMic: settings.hearMic || needs.mic })}>{lacks.join("と、")}を使ってよい</button>
      <p className="about">使うのは、大きさ・低い音・高い音の3つの数だけです。録音も、送信もしません。音を使うエフェクトが動いている間だけ聞きます。</p>
    </div>
  );
}

/** MONITOR で見せているものが音を使い、許されていれば、本物の音を届ける。許されていなければ、見本の拍子のまま。戻り値は、本体から届いた音を受け取る関数 */
export function useHearing(backend: Backend, monitor: RefObject<MonitorHandle | null>, settings: Settings, shown: Effect[]) {
  const all = shown.map(hearsOf), pc = !!settings.hearPc && all.some((h) => h.pc), mic = !!settings.hearMic && all.some((h) => h.mic), now = useRef<Sound | null>(null);
  useEffect(() => {
    if (!pc && !mic) return;
    now.current = QUIET;
    // 1秒ごとに言い直す（app/src/sound.rs）。小さな絵の係は、あとから動き始めることがあるので、いまの音も渡し直す
    const say = () => { backend.hearSound(pc, mic); monitor.current?.sound(now.current); };
    say();
    const t = setInterval(say, 1000);
    return () => {
      clearInterval(t);
      now.current = null;
      backend.hearSound(false, false);
      monitor.current?.sound(null);
    };
  }, [backend, monitor, pc, mic]);
  return useRef((isMic: boolean, levels: Level) => {
    if (!now.current) return;
    now.current = { ...now.current, [isMic ? "mic" : "pc"]: levels };
    monitor.current?.sound(now.current);
  }).current;
}
