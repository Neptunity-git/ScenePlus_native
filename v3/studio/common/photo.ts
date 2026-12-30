// 使う人の画像（ADR 0054）：選んだファイルを、箱の値に入れる形（data: の文字）にする。
import { PHOTO, photoOf, takesPhoto, type Node } from "../../engine/graph";
import { tr } from "./tr";

/** 長いほうの辺の、いちばん多い点の数。これより大きい写真は、縮めて入れる */
const MOST = 1280;
export const isPicture = (f: File) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(f.name);

async function load(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
function draw(img: HTMLImageElement, w: number, h: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return c;
}
/** 縮めたあとの大きさ。大きさの決まっていない絵（SVG の一部）は、正方形にする。SVG は点でできていないので、大きいほうへも合わせる */
export function fitSize(w: number, h: number, free: boolean): [number, number] {
  if (!w || !h) return [MOST, MOST];
  const k = free ? MOST / Math.max(w, h) : Math.min(MOST / Math.max(w, h), 1);
  return [Math.max(Math.round(w * k), 1), Math.max(Math.round(h * k), 1)];
}
/** 描き直して入れるので、写真に付いている撮影場所などの情報は残らない。読めなければ、例外を投げる */
export async function readPhoto(file: File): Promise<string> {
  const from = URL.createObjectURL(file);
  try {
    const img = await load(from), paper = draw(img, ...fitSize(img.naturalWidth, img.naturalHeight, /svg/.test(file.type)));
    // ロゴのような平らな絵は PNG のほうがくっきりする。写真は WebP のほうがずっと小さい
    const webp = paper.toDataURL("image/webp", 0.92), png = paper.toDataURL("image/png");
    return png.length < webp.length * 1.5 ? png : webp;
  } catch {
    throw new Error(tr("この画像は読めませんでした。PNG・JPEG・WebP・GIF・SVG のどれかで試してください"));
  } finally {
    URL.revokeObjectURL(from);
  }
}
/** Unity が読める PNG にする */
export async function pngOf(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const img = await load(url), blob = await new Promise<Blob | null>((ok) => draw(img, img.naturalWidth, img.naturalHeight).toBlob(ok, "image/png"));
  if (!blob) throw new Error(tr("画像を PNG にできませんでした"));
  return new Uint8Array(await blob.arrayBuffer());
}
/** 箱を作り直しても（生成AI に全体を変えてもらったときなど）、選んであった画像を引き継ぐ。同じ名前の箱から。無ければ、前に画像が1枚だけのときは、それを使う */
export function carryPhotos(nodes: Node[], old: Node[]): Node[] {
  const had = old.flatMap((n) => { const url = photoOf(n); return url ? [{ name: n.name, url }] : []; });
  return nodes.map((n) => {
    if (!takesPhoto(n) || photoOf(n)) return n;
    const url = had.find((h) => h.name === n.name)?.url ?? (had.length === 1 ? had[0]!.url : null);
    return url ? { ...n, values: { ...n.values, [PHOTO]: url } } : n;
  });
}
