// デスクトップの画面の絵を、箱に渡す（ADR 0058）。撮るのは本体（app/src/desktop.rs）で、箱の小窓（boxes.ts）へ直に届く。保存も送信もしない。
import { onScreen, stripComments, type Graph } from "./graph";

/** 画面の、いまの絵。live でなければ、本物は使わずに、見本の画面で動かす。live なのに data が無ければ、まだ届いていない。
 * data は、上下を逆にした RGBA の並び（WebGL の向き）。at は、画面に出た時刻（1970年からのミリ秒） */
export type Desktop = { t: "desktop"; live: boolean; width: number; height: number; data: ArrayBuffer | null; at: number };
/** 本物を使うが、まだ届いていない */
export const UNSEEN: Desktop = { t: "desktop", live: true, width: 1, height: 1, data: null, at: 0 };

/** 箱のコードが、画面の絵を使っているか */
export const readsDesktop = (code: string) => /\bscreenImage\b/.test(stripComments(code));
export const usesDesktop = (g: Graph & { html?: unknown }) => !g.html && onScreen(g).some((n) => readsDesktop(n.code));

/** 本体と同じメモリの、読み手。書いている途中のものを読まないように、置き場所は3つある（desktop.rs の SLOTS・HEAD） */
const SLOTS = 3, HEAD = 64;
export class Shared {
  private head: Uint32Array;
  constructor(private all: ArrayBuffer, readonly width: number, readonly height: number) {
    this.head = new Uint32Array(all, 0, 1);
  }
  /** いちばん新しいのは、何枚めか */
  get newest() {
    return this.head[0]!;
  }
  /** いちばん新しい絵を写す。old は、使い回す入れ物 */
  copy(old: ArrayBuffer | undefined): ArrayBuffer {
    const size = this.width * this.height * 4, to = old?.byteLength === size ? old : new ArrayBuffer(size);
    new Uint8Array(to).set(new Uint8Array(this.all, HEAD + (this.newest % SLOTS) * size, size));
    return to;
  }
}
