// HTML をまるごと頼む文（studio/ask/html/ask.md）を、AI の答えで確かめる
// 使い方：node test/compare/html.mjs prompts → test/out/html/<お題>.txt を AI に答えさせ、同じ所に <お題>.answer.txt として置く
//       → npm run web && node test/compare/html.mjs → 叩いてから 0.1・0.5・1.2・2.4 秒の絵を並べた <お題>.png ができる（黒い所は、うしろが透ける所）
import { chromium } from "playwright-core";
import { preview } from "vite";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const V3 = fileURLToPath(new URL("../../", import.meta.url)), OUT = V3 + "test/out/html/";
const topics = { cubes: "3Dの立方体がたくさん、画面の下から飛び出して、くるくる回りながら落ちていく", neon: "ネオンの看板みたいな文字で「WELCOME」と出て、ジジッとちらついてから光る。音も", dragon: "和風の墨絵の龍が、画面を横切って泳いでいく" };
fs.mkdirSync(OUT, { recursive: true });
if (process.argv[2] === "prompts") {
  const ask = fs.readFileSync(V3 + "studio/ask/html/ask.md", "utf8").replace(/\r/g, "").replace("{{END}}", /const END_ONCE = \(sec: number\) => `((?:[^`\\]|\\.)*)`/.exec(fs.readFileSync(V3 + "studio/ask/html.ts", "utf8"))[1].replace("${sec}", "3").replaceAll("\\`", "`"));
  for (const [k, wish] of Object.entries(topics)) fs.writeFileSync(`${OUT}${k}.txt`, `${ask}\n## お願い\n${wish}\n`);
  console.log("ok", ask.length);
  process.exit(0);
}
const server = await preview({ root: V3, configFile: false, logLevel: "warn", preview: { port: 4191, strictPort: true, host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "msedge", args: ["--disable-features=IsolateSandboxedIframes", "--autoplay-policy=no-user-gesture-required"] });
await Promise.all(Object.keys(topics).filter((k) => fs.existsSync(`${OUT}${k}.answer.txt`)).map(async (k) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto("http://127.0.0.1:4191/");
  await page.getByRole("button", { name: "AI に作ってもらう" }).click();
  await page.getByRole("button", { name: "HTML をまるごと" }).click();
  await page.getByLabel("返ってきた答え").fill(fs.readFileSync(`${OUT}${k}.answer.txt`, "utf8"));
  const found = await page.locator(".found").innerText();
  await page.getByRole("button", { name: "この HTML を使う" }).click();
  await page.locator(".htmlpanel").waitFor();
  await page.waitForTimeout(6000);
  await page.getByLabel("出し方", { exact: true }).selectOption("hold"); // 自分で叩くまで、出さない
  await page.waitForTimeout(3000);
  const view = page.locator(".monitor .view"), shots = [];
  await page.locator(".makebar").click({ position: { x: 700, y: 5 } });
  await page.keyboard.down("KeyG");
  const from = Date.now();
  for (const at of [100, 500, 1200, 2400]) { await page.waitForTimeout(Math.max(from + at - Date.now(), 0)); shots.push([Date.now() - from, (await view.screenshot()).toString("base64")]); }
  await page.keyboard.up("KeyG");
  const sheet = await browser.newPage({ viewport: { width: 1280, height: 740 } });
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#333;color:#fff;font:14px sans-serif">${shots.map(([t, s]) => `<div>${t}ms<img src="data:image/png;base64,${s}" style="width:100%;display:block"></div>`).join("")}`);
  await sheet.screenshot({ path: `${OUT}${k}.png` });
  console.log(`───── ${k}\n${found}\n${await page.locator(".htmlpanel").innerText()}`);
}));
await browser.close();
await server.close();
process.exit(0);
