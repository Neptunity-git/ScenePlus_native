// 「戻す・やり直す」の記録。作る画面が持つ（ADR 0016 判断3）。
export type History<T> = { past: T[]; now: T; future: T[]; /** 最後に変えたところと、その時刻（ミリ秒） */ mark: string; at: number };

export const begin = <T>(now: T): History<T> => ({ past: [], now, future: [], mark: "", at: 0 });
/** 同じところ（mark）を続けて変えている間は、まとめて1回ぶんにする。スライダーを1回動かしたら、1回で戻せる */
export function change<T>(h: History<T>, now: T, mark: string, at: number): History<T> {
  const same = mark === h.mark && at - h.at < 1000;
  return { past: same ? h.past : [...h.past, h.now].slice(-200), now, future: [], mark, at };
}
export const undo = <T>(h: History<T>): History<T> =>
  h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future], mark: "", at: 0 } : h;
export const redo = <T>(h: History<T>): History<T> =>
  h.future.length ? { past: [...h.past, h.now], now: h.future[0]!, future: h.future.slice(1), mark: "", at: 0 } : h;
