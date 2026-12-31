// 新しい箱1つを頼む文（studio/ask/box/）を、AI の答えで確かめる（ADR 0038）
// 使い方：node test/compare/box.mjs prompts → test/out/box/<お題>.txt を AI に答えさせ、同じ所に <お題>.answer.txt として置く
//       → npm run web && node test/compare/box.mjs [お題 …] → アプリの画面で貼って置き、つないで叩いた <お題>.png ができる
//         絵：0.1・0.5・1.2・2.4 秒の MONITOR / 数・色：「波紋」の広がり・色につないだ MONITOR と、箱の上のグラフ
import { createServer, preview } from "vite";
import { edge } from "../edge.mjs";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const V3 = fileURLToPath(new URL("../../", import.meta.url)), OUT = V3 + "test/out/box/";
const topics = {
  flower: ["image", "咲く花"], fire: ["image", "炎"], slime: ["image", "ぷるぷるのスライム"], text: ["image", "「おめでとう」の文字が、1文字ずつはずんで出てくる"], water: ["image", "水の中にいるみたいに、絵をゆらす"], heart: ["image", "どきどきするハート"], ghost: ["image", "おばけ"],
  cat: ["image", "ウィンドウの上を歩くネコ"], grass: ["image", "ウィンドウの上に生える草"], balls: ["image", "ウィンドウにはねかえる、色とりどりのボール"],
  shatter: ["image", "写真が、かけらになって飛んできて、集まる"], shine: ["image", "ロゴの上を、光がなでるように走る"], card: ["image", "イラストが、カードみたいにくるっとめくれて出てくる"],
  bounce: ["number", "ボールがはずむ感じ"], gauge: ["number", "連打するとたまって、放っておくと減る"], dusk: ["color", "夕焼けから夜になる色"], neon: ["color", "叩くたびに変わる、ネオンみたいな色"],
};
fs.mkdirSync(OUT, { recursive: true });
if (process.argv[2] === "prompts") {
  const server = await createServer({ root: V3, configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  const { askNewBox } = await server.ssrLoadModule("/studio/ask/newbox.ts");
  for (const [k, [type, wish]] of Object.entries(topics)) { const s = askNewBox(wish, type); fs.writeFileSync(`${OUT}${k}.txt`, s); console.log(k, s.length); }
  await server.close();
  process.exit(0);
}
const only = process.argv.slice(2), ids = Object.keys(topics).filter((k) => fs.existsSync(`${OUT}${k}.answer.txt`) && (!only.length || only.includes(k)));
const server = await preview({ root: V3, configFile: false, logLevel: "warn", preview: { port: 4192, strictPort: true, host: "127.0.0.1" } });
const browser = await edge();
// お題ごとに別のページで、同時に動かす
await Promise.all(ids.map(async (k) => {
  const [type] = topics[k], page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), open = (name) => page.getByRole("button", { name, exact: true }).click();
  await page.goto("http://127.0.0.1:4192/");
  await open("＋ 箱をつないで、新しく作る");
  await open("AI に箱を作ってもらう");
  await open({ image: "絵を出す箱", number: "数を出す箱", color: "色を出す箱" }[type]);
  await page.getByLabel("返ってきた答え").fill(fs.readFileSync(`${OUT}${k}.answer.txt`, "utf8"));
  await page.waitForTimeout(1500);
  const found = await page.locator(".found").innerText();
  const use = page.getByRole("button", { name: "この箱を置く" });
  if (await use.isDisabled()) return console.log(`───── ${k}\n${found}`);
  await use.click();
  await page.locator(".ask").waitFor({ state: "detached" });
  await page.waitForTimeout(600);
  const made = page.locator(".node.chosen, .node.picked, .node").last(), port = (n, dir, i = 0) => n.locator(`.port.${dir} .shape`).nth(i), node = (name) => page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp(`^${name}$`) }) });
  const pull = async (from, to) => {
    const [a, b] = [await from.boundingBox(), await to.boundingBox()];
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 - 20, b.y + b.height / 2, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await page.mouse.up();
    await page.waitForTimeout(150);
  };
  if (type === "image") {
    // 届いた絵を変える箱なら、波紋を通す
    if (await made.locator(".port.in", { hasText: "絵" }).count()) await pull(port(node("波紋"), "out"), port(made, "in"));
    await pull(port(made, "out"), port(node("画面"), "in"));
  } else await pull(port(made, "out"), node("波紋").locator(".port.in", { hasText: type === "color" ? /^色/ : /^広がり/ }).locator(".shape"));
  await page.locator(".node .head", { hasText: "画面" }).click();
  await page.getByLabel("出し方", { exact: true }).selectOption("hold"); // 自分で叩くまで、出さない
  await page.waitForTimeout(1500);
  const view = page.locator(".monitor .view"), shots = [];
  await page.keyboard.down("KeyG");
  const from = Date.now();
  for (const at of [100, 500, 1200, 2400]) { await page.waitForTimeout(Math.max(from + at - Date.now(), 0)); shots.push([Date.now() - from, (await view.screenshot()).toString("base64")]); }
  const board = (await page.locator(".board").screenshot()).toString("base64"), bad = await page.locator(".trouble").allInnerTexts();
  await page.keyboard.up("KeyG");
  const sheet = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#333;color:#fff;font:14px sans-serif">${shots.map(([t, s]) => `<div>${t}ms<img src="data:image/png;base64,${s}" style="width:100%;display:block"></div>`).join("")}<img src="data:image/png;base64,${board}" style="grid-column:1/-1;width:62%">`);
  await sheet.screenshot({ path: `${OUT}${k}.png` });
  console.log(`───── ${k}\n${found}${bad.length ? `\nまちがい：${bad.join(" / ")}` : ""}`);
}));
await browser.close();
await server.close();
