// 割り当ての変え方。どれも、元のものは書き換えず、新しいものを返す（元に戻すときは、前のものをそのまま使う）。
import type { Board, KeySet } from "../backend";

export const setNow = (b: Board): KeySet => b.sets[b.now]!;
export const effectsOn = (b: Board, code: string): string[] => setNow(b).keys[code] ?? [];
/** そのエフェクトが出るキー。order は、キーボードに並んでいる順 */
export const keysOf = (b: Board, id: string, order: string[]) => order.filter((code) => effectsOn(b, code).includes(id));

const change = (b: Board, part: Partial<KeySet>): Board => ({ ...b, sets: b.sets.map((s, i) => (i === b.now ? { ...s, ...part } : s)) });
export function assign(b: Board, code: string, ids: string[]): Board {
  const { [code]: _, ...rest } = setNow(b).keys;
  return change(b, { keys: ids.length ? { ...rest, [code]: [...new Set(ids)] } : rest });
}
/** 重ねる。あとから重ねたものほど、手前に出る。もう入っているものは、そのまま */
export const stack = (b: Board, code: string, id: string) => (effectsOn(b, code).includes(id) ? b : assign(b, code, [...effectsOn(b, code), id]));
/** 見せるときの順（手前のものから）。保存する順は、その逆（出す順。あとのものほど手前） */
export const layersOn = (b: Board, code: string) => [...effectsOn(b, code)].reverse();
export const setLayers = (b: Board, code: string, layers: string[]) => assign(b, code, [...layers].reverse());
/** 2つのキーの中身を入れ替える */
export const swap = (b: Board, from: string, to: string) => assign(assign(b, to, effectsOn(b, from)), from, effectsOn(b, to));
/** そのキーの中の1つを、別のものに替える。重なりの順は変わらない */
export const replace = (b: Board, code: string, from: string, to: string) => assign(b, code, effectsOn(b, code).map((id) => (id === from ? to : id)));
/** 消したエフェクトを、全部のセットのキーから外す */
export const forget = (b: Board, id: string): Board => ({
  ...b,
  sets: b.sets.map((s) => ({ ...s, keys: Object.fromEntries(Object.entries(s.keys).map(([k, ids]) => [k, ids.filter((x) => x !== id)] as const).filter(([, ids]) => ids.length)) })),
});
/** もう無いエフェクトを、全部のセットのキーから外す。無ければ、そのまま返す */
export function known(b: Board, ids: ReadonlySet<string>): Board {
  const gone = new Set(b.sets.flatMap((s) => Object.values(s.keys).flat()).filter((id) => !ids.has(id)));
  return [...gone].reduce(forget, b);
}
export const clearKeys = (b: Board) => change(b, { keys: {} });
export const rename = (b: Board, name: string) => (name.trim() ? change(b, { name: name.trim().slice(0, 40) }) : b);
export const goSet = (b: Board, i: number): Board => ({ ...b, now: Math.min(Math.max(i, 0), b.sets.length - 1) });
export function addSet(b: Board): Board {
  let n = b.sets.length + 1;
  while (b.sets.some((s) => s.name === `セット ${n}`)) n++;
  return { ...b, now: b.sets.length, sets: [...b.sets, { name: `セット ${n}`, keys: {} }] };
}
/** いまのセットを消す。最後の1つは消せない */
export function dropSet(b: Board): Board {
  if (b.sets.length < 2) return b;
  const sets = b.sets.filter((_, i) => i !== b.now);
  return { ...b, sets, now: Math.min(b.now, sets.length - 1) };
}
