// 道具箱の箱の種類。並べる順に書く。分け方は2つあり、設定で選ぶ（ADR 0056）。
import { MATERIALS, PARTS, partOf, type Cat, type Part } from "../../engine/parts";
import type { Graph } from "../../engine/graph";
import type { ToolboxView } from "../backend";
import { freeName } from "../common/effects";

/** プロフェッショナルビューの種類と、そこに入れる箱。どの箱も、どれか1つに入れる */
const PRO = {
  "pro-make": ["ジェネレーター", "生成", "image", "ripple dots shape gradation clouds rays stripes letters photo desktop camera"],
  "pro-sim": ["シミュレーション", "シム", "image", "trace pond pile cameraTrace"],
  "pro-move": ["トランスフォーム", "変形", "image", "move toKey tile kaleido"],
  "pro-warp": ["ディストーション", "ゆがみ", "image", "distort swirl shatter push"],
  "pro-post": ["ポストプロセッシング", "ポスト", "image", "glow split outline mosaic gray paint"],
  "pro-comp": ["合成・マスク", "合成", "image", "blend mask"],
  "pro-input": ["入力", "入力", "number", "key keySpot pointer wheel sound cameraMove"],
  "pro-anim": ["アニメーション", "アニメ", "number", "wave sequence counter gauge spring follow ending"],
  "pro-math": ["数値演算", "演算", "number", "calc range pick"],
  "pro-color": ["カラー", "カラー", "color", "rainbow mixColor trail nextColor"],
  "pro-code": ["カスタムコード", "コード", "own", "blank blankJs"],
} as const;
type Pro = keyof typeof PRO;
/** プロフェッショナルビューでの、箱の名前。置いたときに、この名前が付く（あとから分け方を替えても、置いた箱の名前は変わらない） */
const PRO_NAME: Record<string, string> = {
  ripple: "リップル", dots: "パーティクル", shape: "シェイプ", clouds: "フラクタルノイズ", rays: "放射ライン", stripes: "ストライプ", letters: "テキスト", photo: "イメージ", camera: "カメラ入力", desktop: "スクリーンキャプチャ", cameraTrace: "モーショントレイル", cameraMove: "モーション検出", trace: "ポインタートレイル", pile: "ウィンドウ堆積", pond: "水面シミュレーション",
  move: "トランスフォーム", toKey: "キー位置に配置", distort: "タービュランス", kaleido: "カレイドスコープ", paint: "カラーオーバーレイ", glow: "グロー", shatter: "シャッター", split: "RGBスプリット", outline: "ストロークとシャドウ", tile: "タイリング", swirl: "ツイスト", mosaic: "ピクセレート", gray: "モノクローム",
  blend: "ブレンド", mask: "マスク", push: "ディスプレイスメント", key: "キートリガー", keySpot: "キーポジション", ending: "リリース", wave: "LFO", pointer: "ポインター", sound: "オーディオレベル", pick: "ピクセルサンプラー", calc: "演算", sequence: "シーケンス", counter: "ステップカウンター", range: "レンジ", gauge: "チャージ", spring: "スプリング", follow: "スムーズフォロー",
  rainbow: "HSVカラー", mixColor: "カラーミックス", trail: "カラーランプ", nextColor: "カラーサイクル", blank: "カスタムHLSL", blankJs: "カスタムJavaScript",
};
const proParts = new Map<string, Part>();
/** 道具箱に並べる形。プロフェッショナルビューなら、専門の名前にする。もとの名前でも、さがせる */
export function named(p: Part, view: ToolboxView): Part {
  const name = view === "pro" && p.base === undefined ? PRO_NAME[p.id.replace("box:", "")] : undefined;
  if (!name) return p;
  if (!proParts.has(p.id)) proParts.set(p.id, { ...p, name, also: `${p.name} ${p.also}` });
  return proParts.get(p.id)!;
}
/** 新しく作ったものの、用意された箱の名前を、分け方に合わせる。使う人が付けた名前は変えない */
export function namedAll<G extends Graph>(g: G, view: ToolboxView): G {
  if (view !== "pro") return g;
  const taken: string[] = [];
  return { ...g, nodes: g.nodes.map((n) => {
    const p = partOf(n.base), to = p && n.name.replace(/\d+$/, "") === p.name ? named(p, view).name : n.name, name = freeName(to, taken, "");
    taken.push(name);
    return { ...n, name };
  }) };
}
/** mine：自分の箱 / stuff：初めから入っている素材 */
export type Group = Cat | Pro | "mine" | "stuff";
type Look = [name: string, short: string, color: string];
const BEGINNER: Record<Cat, Look> = {
  make: ["絵を出す", "出す", "image"], change: ["絵を変える", "変える", "image"], mix: ["絵をまぜる", "まぜる", "image"],
  number: ["数を出す・変える", "数", "number"], color: ["色を作る", "色", "color"], own: ["自分で書く", "自作", "own"],
};
export const CATS = {
  mine: ["わたしの箱", "わたし", "own"], stuff: ["素材", "素材", "image"], ...BEGINNER,
  ...Object.fromEntries(Object.entries(PRO).map(([k, [name, short, color]]) => [k, [name, short, color]])),
} as Record<Group, Look>;
export const VIEWS: Record<ToolboxView, string> = { beginner: "初心者ビュー（箱をつなぐ・絵を変える など）", pro: "プロフェッショナルビュー（ノードグラフ・ポストプロセッシング など）" };
const PROS = Object.keys(PRO) as Pro[];
/** その分け方で並べる種類 */
export const groupsOf = (view: ToolboxView): Group[] => ["mine", "stuff", ...(view === "pro" ? PROS : (Object.keys(BEGINNER) as Cat[]))];
/** 2つの分け方の、全部の種類 */
export const GROUPS = Object.keys(CATS) as Group[];
const isPro = (c: Group): c is Pro => c in PRO;
const idsIn = (c: Pro) => PRO[c][3].split(" ").map((id) => `box:${id}`);
/** 初めから入っている箱のうち、その種類のもの */
export const partsIn = (c: Group): Part[] => (c === "stuff" ? MATERIALS : isPro(c) ? idsIn(c).map((id) => partOf(id)!) : PARTS.filter((p) => p.cat === c));

/** 口の形だけから決めるときの種類（自分で書いた箱など） */
const LIKE: Record<Cat, Pro> = { make: "pro-make", change: "pro-post", mix: "pro-comp", number: "pro-math", color: "pro-color", own: "pro-code" };
/** 箱1つの種類。自分の箱は、もとにした箱と同じ種類。書き換えて、出すものが変わっていたら、口の形から決める */
export function groupOf(p: Part, view: ToolboxView): Group {
  if (view !== "pro") return p.cat;
  const base = partOf(p.base || p.id);
  return (base?.cat === p.cat && PROS.find((c) => idsIn(c).includes(base.id))) || LIKE[p.cat];
}
