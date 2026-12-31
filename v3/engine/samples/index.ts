// 初めから入っている素材（ADR 0034）。どれも HLSL の箱1つで、つながずに、そのままキーに割り当てて叩ける（触って遊ぶものには「触った跡」、画面を変えるものには「画面を撮る」の箱がつないである。ADR 0049・0058）。
// コードは、使う人に見せるものなので、そのまま1ファイルずつ置く。
// 足すときの決まり：白い画面の上でも見えるようにする・全画面を速く点滅させない・Unity でも動く書き方にする
import type { Effect } from "../effect";
import { single, type Node, type Value } from "../graph";
import desktop from "../parts/desktop.hlsl?raw";
import pile from "../parts/pile.hlsl?raw";
import pond from "../parts/pond.hlsl?raw";
import trace from "../parts/trace.hlsl?raw";
import burning from "./burning.hlsl?raw";
import chrome from "./chrome.hlsl?raw";
import circle from "./circle.hlsl?raw";
import confetti from "./confetti.hlsl?raw";
import forge from "./forge.hlsl?raw";
import fractal from "./fractal.hlsl?raw";
import frost from "./frost.hlsl?raw";
import glass from "./glass.hlsl?raw";
import hole from "./hole.hlsl?raw";
import lake from "./lake.hlsl?raw";
import marble from "./marble.hlsl?raw";
import moss from "./moss.hlsl?raw";
import petals from "./petals.hlsl?raw";
import riso from "./riso.hlsl?raw";
import sand from "./sand.hlsl?raw";
import smash from "./smash.hlsl?raw";
import snow from "./snow.hlsl?raw";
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
/** 素材の箱。ほかの箱がつながっているものもある */
export const stuffOf = (e: Effect): Node => e.nodes.find((n) => n.base === e.id)!;
/** 前のコマを覚える箱を、素材につないだもの。values は、その箱の値。遊んでいる途中で消えないように、もう一度叩くまで出しておく */
const fed = (box: { id: string; name: string; code: string }, id: string, name: string, code: string, shot: number, values: Record<string, Value>): Effect => {
  const { nodes: [stuff, screen], wires, ...rest } = of(id, name, code, shot);
  const first = { ...stuff!, id: 3, name: box.name, base: box.id, code: box.code.replace(/\r/g, "").trimEnd(), values };
  return { ...rest, nodes: [first, { ...stuff!, x: 228 }, { ...screen!, x: 456 }], wires: [{ from: 3, out: "out", to: 1, slot: "trace" }, ...wires], show: { mode: "toggle" } };
};
const touched = (id: string, name: string, code: string, values: Record<string, Value>) => fed({ id: "box:trace", name: "触った跡", code: trace }, id, name, code, 3.6, values);
const piled = (id: string, name: string, code: string, values: Record<string, Value>) => fed({ id: "box:pile", name: "積もる", code: pile }, id, name, code, 1.8, values);
/** 触って遊ぶもの */
export const TOUCHES: Effect[] = [
  touched("frost", "霜のついた窓", frost, { size: 0.14, blur: 0.06, drip: 0.5 }),
  touched("moss", "コケの生えた石", moss, { size: 0.24, back: 18, blur: 0.3 }),
  touched("forge", "焼ける鉄板", forge, { back: 12, blur: 0.3, drip: 0.25 }),
];
/** 開いているウィンドウに積もるもの（ADR 0052） */
export const PILES: Effect[] = [
  piled("snow", "積もる雪", snow, {}),
  piled("petals", "積もる花びら", petals, { flutter: 1 }),
];
/** 素材の箱に、箱「画面を撮る」をつなぐ。素材の箱は、どんな絵でも加工できる形にしておき、画面を読むのは、箱「画面を撮る」だけにする（ADR 0058 判断1）。box は、加工の箱の名前 */
const screened = (e: Effect, box: string): Effect => {
  const stuff = stuffOf(e), y = e.nodes.length > 2 ? 292 : 0;
  const first: Node = { ...stuff, id: 4, name: "画面を撮る", base: "box:desktop", code: desktop.replace(/\r/g, "").trimEnd(), values: {}, x: 0, y };
  return { ...e, nodes: e.nodes.flatMap((n) => (n === stuff ? [first, { ...n, name: box, x: 228 }] : [n.kind === "screen" ? { ...n, x: 456 } : n])), wires: [...e.wires, { from: 4, out: "out", to: stuff.id, slot: "picture" }] };
};
/** デスクトップそのものが変わるもの（ADR 0058） */
export const SCREENS: Effect[] = [
  screened(fed({ id: "box:pond", name: "水面", code: pond }, "lake", "水になる画面", lake, 1.2, {}), "水でゆがめる"),
  { ...screened(of("hole", "ブラックホール", hole, 1.6), "ブラックホール"), show: { mode: "toggle" } },
  { ...screened(of("smash", "割れる画面", smash, 1.25), "割って落とす"), show: { mode: "once", seconds: 3.4 } },
];
export const SAMPLES: Effect[] = [...COVERS, ...CLEARS, ...TOUCHES, ...PILES, ...SCREENS];

