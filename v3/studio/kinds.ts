// 道具箱の箱の種類。並べる順に書く。
import type { Cat } from "../engine/parts";

export type Group = Cat | "mine";
export const CATS: Record<Group, [name: string, short: string, color: string]> = {
  mine: ["わたしの箱", "わたし", "own"],
  make: ["絵を出す", "出す", "image"], change: ["絵を変える", "変える", "image"], mix: ["絵をまぜる", "まぜる", "image"],
  number: ["数を出す・変える", "数", "number"], color: ["色を作る", "色", "color"], own: ["自分で書く", "自作", "own"],
};
export const GROUPS = Object.keys(CATS) as Group[];
