// 箱を組み合わせた作品を頼む文（studio/ask/guide.md）を、AI の答えで確かめる
// 使い方：node test/compare/nodes.mjs prompts [組] → test/out/works/<組>/<お題>.txt を AI に答えさせ、同じ所に <お題>.answer.txt として置く
//       → npm run web && node test/compare/nodes.mjs [組 …] → 答えごとに、アプリの画面で貼って叩いた <お題>.png ができる（0.1・0.5・1.2・2.4 秒の MONITOR と、箱のつながり）
//         組は、頼む文の版の名前（before・after など）。何も書かなければ after。答えは、いつも、いまのアプリで読む
import { preview, runnerImport } from "vite";
import { edge } from "../edge.mjs";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const V3 = fileURLToPath(new URL("../../", import.meta.url)), OUT = V3 + "test/out/works/";
const topics = { slime: "ぷるぷるのスライム", ice: "氷の玉が、叩くとひび割れる", lava: "溶岩のかたまりが、叩くと脈打つ", heart: "どきどきするハート",
  window: "くもったガラスを、指でなぞると、外が見える", wall: "石の壁を、こすると、金が出てくる", snow: "雪の積もった地面を、なぞると、草が生えてくる",
  leaves: "開いているウィンドウの上に、落ち葉が積もる", frog: "ウィンドウの上を、カエルが跳ねる",
  logo: "自分のロゴが、叩くと、はじけて組み上がる", photo: "写真が、水の中でゆれて、まわりが光る",
  beat: "PC で鳴っている音楽の、低い音に合わせて、星が大きくなる", rub: "なぞった所だけ、光の粒が大きくふくらむ" };
const args = process.argv.slice(2);
if (args[0] === "prompts") {
  const dir = `${OUT}${args[1] ?? "after"}/`, { askText } = (await runnerImport(V3 + "studio/ask/draft.ts", { root: V3, configFile: V3 + "vite.config.ts", logLevel: "warn" })).module;
  fs.mkdirSync(dir, { recursive: true });
  for (const [k, wish] of Object.entries(topics)) { const s = askText(wish); fs.writeFileSync(`${dir}${k}.txt`, s); console.log(dir + k, s.length); }
  process.exit(0);
}
const jobs = (args.length ? args : ["after"]).flatMap((set) => fs.readdirSync(OUT + set).filter((f) => f.endsWith(".answer.txt")).map((f) => `${set}/${f.slice(0, -11)}`));
const server = await preview({ root: V3, configFile: false, logLevel: "warn", preview: { port: 4193, strictPort: true, host: "127.0.0.1" } }), browser = await edge();
// 1つずつ描く。同時に描くと、重くて、叩いた直後が空の絵になる（1つ約6秒）
for (const job of jobs) await (async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), open = (name) => page.getByRole("button", { name, exact: true }).click();
  await page.goto("http://127.0.0.1:4193/");
  await open("AI に作ってもらう");
  await open("箱を組み合わせた作品");
  await page.getByLabel("返ってきた答え").fill(fs.readFileSync(`${OUT}${job}.answer.txt`, "utf8"));
  await page.waitForTimeout(500);
  const found = await page.locator(".found").innerText(), use = page.getByRole("button", { name: "この下書きで始める" });
  if (await use.isDisabled()) return console.log(`───── ${job}\n${found}`);
  await use.click();
  await page.locator(".ask").waitFor({ state: "detached" });
  await page.waitForTimeout(600);
  await page.locator(".node .head", { hasText: "画面" }).click();
  await page.getByLabel("出し方", { exact: true }).selectOption("hold"); // 自分で叩くまで、出さない
  await page.waitForTimeout(1500);
  const view = page.locator(".monitor .view"), shots = [];
  await page.keyboard.down("KeyG");
  const from = Date.now();
  const b = await view.boundingBox(), touch = fs.readFileSync(`${OUT}${job}.answer.txt`, "utf8").includes("触った跡");
  // 触って遊ぶものは、叩いて1秒ほどたってから、なぞる
  const stroke = async () => { for (let k = 0; k <= 40; k++) { await page.mouse.move(b.x + b.width * (0.2 + 0.6 * k / 40), b.y + b.height * (0.5 - 0.25 * Math.sin(k / 4.5))); await page.waitForTimeout(12); } };
  for (const at of touch ? [900, 1000, 3000, 9000] : [100, 500, 1200, 2400]) { if (at === 1000) await stroke(); await page.waitForTimeout(Math.max(from + at - Date.now(), 0)); shots.push([Date.now() - from, (await view.screenshot()).toString("base64")]); }
  const board = (await page.locator(".board").screenshot()).toString("base64"), bad = await page.locator(".trouble").allInnerTexts();
  await page.keyboard.up("KeyG");
  const sheet = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#333;color:#fff;font:14px sans-serif">${shots.map(([t, s]) => `<div>${job} ${t}ms<img src="data:image/png;base64,${s}" style="width:100%;display:block"></div>`).join("")}<img src="data:image/png;base64,${board}" style="grid-column:1/-1;width:62%">`);
  await sheet.screenshot({ path: `${OUT}${job}.png` });
  await Promise.all([page.close(), sheet.close()]);
  console.log(`───── ${job}\n${found}${bad.length ? `\nまちがい：${bad.join(" / ")}` : ""}`);
})();
await browser.close();
await server.close();
