// 触り方（ADR 0049）。触る人がいない所（一覧の絵・連番画像）では、お手本の指が、いつも同じ道を1回なぞる。
import type { At } from "./messages";

/** 0：触っていない / 1：なぞっている / 2：押している */
export type Touch = 0 | 1 | 2;
export type Hand = { mouse: At; touch: Touch };

const START = 1, LONG = 1.8;
/** お手本の指の、time 秒の場所。初めの1秒は、触る前の見た目を見せる */
export function guide(time: number): Hand {
  const k = (time - START) / LONG;
  if (k < 0 || k > 1) return { mouse: [0.5, 0.5], touch: 0 };
  return { mouse: [0.5 + 0.5 * (-0.64 + 1.06 * k), 0.5 - 0.5 * (0.15 + 0.45 * Math.sin(k * 9))], touch: 1 };
}
