// 2枚の絵（look.mjs の出したもの）の差を、点ごとに数える。道具を書き直したとき、見た目が変わっていないかを確かめるためのもの
// 使い方：node test/compare/diff.mjs 前.png 後.png
import { chromium } from "playwright-core";
import fs from "node:fs";

const pics = process.argv.slice(2, 4).map((f) => "data:image/png;base64," + fs.readFileSync(f).toString("base64"));
const browser = await chromium.launch({ channel: "msedge" }), page = await browser.newPage();
console.log(await page.evaluate(async (pics) => {
  const [a, b] = await Promise.all(pics.map(async (src) => {
    const img = await createImageBitmap(await (await fetch(src)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
    c.drawImage(img, 0, 0);
    return c.getImageData(0, 0, img.width, img.height);
  }));
  if (a.width !== b.width || a.height !== b.height) return `大きさが違う：${a.width}×${a.height} と ${b.width}×${b.height}`;
  let most = 0, some = 0, big = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a.data[i + k] - b.data[i + k])));
    most = Math.max(most, d);
    if (d > 0) some++;
    if (d > 8) big++;
  }
  return `${a.data.length / 4}点のうち、違う点 ${some}、はっきり違う点（256段階で8より大きい）${big}、いちばん大きい差 ${most}`;
}, pics));
await browser.close();
