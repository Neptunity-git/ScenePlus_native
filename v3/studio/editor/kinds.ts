// 道具箱の箱の種類。並べる順に書く。
import { MATERIALS, PARTS, type Cat, type Part } from "../../engine/parts";

/** mine：自分の箱 / stuff：初めから入っている素材 */
export type Group = Cat | "mine" | "stuff";
export const CATS: Record<Group, [name: string, short: string, color: string]> = {
  mine: ["わたしの箱", "わたし", "own"], stuff: ["素材", "素材", "image"],
  make: ["絵を出す", "出す", "image"], change: ["絵を変える", "変える", "image"], mix: ["絵をまぜる", "まぜる", "image"],
  number: ["数を出す・変える", "数", "number"], color: ["色を作る", "色", "color"], own: ["自分で書く", "自作", "own"],
};
export const GROUPS = Object.keys(CATS) as Group[];
/** 初めから入っている箱のうち、その種類のもの */
export const partsIn = (c: Group): Part[] => (c === "stuff" ? MATERIALS : PARTS.filter((p) => p.cat === c));
