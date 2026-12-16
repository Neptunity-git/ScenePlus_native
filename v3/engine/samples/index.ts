// 初めから入っている見本5つ（ADR 0018 判断4）。コードは、使う人に見せるものなので、そのまま1ファイルずつ置く。
// 見本を足すときの決まり：白い画面の上でも見えるようにする・全画面を速く点滅させない
import type { Effect } from "../effect";
import charge from "./charge.js?raw";
import crack from "./crack.js?raw";
import fireworks from "./fireworks.js?raw";
import impact from "./impact.js?raw";
import lightning from "./lightning.js?raw";

// 番号（sample:…）は、キーの割り当ての保存に使う。あとから変えない（Rust の board.rs の初めの割り当ても、これを使う）
export const SAMPLES: Effect[] = [
  { id: "sample:fireworks", name: "打ち上げ花火", code: fireworks, shot: 0.85 },
  { id: "sample:lightning", name: "落雷", code: lightning, shot: 0.1 },
  { id: "sample:crack", name: "画面が割れる", code: crack, shot: 0.7 },
  { id: "sample:impact", name: "ドン！", code: impact, shot: 0.35 },
  { id: "sample:charge", name: "ためて放つ", code: charge, show: { mode: "hold", out: 1.3 }, shot: 1.6 },
];
