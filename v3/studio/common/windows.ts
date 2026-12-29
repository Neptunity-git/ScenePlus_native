// 見本のウィンドウの絵。本物のウィンドウが無い所（一覧の絵）で、何の上に積もっているのかが分かるように描く。
import { DEMO } from "../../engine/windows";

/** 小さな絵の後ろに、見本のウィンドウを描く */
export async function behind(png: ArrayBuffer): Promise<ArrayBuffer> {
  const front = await createImageBitmap(new Blob([png], { type: "image/png" })), { width: w, height: h } = front, paper = new OffscreenCanvas(w, h), pen = paper.getContext("2d")!;
  for (const [l, t, r, b] of [...DEMO].reverse()) {
    pen.beginPath();
    pen.roundRect(l * w, t * h, (r - l) * w, (b - t) * h, 4);
    pen.fillStyle = "#1b2433";
    pen.fill();
    pen.save();
    pen.clip();
    pen.fillStyle = "#33415a";
    pen.fillRect(l * w, t * h, (r - l) * w, h * 0.05);
    pen.restore();
    pen.strokeStyle = "#5b6b80";
    pen.stroke();
  }
  pen.drawImage(front, 0, 0);
  front.close();
  return (await paper.convertToBlob({ type: "image/png" })).arrayBuffer();
}
