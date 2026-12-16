// 出番：叩かれて出てから、消えるまで（ADR 0012 判断1）。時刻はすべてミリ秒。
import type { How } from "./effect";

/** アプリが薄くして消すときの秒 */
export const FADE = 0.4;
/** 終わり始めてから close() を待つ、いちばん長い秒 */
const LONGEST = 10;
/** 同時に出せる数を超えて、すぐ消すときの秒 */
const HURRY = 0.2;

export class Turn {
  private startAt: number | null = null;
  private lastAt = 0;
  private endAt: number | null = null;
  private hurryAt: number | null = null;
  constructor(private how: How) {}

  /** 叩いた。消えていて、いま始まったなら true */
  press(now: number): boolean {
    const first = this.startAt === null;
    if (first) [this.startAt, this.endAt] = [now, null];
    else if (this.how.mode === "toggle" && this.endAt === null) this.endAt = now;
    else this.endAt = null; // 終わりかけでも、叩けば続く
    this.hurryAt = null;
    this.lastAt = now;
    return first;
  }
  /** 離した */
  release(now: number) {
    if (this.how.mode === "hold" && this.startAt !== null) this.endAt ??= now;
  }
  /** すぐに消える。エフェクトが close() を呼んだときも、これ */
  stop() {
    this.startAt = null;
  }
  /** 終わりの演出を待たずに、急いで薄くして消す */
  hurry(now: number) {
    if (this.startAt !== null) this.hurryAt ??= now;
  }
  /** 毎コマ呼ぶ。消えていれば null */
  tick(now: number): { time: number; keyTime: number; endTime: number; opacity: number } | null {
    if (this.startAt === null) return null;
    const { mode, seconds, usesEnd, usesClose, outSeconds } = this.how;
    if (mode === "once" && now - this.lastAt >= seconds * 1000) this.endAt ??= now;
    const endTime = this.endAt === null ? 0 : Math.max((now - this.endAt) / 1000, 0);
    // endTime を使うエフェクトは、自分で終わりの演出をする。それが済むまで、薄くするのを待つ
    const wait = !usesEnd ? 0 : usesClose ? LONGEST : outSeconds;
    let opacity = Math.min(1, 1 - (endTime - wait) / FADE);
    if (this.hurryAt !== null) opacity = Math.min(opacity, 1 - (now - this.hurryAt) / 1000 / HURRY);
    if (opacity <= 0) {
      this.startAt = null;
      return null;
    }
    return { time: (now - this.startAt) / 1000, keyTime: (now - this.lastAt) / 1000, endTime, opacity };
  }
}
