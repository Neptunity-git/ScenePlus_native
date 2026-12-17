// 初めから入っている見本5つ（ADR 0018 判断4）。コードは、使う人に見せるものなので、そのまま1ファイルずつ置く。
// 見本を足すときの決まり：白い画面の上でも見えるようにする・全画面を速く点滅させない
import type { Effect } from "../effect";
import { single } from "../graph";
import charge from "./charge.js?raw";
import crack from "./crack.js?raw";
import fireworks from "./fireworks.js?raw";
import impact from "./impact.js?raw";
import lightning from "./lightning.js?raw";

// 番号（sample:…）は、キーの割り当ての保存に使う。あとから変えない（Rust の board.rs の初めの割り当ても、これを使う）
const of = (id: string, name: string, code: string, more: Partial<Effect>): Effect => ({ id, name, ...single(name, code.replace(/\r/g, "").trimEnd(), id), ...more });
export const SAMPLES: Effect[] = [
  of("sample:fireworks", "打ち上げ花火", fireworks, { shot: 0.85 }),
  of("sample:lightning", "落雷", lightning, { shot: 0.1 }),
  of("sample:crack", "画面が割れる", crack, { shot: 0.7 }),
  of("sample:impact", "ドン！", impact, { shot: 0.35 }),
  of("sample:charge", "ためて放つ", charge, { show: { mode: "hold", out: 1.3 }, shot: 1.6 }),
];
