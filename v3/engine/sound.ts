// PC で鳴っている音と、マイクの音を、箱に渡す形にする（ADR 0055）。受け取るのは、大きさなどの数だけ。計算だけで、描かない。
import { boxOf, onScreen, stripComments, valueOf, type Graph, type Node } from "./graph";

/** 大きさ・低い音・高い音。どれも 0〜1 */
export type Level = [loud: number, low: number, high: number];
export type Sound = { /** PC で鳴っている音 */ pc: Level; mic: Level };
/** 何も鳴っていない */
export const QUIET: Sound = { pc: [0, 0, 0], mic: [0, 0, 0] };

const part = (v: number) => v - Math.floor(v);
/** 本物の音を聞いていない所（一覧の絵・許す前の MONITOR・連番画像・書き出した HTML）で使う、見本の拍子。1秒に2回、低い音が鳴り、その間に高い音が鳴る。page/sound.js と同じ計算 */
export function demoSound(time: number): Sound {
  const low = Math.exp(-part(time * 2) * 6), high = 0.8 * Math.exp(-part(time * 2 + 0.5) * 9), level: Level = [0.25 + 0.75 * Math.max(low, high * 0.6), low, high];
  return { pc: level, mic: level };
}

/** 箱のコードが、音を使っているか */
export const readsSound = (code: string) => /\bsound(Pc|Mic)\b/.test(stripComments(code));
/** 箱1つが聞かせてほしい音。箱に「mic」という値があって、線がつながっていなければ、0 なら PC の音だけ、1 ならマイクだけ */
export type Hears = { pc: boolean; mic: boolean };
export function hearsOfBox(g: Graph, n: Node): Hears {
  const code = stripComments(n.code), pick = boxOf(n).inputs.find((a) => a.name === "mic" && a.type === "number"), fixed = pick && !g.wires.some((w) => w.to === n.id && w.slot === "mic") ? Number(valueOf(n, pick)) : null;
  return { pc: /\bsoundPc\b/.test(code) && !(fixed !== null && fixed >= 1), mic: /\bsoundMic\b/.test(code) && !(fixed !== null && fixed <= 0) };
}
/** エフェクトが聞かせてほしい音。all：画面につながっていない箱も数える（作る画面では、箱ごとの絵にも、本物の音を出すため） */
export function hearsOf(g: Graph & { html?: unknown }, all = false): Hears {
  const boxes = g.html ? [] : (all ? g.nodes : onScreen(g)).map((n) => hearsOfBox(g, n));
  return { pc: boxes.some((h) => h.pc), mic: boxes.some((h) => h.mic) };
}
export const usesSound = (g: Graph & { html?: unknown }) => { const h = hearsOf(g); return h.pc || h.mic; };
/** JavaScript の箱に渡す形 */
export const named = ([loud, low, high]: Level) => ({ loud, low, high });
