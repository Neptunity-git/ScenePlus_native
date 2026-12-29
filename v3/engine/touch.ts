// 触り方（ADR 0049・0050）。触る人がいない所（一覧の絵・連番画像）では、お手本の指が、いつも同じ道を1回なぞる。
import type { At } from "./messages";

/** 0：触っていない / 1：なぞっている / 2：左ボタンを押している / 3：右ボタン / 4：ホイール（真ん中のボタン） */
export type Touch = 0 | 1 | 2 | 3 | 4;
/** wheel：回した目盛りの数。上へ回すと増える */
export type Hand = { mouse: At; touch: Touch; wheel: number };

const START = 1, LONG = 1.8;
/** お手本の指の、time 秒の場所。初めの1秒は、触る前の見た目を見せる */
export function guide(time: number): Hand {
  const k = (time - START) / LONG;
  if (k < 0 || k > 1) return { mouse: [0.5, 0.5], touch: 0, wheel: 0 };
  return { mouse: [0.5 + 0.5 * (-0.64 + 1.06 * k), 0.5 - 0.5 * (0.15 + 0.45 * Math.sin(k * 9))], touch: 1, wheel: 0 };
}

/** ホイールは、上へも下へも、この目盛りまで。回しすぎても、すぐに戻せるように */
export const TURNS = 10;
/** 押したら、少なくともこれだけ（ミリ秒）は押し続けたことにする。タッチパッドの軽いタップでも、1コマの間に離しても、しっかり届く */
const PRESS = 100;
/** 右ボタンを離したあと、これだけ動かすまでは、なぞったことにしない（1 で画面の幅か高さ）。戻した所に、すぐまた跡が付かないように */
const AWAY = 0.02;
/** 知らせを受け取って、コマごとのマウスの様子にする。書き出した HTML では、page/run.js が同じことをする */
export class Mouse {
  private hand: Hand = { mouse: [0.5, 0.5], touch: 0, wheel: 0 };
  private pressed: Touch = 0;
  private pressedAt = -Infinity;
  /** 右ボタンを離した場所 */
  private rest: At | null = null;
  private goal = 0;
  private seen = 0;
  /** エフェクトが出たとき。置いてあっただけのマウスは、動かすまで、触ったことにしない */
  restart(mouse: At, now: number) {
    this.hand = { mouse, touch: 0, wheel: 0 };
    [this.pressedAt, this.rest, this.goal, this.seen] = [-Infinity, null, 0, now];
  }
  /** 場所だけを替える（叩いたとき） */
  move(mouse: At) {
    this.hand.mouse = mouse;
  }
  /** wheel は、前の知らせから回した目盛り */
  hear({ mouse, touch, wheel }: Hand, now: number) {
    const was = this.hand.touch;
    if (touch > 1 && touch !== was) [this.pressed, this.pressedAt] = [touch, now];
    if (touch > 1) this.rest = null;
    else if (was === 3) this.rest = mouse;
    else if (this.rest && Math.hypot(mouse[0] - this.rest[0], mouse[1] - this.rest[1]) > AWAY) this.rest = null;
    this.goal = Math.min(Math.max(this.goal + wheel, -TURNS), TURNS);
    this.hand = { ...this.hand, mouse, touch };
  }
  /** いまの様子。ホイールは、1目盛りずつ飛ばずに、なめらかに追いつく */
  at(now: number): Hand {
    const { mouse, touch } = this.hand;
    this.hand.wheel += (this.goal - this.hand.wheel) * (1 - Math.exp(-Math.max(now - this.seen, 0) * 0.014));
    this.seen = now;
    return { mouse, touch: now - this.pressedAt < PRESS ? this.pressed : touch === 1 && this.rest ? 0 : touch, wheel: this.hand.wheel };
  }
}
