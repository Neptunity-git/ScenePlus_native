// 使う人が作ったエフェクト：見本からコピーを作る・値を変える・しまう。
import { createContext, useCallback, useRef, useState } from "react";
import type { Effect } from "../../engine/effect";
import { starter } from "../../engine/parts";
import type { Backend, Mine } from "../backend";

/** 番号から、見本か、作ったものを探す */
export const EffectOf = createContext<(id: string) => Effect | undefined>(() => undefined);
export const isMine = (e: Effect): e is Mine => !e.id.startsWith("sample:");

/** 作った順に並ぶ番号。フォルダの名前になるので、英小文字と数字だけ（Rust の effects.rs が確かめる） */
export const newId = () => "my-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** ほかと重ならない名前（わたしの落雷 2 など）。箱の名前は、コードでも書けるように、間を空けない（波紋2） */
export function freeName(name: string, taken: string[], gap = " "): string {
  let n = 1, now = name;
  while (taken.includes(now)) now = `${name}${gap}${++n}`;
  return now;
}
/** 見本を、自分のエフェクトにする。見本と見分けられる名前を付ける */
export const copyOf = (e: Effect, taken: string[]): Mine => ({
  version: 2, id: newId(), name: freeName("わたしの" + e.name, taken), shot: e.shot ?? 0.5, show: { mode: null, seconds: null, out: null, ...e.show }, nodes: e.nodes, wires: e.wires,
});
/** 自分のエフェクトを、もう1つ作る。「落雷 2」のコピーは「落雷 3」になる */
export const twinOf = (e: Mine, taken: string[]): Mine => ({ ...e, id: newId(), name: freeName(e.name.replace(/ \d+$/, ""), [...taken, e.name.replace(/ \d+$/, "")]) });
/** 箱をつないで、初めから作る */
export const newOne = (taken: string[]): Mine => copyOf({ id: "", name: "エフェクト", ...starter() }, taken);

/** スライダーの刻み。範囲の約200分の1で、きりのよい数（0.05・0.1・2 など）にする */
export function stepOf(min: number, max: number): number {
  const s = (max - min) / 200, p = 10 ** Math.floor(Math.log10(s));
  return [1, 2, 5, 10].map((k) => k * p).reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a));
}
export function snap(min: number, max: number, v: number): number {
  if (!(max > min)) return min;
  const step = stepOf(min, max), digits = Math.max(Math.ceil(-Math.log10(step) - 1e-9), 0);
  return Number(Math.min(Math.max(Math.round(v / step) * step, min), max).toFixed(digits));
}

/** 手を止めてから、しまうまでのミリ秒 */
const CALM = 300;
export type Saving = "saved" | "waiting" | "failed";
/** 作ったものの一覧。変えると、手を止めたところで自動でしまう。保存ボタンは無い（ADR 0016 判断3） */
export function useMine(backend: Backend, first: Mine[], onSaved: (e: Mine) => void, onFail: (why: string) => void) {
  const [list, setList] = useState(first);
  const [saving, setSaving] = useState<Saving>("saved");
  const waiting = useRef<{ effect: Mine; timer: number } | null>(null);
  const told = useRef({ onSaved, onFail });
  told.current = { onSaved, onFail };

  /** まだしまっていないものを、すぐにしまう */
  const flush = useCallback(async () => {
    const w = waiting.current;
    if (!w) return;
    clearTimeout(w.timer);
    waiting.current = null;
    try {
      await backend.saveEffect(w.effect);
      if (!waiting.current) setSaving("saved");
      told.current.onSaved(w.effect);
    } catch (e) {
      waiting.current ??= { effect: w.effect, timer: 0 }; // 次に変えたときか、画面を戻るときに、もう一度試す
      setSaving("failed");
      told.current.onFail((e as Error).message);
    }
  }, [backend]);
  const keep = useCallback((effect: Mine) => {
    setList((l) => (l.some((e) => e.id === effect.id) ? l.map((e) => (e.id === effect.id ? effect : e)) : [...l, effect].sort((a, b) => (a.id < b.id ? -1 : 1))));
    if (waiting.current && waiting.current.effect.id !== effect.id) void flush(); // ほかのものの書きかけを、捨てない
    clearTimeout(waiting.current?.timer);
    waiting.current = { effect, timer: window.setTimeout(() => void flush(), CALM) };
    setSaving("waiting");
  }, [flush]);
  const remove = useCallback(async (id: string) => {
    await backend.removeEffect(id);
    setList((l) => l.filter((e) => e.id !== id));
  }, [backend]);
  return { list, saving, keep, flush, remove };
}
