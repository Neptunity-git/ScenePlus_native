// パネルとエディターから、本物の画面に出してみる（ADR 0039）。
// 出したものは画面いっぱいに広がり、出したボタンまで隠すことがある。だから、何が出たままかを覚えておき、キーで消せるようにする。
import { useCallback, useRef, useState } from "react";
import { howOf, type Effect } from "../../engine/effect";
import type { Backend } from "../backend";

/** ボタンで出すとき、押したままにする長さ（ミリ秒） */
const TAP = 450;
/** 頼んでからこの間に出たものは、ここから出したものとみなす（ミリ秒） */
const SOON = 1500;

/** 叩くことに数えないキー。組み合わせるためのキーと、音量や画面の写真のように、エフェクトを出したまま使うもの */
export const notForTap = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey">) =>
  e.ctrlKey || e.altKey || e.metaKey || /^(Control|Shift|Alt|Meta|AltGraph|Fn|CapsLock|NumLock|ScrollLock|PrintScreen|Audio|Media|Brightness)/.test(e.key);

/** 出してみたものを数え直す。消えたものは外す。続けて叩くと、消えた知らせと入れ違いになるので、頼んですぐに出たものは足し直す */
export function recount(tried: string[], before: string[], now: string[], isNew: (id: string) => boolean): string[] {
  const left = tried.filter((id) => now.includes(id) || !before.includes(id));
  return [...left, ...now.filter((id) => !before.includes(id) && !left.includes(id) && isNew(id))];
}

/** flush：書きかけのものを、先にしまう */
export function useTrying(backend: Backend, flush: () => Promise<void>, effectOf: (id: string) => Effect | undefined) {
  const [on, setOn] = useState<string[]>([]), [tried, setTried] = useState<string[]>([]);
  const latest = useRef(tried), before = useRef<string[]>([]), askedAt = useRef(new Map<string, number>()), keys = useRef(new Map<string, string[]>());
  latest.current = tried;
  // 「出す」「離す」「消す」が入れ違いにならないように、1つずつ順に頼む
  const line = useRef(Promise.resolve());
  const next = (f: () => void, first?: () => Promise<void>) => { line.current = line.current.then(first).then(f); };
  const start = (effects: string[], code: string) => {
    for (const id of effects) askedAt.current.set(id, performance.now());
    setTried((t) => [...new Set([...t, ...effects])]);
    next(() => backend.tryOut(effects, true, code), flush);
  };
  const out = tried.filter((id) => on.includes(id));
  return {
    /** 出してみて、まだ出ているもの */
    out,
    /** そのうち、もう一度叩くまで消えないもの */
    held: out.filter((id) => { const e = effectOf(id); return !!e && howOf(e, e.show).mode === "toggle"; }),
    /** ボタンから、1回叩く */
    tap(effects: string[]) {
      start(effects, "panel");
      setTimeout(() => next(() => backend.tryOut(effects, false, "panel")), TAP);
    },
    /** キーを押した・離した */
    press(effects: string[], code: string) {
      keys.current.set(code, effects);
      start(effects, code);
    },
    release(code: string) {
      const effects = keys.current.get(code);
      if (keys.current.delete(code)) next(() => backend.tryOut(effects!, false, code));
    },
    /** 出してみたものを、全部すぐに消す */
    drop() {
      const effects = latest.current;
      if (!effects.length) return;
      setTried([]);
      next(() => backend.takeDown(effects));
    },
    /** 本物の画面に、いま出ているものを聞いた */
    hear: useCallback((now: string[]) => {
      const old = before.current, soon = performance.now() - SOON;
      before.current = now;
      setOn(now);
      setTried((t) => recount(t, old, now, (id) => (askedAt.current.get(id) ?? -Infinity) > soon));
    }, []),
  };
}
