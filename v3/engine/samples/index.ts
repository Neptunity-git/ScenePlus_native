// 初めから入っている素材（ADR 0034）。どれも HLSL の箱1つで、つながずに、そのままキーに割り当てて叩ける。
// コードは、使う人に見せるものなので、そのまま1ファイルずつ置く。
// 足すときの決まり：白い画面の上でも見えるようにする・全画面を速く点滅させない・Unity でも動く書き方にする
import type { Effect } from "../effect";
import { single } from "../graph";
import burning from "./burning.hlsl?raw";
import chrome from "./chrome.hlsl?raw";
import circle from "./circle.hlsl?raw";
import confetti from "./confetti.hlsl?raw";
import fractal from "./fractal.hlsl?raw";
import glass from "./glass.hlsl?raw";
import marble from "./marble.hlsl?raw";
import riso from "./riso.hlsl?raw";
import sand from "./sand.hlsl?raw";
import thunder from "./thunder.hlsl?raw";
import tube from "./tube.hlsl?raw";
import water from "./water.hlsl?raw";

// 番号（sample:…）は、キーの割り当ての保存に使う。あとから変えない（Rust の board.rs の初めの割り当ても、これを使う）
/** 素材の消え方は、どれも同じ。画面をおおうものが、出たままにならないようにする */
const of = (id: string, name: string, code: string, shot: number): Effect => ({ id: "sample:" + id, name, ...single(name, code.replace(/\r/g, "").trimEnd(), "sample:" + id, "hlsl"), show: { mode: "once", seconds: 4 }, shot });
/** 画面をおおうもの */
export const COVERS: Effect[] = [
  of("chrome", "溶けた金属", chrome, 2.4),
  of("marble", "墨流し", marble, 3),
  of("sand", "歌う砂", sand, 2.6),
  of("fractal", "折り紙の回廊", fractal, 2.2),
  of("riso", "三色刷り", riso, 2),
  of("water", "水底の光", water, 3),
  of("circle", "魔法陣", circle, 2.6),
  of("tube", "ブラウン管", tube, 2.2),
];
/** うしろの画面が見えるもの */
export const CLEARS: Effect[] = [
  of("thunder", "稲妻", thunder, 0.3),
  of("burning", "燃えるふち", burning, 1.6),
  of("glass", "ひび割れ", glass, 0.6),
  of("confetti", "紙吹雪", confetti, 0.7),
];
export const SAMPLES: Effect[] = [...COVERS, ...CLEARS];
