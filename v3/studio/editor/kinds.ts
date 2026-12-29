// 道具箱の箱の種類。並べる順に書く。分け方は2つあり、設定で選ぶ（ADR 0056）。
import { MATERIALS, PARTS, partOf, type Cat, type Part } from "../../engine/parts";
import type { ToolboxView } from "../backend";

/** プロフェッショナルビューの種類と、そこに入れる箱。どの箱も、どれか1つに入れる */
const PRO = {
  "pro-make": ["ジェネレーター", "生成", "image", "ripple dots shape gradation clouds rays stripes letters photo"],
  "pro-sim": ["シミュレーション", "シム", "image", "trace pile"],
  "pro-move": ["トランスフォーム", "変形", "image", "move toKey tile kaleido"],
  "pro-warp": ["ディストーション", "ゆがみ", "image", "distort swirl shatter push"],
  "pro-post": ["ポストプロセッシング", "ポスト", "image", "glow split outline mosaic gray paint"],
  "pro-comp": ["合成・マスク", "合成", "image", "blend mask"],
  "pro-input": ["入力", "入力", "number", "key keySpot pointer wheel sound"],
  "pro-anim": ["アニメーション", "アニメ", "number", "wave sequence counter gauge spring follow ending"],
  "pro-math": ["数値演算", "演算", "number", "calc range pick"],
  "pro-color": ["カラー", "カラー", "color", "rainbow mixColor trail nextColor"],
  "pro-code": ["カスタムコード", "コード", "own", "blank blankJs"],
} as const;
type Pro = keyof typeof PRO;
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
export const VIEWS: Record<ToolboxView, string> = { beginner: "初心者ビュー（絵を出す・絵を変える など）", pro: "プロフェッショナルビュー（ジェネレーター・ポストプロセッシング など）" };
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
