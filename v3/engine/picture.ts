// 使う人の画像（ADR 0054）を、JavaScript の箱が ctx.drawImage で描ける絵にする。Worker の中でだけ使う。
import { photoOf, takesPhoto, type Node } from "./graph";
import { SAMPLE_PHOTO } from "./photo";

/** data: の文字を、絵として読む */
export const bitmapOf = (url: string, how?: ImageBitmapOptions) => {
  const [, type, data] = /^data:([^;,]+);base64,(.*)$/.exec(url)!;
  return createImageBitmap(new Blob([Uint8Array.from(atob(data!), (c) => c.charCodeAt(0))], { type }), how);
};

/** 覚えておく画像の数。超えたら、しばらく（ミリ秒）使っていないものから片付ける */
const KEEP = 12, UNUSED = 3000;
type Picture = { image: ImageBitmap | OffscreenCanvas | null; ready: Promise<void>; used: number };
const known = new Map<string, Picture>();

/** 箱が受け取る画像。まだ選んでいなければ、見本。画像を使わない箱なら undefined。
 * image は、読み終わる（ready）まで null。大きさの分からないまま描かせると、箱が、まちがった大きさで切り分けて覚えてしまう */
export function pictureOf(n: Node): Picture | undefined {
  if (n.kind !== "js" || !takesPhoto(n)) return undefined;
  const url = photoOf(n) ?? SAMPLE_PHOTO, now = performance.now(), old = known.get(url);
  if (old) {
    old.used = now;
    return old;
  }
  for (const [key, p] of known) {
    if (known.size < KEEP) break;
    if (!p.image || now - p.used < UNUSED) continue;
    if ("close" in p.image) p.image.close();
    known.delete(key);
  }
  const made: Picture = { image: null, ready: Promise.resolve(), used: now };
  known.set(url, made);
  // 壊れた画像は、透明な1点にする
  made.ready = (async () => bitmapOf(url))().then((b) => { made.image = b; }, () => { made.image = new OffscreenCanvas(1, 1); made.image.getContext("2d"); });
  return made;
}
