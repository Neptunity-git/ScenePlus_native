// 画面を出さない Edge で、まとめた画面（dist/）を開いて確かめる。本体（Rust）は無いので、studio/browser.ts が代わりをする。
// 使い方：npm run web && npm run test:screen　（test/out/ に、画面の写真が残る）
// 10 に分けて、同時に動かす。1つだけなら npm run test:screen -- files　（名前は、下の GROUPS）
import { spawn } from "node:child_process";
import { edge } from "./edge.mjs";
import { preview } from "vite";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "test/out");
fs.mkdirSync(out, { recursive: true });
const NAMES = ["panel", "nodes", "ask", "boxes", "files", "html", "keys", "photo", "sound", "camera"], part = process.argv[2];
if (!part) {
  // GitHub の PC は遅いので、1つずつ
  const waiting = [...NAMES], bad = [];
  const work = async () => {
    for (let name; (name = waiting.shift()); ) {
      const from = Date.now(), child = spawn(process.execPath, [import.meta.filename, name], { stdio: ["ignore", "pipe", "pipe"] }), said = [];
      for (const o of [child.stdout, child.stderr]) o.on("data", (d) => said.push(d));
      const code = await new Promise((ok) => child.on("close", ok));
      if (code) bad.push(name);
      console.log(`───── ${name}（${Math.round((Date.now() - from) / 1000)}秒）\n${Buffer.concat(said).toString().trimEnd()}`);
    }
  };
  await Promise.all(Array.from({ length: process.env.CI ? 1 : NAMES.length }, work));
  console.log(bad.length ? `うまくいかなかったもの：${bad.join("・")}` : "全部、思ったとおり");
  process.exit(bad.length ? 1 : 0);
}
if (!NAMES.includes(part)) throw new Error(`${part}：${NAMES.join("・")} のどれかを選ぶ`);
const port = 4179 + NAMES.indexOf(part);
const server = await preview({ root, configFile: false, logLevel: "warn", preview: { port, strictPort: true, host: "127.0.0.1" } });
// html では、道具の置き場所の代わりをする。隔離した小窓が別のプロセスだと、playwright が頼みを横取りできないので、分けない（アプリでは分かれる）
// camera では、ブラウザの中の偽物のカメラ2台（緑の地に、動く絵）を使う。本物のカメラは開かない
const browser = await edge(...(part === "html" ? ["--disable-features=IsolateSandboxedIframes"] : []), "--use-fake-device-for-media-stream=device-count=2");
const page = await browser.newPage({ viewport: { width: 1180, height: 780 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !m.location().url.endsWith("favicon.ico") && errors.push(m.text()));

let failed = 0;
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "○" : "×"} ${name}${ok ? "" : `　${JSON.stringify(more)}`}`);
};
const key = (code) => page.locator(`[data-key=${code}]`);
const until = (f) => page.waitForFunction(f, null, { timeout: 3000 }).then(() => true, () => false);
/** 初めから入っている素材 */
const sample = (name) => page.locator(".cards.samples .card").filter({ hasText: name });
const text = async (s) => (await page.locator(s).allInnerTexts()).join("|");
const shot = (name) => page.screenshot({ path: path.join(out, name + ".png") });
/** 道具箱で、見る種類を選ぶ */
const kind = (name) => page.locator(".toolbox nav").getByRole("button", { name, exact: true }).click();
/** 見本の絵（MONITOR）の、描かれている点の割合 */
async function painted() {
  const png = await page.locator(".monitor .view").screenshot();
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
    c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 60 || d[i + 1] > 70 || d[i + 2] > 90) n++;
    return n / (d.length / 4);
  }, png.toString("base64"));
}

/** 遅い PC（GitHub の、GPU の無い PC）でも確かめられるように、そうなるまで長めに待つ。3秒で消えるものは、again で、5秒ごとに見せ直す */
async function eventually(f, again, seconds = 40) {
  const from = Date.now();
  for (let shown = from; Date.now() - from < seconds * 1000; await page.waitForTimeout(100)) {
    if (await f()) return true;
    if (again && Date.now() - shown > 5000) { await again(); shown = Date.now(); }
  }
  return false;
}
/** 箱の小さな絵の、何か描かれている点の割合 */
const face = (canvas) => canvas.evaluate((c) => {
  const p = new OffscreenCanvas(c.width, c.height).getContext("2d");
  p.drawImage(c, 0, 0);
  const d = p.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60 && d[i + 3] > 30) n++;
  return n / (d.length / 4);
});
/** エディターの枠の見出しを、手前に出す */
const front = (name) => page.getByRole("tab", { name, exact: true }).click();
const pickScreen = () => page.locator(".node .head", { hasText: "画面" }).click();
/** エディターの枠：大きさと置き場所を変える */
async function frames() {
  const tab = (name) => page.getByRole("tab", { name, exact: true }), rect = (s) => page.locator(s).boundingBox(), bars = (row) => page.locator(row ? ".bar.upright" : ".bar:not(.upright)"), open = (name) => page.getByRole("button", { name, exact: true }).click();
  const pull = async (l, to, half) => {
    const b = await l.boundingBox();
    await page.mouse.move(b.x + Math.min(b.width / 2, 20), b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(to[0] - 30, to[1] - 10, { steps: 3 });
    await page.mouse.move(...to, { steps: 3 });
    await half?.();
    await page.mouse.up();
    await page.waitForTimeout(80);
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("＋ 箱をつないで、新しく作る");
  await page.locator(".node .head", { hasText: "波紋" }).click();
  await page.waitForTimeout(700);
  await shot("50-frames");
  const code = await rect(".boxcode"), values = await rect(".values"), nodes = await rect(".board");
  check("箱のコードは、初めはノードの下。横は、ノードと同じ幅", code.y > nodes.y + nodes.height && code.width === nodes.width && code.width > 600, [code, nodes]);
  check("出し方は、ほかの箱を選んでいるときは出ない", (await page.getByLabel("出し方", { exact: true }).count()) === 0);
  await pickScreen();
  check("「画面」の箱を選ぶと、出し方が出る。箱にも、短く出ている", (await page.getByLabel("出し方", { exact: true }).count()) === 1 && (await text(".node .how")) === "3秒で消える", await text(".node .how"));
  await page.getByLabel("出し方", { exact: true }).selectOption("hold");
  check("出し方を変えると、箱の字も変わる", (await text(".node .how")) === "押している間", await text(".node .how"));
  await shot("51-show");
  await page.locator(".node .head", { hasText: "波紋" }).click();

  const boxes = page.frames().find((f) => f.parentFrame());
  await boxes.evaluate(() => { window.same = true; });
  await pull(bars(true).nth(1), [1440 - 620, 500]);
  const wide = await rect(".values");
  check("境目を引っぱると、大きさが変わる", Math.abs(wide.width - 620) < 25 && wide.width > values.width + 150 && (await rect(".boxcode")).width < code.width - 150, [values, wide]);
  check("MONITOR は、広げても 16:9", await rect(".monitor .view").then((v) => Math.abs(v.width / v.height - 16 / 9) < 0.02), await rect(".monitor .view"));
  check("箱が、枠の外にはみ出さない", await page.evaluate(() => { const b = document.querySelector(".board").getBoundingClientRect(); return [...document.querySelectorAll(".node")].every((n) => { const r = n.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right && r.bottom <= b.bottom; }); }));
  await pull(tab("箱のコード"), [700, 894], () => shot("52-pull"));
  check("見出しを画面の下の端に引っぱると、横いっぱいになる", (await rect(".boxcode")).width === 1440, await rect(".boxcode"));
  await page.waitForTimeout(500);
  await shot("53-bottom");
  const b = await rect(".board");
  await pull(tab("つなぎ方のコード"), [b.x + b.width - 15, b.y + b.height / 2]);
  check("ノードと、つなぎ方のコードを、並べて出せる", (await page.locator(".board").count()) === 1 && (await page.locator(".script").count()) === 1 && (await rect(".script")).x > (await rect(".board")).x, await rect(".script"));
  const area = page.locator(".script textarea");
  await area.fill((await area.inputValue()).replace("輪の数: 4", "輪の数: 9"));
  await page.waitForTimeout(600);
  check("並べたまま、片方で変えると、もう片方も変わる", (await page.getByRole("slider", { name: "輪の数", exact: true }).inputValue()) === "9");
  await shot("54-side");
  const v = await rect(".values");
  await pull(tab("MONITOR"), [v.x + v.width / 2, v.y + v.height / 2]);
  await tab("箱の中身").click();
  const faceNow = () => page.locator(".node canvas").last().evaluate((c) => { const p = new OffscreenCanvas(c.width, c.height).getContext("2d"); p.drawImage(c, 0, 0); return [...p.getImageData(0, 0, c.width, c.height).data].reduce((s, n, i) => (s * 31 + n * (i % 7)) % 1e9, 0); });
  await page.keyboard.press("KeyH");
  const one = await faceNow();
  await page.waitForTimeout(400);
  check("MONITOR を、ほかの見出しのうしろに回しても、箱の絵は動く", (await page.locator(".monitor").evaluate((m) => getComputedStyle(m).visibility)) === "hidden" && (await faceNow()) !== one, one);
  await tab("MONITOR").click();
  check("見出しを押すと、手前に出る", (await page.locator(".monitor").evaluate((m) => getComputedStyle(m).visibility)) === "visible" && (await page.locator(".values").count()) === 0);
  check("動かしても、描く小窓を作り直さない", await boxes.evaluate(() => window.same === true).catch(() => false));
  const now = await rect(".boxcode");
  await open("パネル");
  await open("エディター");
  check("パネルと行き来しても、並べ方が残る", JSON.stringify(await rect(".boxcode")) === JSON.stringify(now), [now, await rect(".boxcode")]);
  check("並べ方を、しまってある", await page.evaluate(() => !!JSON.parse(localStorage.getItem("sceneplus.layout"))));
  await open("並べ方を戻す");
  check("並べ方を、初めに戻す", JSON.stringify(await rect(".boxcode")) === JSON.stringify(code) && (await page.getByRole("button", { name: "並べ方を戻す" }).count()) === 0, [code, await rect(".boxcode")]);
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}
/** フォルダが多いとき：横に動かす・並べ替える・開いていたものを覚える。「配信用」が1つある所から始めて、そこに戻す */
async function manyFolders() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), undo = () => page.locator(".toast").getByRole("button", { name: "元に戻す" }).click();
  const order = async () => (await page.locator(".folderstrip .tab span").allInnerTexts()).join("|"), tab = (name) => page.locator(".folderstrip .tab", { has: page.locator("span", { hasText: new RegExp(`^${name}$`) }) });
  const at = () => page.locator(".folderstrip").evaluate((s) => s.scrollLeft), kept = () => page.evaluate(() => localStorage.getItem("sceneplus.folder"));
  const seen = (name) => tab(name).evaluate((t) => { const r = t.getBoundingClientRect(), s = t.closest(".folderstrip").getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1; });
  const fits = () => page.evaluate(() => { const l = document.querySelector(".list"), f = document.querySelector(".folders").getBoundingClientRect(); return l.scrollWidth <= l.clientWidth && [...document.querySelectorAll(".folders > *, .foldertabs > *")].every((x) => { const r = x.getBoundingClientRect(); return r.left >= f.left - 1 && r.right <= f.right + 1; }); });
  check("フォルダが少ないうちは、‹ › が出ない", (await page.locator(".folders .arrow").count()) === 0);
  for (let i = 1; i <= 12; i++) {
    await open("＋ フォルダ");
    await page.keyboard.type(`棚その${i}`);
    if (i === 12) check("足したフォルダの名前を打つ欄が、見えている", await page.locator(".folderstrip input").evaluate((t) => { const r = t.getBoundingClientRect(), s = t.closest(".folderstrip").getBoundingClientRect(); return r.left >= s.left && r.right <= s.right + 1; }));
    await page.keyboard.press("Enter");
  }
  await page.waitForTimeout(100);
  for (const [w, h, name] of [[860, 600, "76-many-small"], [1180, 780, ""], [1440, 900, "77-many"]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    if (name) await shot(name);
    check(`フォルダが13個でも、${w}×${h} で、「全部」と「＋ フォルダ」が見えて、はみ出さない`, await fits());
  }
  await page.locator(".folderstrip").hover();
  await page.mouse.wheel(0, -5000);
  await page.waitForTimeout(150);
  const top = await page.locator(".list").evaluate((l) => l.scrollTop);
  check("ホイールで左の端まで動き、› だけが出る", (await at()) === 0 && (await page.locator(".arrow.left").count()) === 0 && (await page.locator(".arrow.right").count()) === 1, await at());
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(150);
  check("ホイールで右へ動き、両方の ‹ › が出る。一覧は縦に動かない", (await at()) === 200 && (await page.locator(".folders .arrow").count()) === 2 && (await page.locator(".list").evaluate((l) => l.scrollTop)) === top, await at());
  await page.mouse.wheel(0, -5000);
  await page.waitForTimeout(100);
  await page.getByRole("button", { name: "右のフォルダを見る" }).click();
  await page.waitForTimeout(700);
  check("› を押すと、右へ動く", (await at()) > 100, await at());
  await page.locator(".folderstrip").hover();
  await page.mouse.wheel(0, -5000);
  await page.waitForTimeout(100);

  const first = await order();
  const a = await tab("棚その2").boundingBox();
  await tab("配信用").hover();
  await page.mouse.down();
  await page.mouse.move(a.x + a.width * 0.6, a.y + 10, { steps: 4 });
  await page.mouse.move(a.x + a.width * 0.8, a.y + 10, { steps: 2 });
  await shot("78-reorder");
  check("引っぱっている間、入る所に印が出る", (await page.locator(".folderstrip .before span").innerText()) === "棚その3");
  await page.mouse.up();
  check("フォルダをつかんで、並べ替える", (await order()).startsWith("棚その1|棚その2|配信用|棚その3|") && (await page.locator(".folderstrip .before, .folderstrip .after").count()) === 0, await order());
  await undo();
  check("並べ替えたのを、元に戻す", (await order()) === first, await order());
  await tab("棚その2").dragTo(tab("配信用"), { targetPosition: { x: 4, y: 10 } });
  check("左へも動かせる", (await order()).startsWith("棚その2|配信用|棚その1|"), await order());
  await undo();
  const b = await page.locator(".arrow.right").boundingBox();
  await tab("配信用").hover();
  await page.mouse.down();
  await page.mouse.move(b.x + 10, b.y + 10, { steps: 4 });
  for (let i = 0; i < 90; i++) await page.mouse.move(b.x + 10 + (i % 2), b.y + 12);
  const far = await at();
  await page.mouse.move(b.x + 20, b.y + 12, { steps: 3 });
  await page.mouse.up();
  check("引っぱったまま › に重ねると、見えていない所まで動き、右の端に置ける", far > 200 && (await order()).endsWith("棚その12|配信用"), [far, await order()]);
  await undo();

  await tab("棚その12").click();
  check("開いたフォルダは、見切れない", await seen("棚その12"));
  check("開いたフォルダを覚える", !!(await kept()) && (await page.locator(".folderstrip .tab[aria-pressed=true] span").innerText()) === "棚その12");
  await open("＋ 箱をつないで、新しく作る");
  await open("パネル");
  check("作る画面から戻っても、開いていたフォルダが見えている", (await page.locator(".folderstrip .tab[aria-pressed=true] span").innerText()) === "棚その12" && await seen("棚その12"));
  await page.locator(".cards.mine .card").first().click();
  await open("このエフェクトを消す");
  await until(() => !document.querySelector(".cards.mine"));
  for (let i = 12; i >= 1; i--) {
    await tab(`棚その${i}`).click();
    await open("フォルダを消す");
  }
  check("フォルダを消すと、覚えていたものも忘れる", (await kept()) === null && (await order()) === "配信用", [await kept(), await order()]);
}
/** 一覧の整理：コピー・フォルダ・さがす。始めと同じ状態に戻して終わる */
async function folders() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), undo = () => page.locator(".toast").getByRole("button", { name: "元に戻す" }).click(), toast = () => text(".toast");
  const cards = () => text(".cards.mine .name"), tabs = async () => (await page.locator(".foldertabs button:not(.arrow)").allInnerTexts()).map((t) => t.replace(/\s+/g, "")).join("|");
  const tab = (name) => page.locator(".folders .tab", { hasText: name }), card = (name) => page.locator(".cards.mine .card", { has: page.getByText(name, { exact: true }) }), find = page.getByLabel("エフェクトをさがす"), title = page.getByLabel("フォルダの名前");
  await page.setViewportSize({ width: 1440, height: 900 });
  const first = await cards();
  await card("やったー").click();
  check("フォルダが無いうちは、右の欄に、フォルダを選ぶ所が出ない", (await page.locator(".place").count()) === 0);
  await open("コピーを作る");
  check("コピーを作ると、番号の付いた名前で並び、そのまま選ばれる", (await cards()).split("|").includes("やったー 2") && (await text(".detail h1 .name")) === "やったー 2" && (await toast()).includes("「やったー 2」を作りました"), [await cards(), await toast()]);
  let copyFace = "";
  for (let i = 0; i < 50 && !copyFace.includes("blob"); i++) { await page.waitForTimeout(200); copyFace = (await card("やったー 2").locator(".face").getAttribute("style")) ?? ""; } // GPU の無い PC では、時間がかかる
  check("コピーにも、小さな絵が付く", copyFace.includes("blob"), copyFace);
  await undo();
  check("コピーを、元に戻す", await until(() => !document.querySelector(".cards.mine").innerText.includes("やったー 2")) && (await cards()) === first && (await text(".detail h1 .name")) === "やったー", await cards());
  await open("コピーを作る");

  await open("＋ フォルダ");
  check("フォルダを足すと、すぐに名前を打てる。見ている所は「全部」のまま", (await title.inputValue()) === "フォルダ" && (await page.locator(".cards.mine .card").count()) === first.split("|").length + 1);
  await page.keyboard.type("配信用");
  await page.keyboard.press("Enter");
  await open("＋ フォルダ");
  await page.keyboard.press("Escape");
  const n = first.split("|").length + 1;
  check("名前を変えなければ、「フォルダ」のまま", (await tabs()) === `全部${n}|配信用0|フォルダ0|＋フォルダ`, await tabs());
  await card("やったー").dragTo(tab("配信用"));
  check("つかんで、フォルダの名前の上に置くと入る", (await tabs()).includes("配信用1") && (await toast()).includes("「やったー」を「配信用」に入れました"), [await tabs(), await toast()]);
  check("「全部」では、どのフォルダにあるかが、絵の上に出る", (await text(".card .where")) === "配信用", await text(".card .where"));
  await shot("70-folders");
  await page.locator(".cards.samples .card").first().dragTo(tab("配信用"));
  check("見本は、フォルダに入らない", (await tabs()).includes("配信用1"), await tabs());
  await card("やったー 2").click();
  await page.locator(".place select").selectOption({ label: "配信用" });
  check("右の欄からも入れられる。選んだあとは、キーでエフェクトが出る", (await tabs()).includes("配信用2") && await until(() => document.querySelector(".status").textContent.includes("画面にエフェクトが出ます")), [await tabs(), await text(".status")]);
  await undo();
  check("移したのを、元に戻す", (await tabs()).includes("配信用1"), await tabs());
  await tab("配信用").click();
  check("フォルダを開くと、中のものだけが並ぶ。素材は、下に出たまま", (await cards()) === "やったー" && (await page.locator(".cards.samples .card").count()) === 20 && (await page.locator(".card .where").count()) === 0, await cards());
  await card("やったー").click();
  await open("コピーを作る");
  check("コピーは、もとと同じフォルダに入る", (await cards()).split("|").sort().join("|") === "やったー|やったー 3", await cards());
  await undo();
  await until(() => document.querySelectorAll(".cards.mine .card").length === 1);
  await open("＋ 箱をつないで、新しく作る");
  await open("パネル");
  check("フォルダを開いたまま新しく作ると、そこに入る", (await page.locator(".cards.mine .card").count()) === 2 && (await tabs()).includes("配信用2"), [await cards(), await tabs()]);
  await shot("71-in-folder");
  await open("このエフェクトを消す");
  check("消すと、フォルダからも外れる", await until(() => document.querySelectorAll(".cards.mine .card").length === 1) && (await tabs()).includes("配信用1"), await tabs());
  await undo();
  check("消したのを戻すと、フォルダにも戻る", (await tabs()).includes("配信用2"), await tabs());
  await page.locator(".cards.mine .card").first().click();
  await open("このエフェクトを消す");
  await until(() => document.querySelectorAll(".cards.mine .card").length === 1);

  await tab("フォルダ0").or(page.locator(".folders .tab", { hasText: /^フォルダ/ })).first().click();
  check("空のフォルダでは、入れ方を教える", (await text(".list .none")).startsWith("まだ空です") && (await page.locator(".cards.mine").count()) === 0, await text(".list .none"));
  await shot("72-empty-folder");
  await open("フォルダ名を変える");
  await page.keyboard.type("配信用");
  await page.keyboard.press("Enter");
  check("同じ名前のフォルダには、番号が付く", (await tabs()).includes("配信用20"), await tabs());
  await open("フォルダを消す");
  check("フォルダを消すと、「全部」に戻る", !(await tabs()).includes("配信用2") && (await page.locator(".cards.mine .card").count()) === n, [await tabs(), await cards()]);

  await find.fill("波紋");
  await page.waitForTimeout(60);
  check("中の箱の名前からも、さがせる。どの箱かを出す", (await cards()).includes("わたしのエフェクト") && (await text(".cards.mine small")).includes("箱：波紋"), [await cards(), await text(".cards.mine small")]);
  await find.fill("やったー");
  check("さがすと、フォルダをまたいで並ぶ。合わない見本は出ない", (await cards()).split("|").sort().join("|") === "やったー|やったー 2" && (await page.locator(".cards.samples").count()) === 0, await cards());
  await shot("73-search");
  await find.fill("ひび");
  check("素材も、さがせる", (await text(".cards.samples .name")) === "ひび割れ", await text(".cards.samples .name"));
  await find.fill("ありえない名前");
  check("見つからないときは、そう出る", (await text(".list .none")) === "見つかりませんでした", await text(".list .none"));
  await tab("配信用").click();
  check("フォルダを押すと、さがすのをやめる", (await find.inputValue()) === "" && (await cards()) === "やったー", await cards());
  await page.locator(".list").evaluate((l) => l.scrollTo(0, 0));
  for (const [w, h, name] of [[860, 600, "74-folders-small"], [1440, 900, ""]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(100);
    if (name) await shot(name);
    check(`一覧が、${w}×${h} で、横にはみ出さない`, await page.evaluate(() => { const l = document.querySelector(".list"); return l.scrollWidth <= l.clientWidth; }));
  }
  await tab("全部").click();
  await page.setViewportSize({ width: 1180, height: 640 });
  // 素材の並びまで下げても、作るボタンとフォルダの帯は、上に残る
  const stuck = () => page.evaluate(() => {
    const l = document.querySelector(".list").getBoundingClientRect();
    return [...document.querySelectorAll(".listhead button, .folders")].every((x) => { const r = x.getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom && x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
  });
  for (const [w, h, name] of [[860, 600, "75-sticky-small"], [1180, 640, "75-sticky"], [1440, 900, "75-sticky-large"]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const at of ["少し", "いちばん下まで"]) {
      await page.locator(".list").evaluate((l, end) => l.scrollTo(0, end ? l.scrollHeight : 150), at !== "少し");
      await page.waitForTimeout(80);
      if (at !== "少し") check(`${w}×${h} で、貼り付けた帯は、一覧の半分より低い`, await page.evaluate(() => document.querySelector(".listtop").offsetHeight < document.querySelector(".list").clientHeight / 2));
      check(`${w}×${h} で、${at}下げても、作るボタンとフォルダの名前が押せる`, await stuck());
    }
    await shot(name);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await tab("配信用").click();
  await open("フォルダを消す");
  check("フォルダを消しても、中のエフェクトは残る", (await page.locator(".cards.mine .card").count()) === n && (await tabs()) === `全部${n}|＋フォルダ`, await tabs());
  await undo();
  check("消したフォルダを、中身ごと戻す", (await tabs()).includes("配信用1"), await tabs());
  await manyFolders();
  await tab("配信用").click();
  await open("フォルダを消す");
  await card("やったー 2").click();
  await open("このエフェクトを消す");
  await until(() => !document.querySelector(".cards.mine").innerText.includes("やったー 2"));
  check("始めと同じ一覧に戻る", (await cards()) === first, await cards());
  await page.setViewportSize({ width: 1180, height: 780 });
}
/** 自分の箱を、道具箱に入れる */
async function myBoxes() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), mine = () => text(".owntile .tile b"), pick = (name) => page.locator(".node .head", { hasText: name }).first().click();
  const slide = (name, v) => page.getByRole("slider", { name, exact: true }).fill(String(v)), undo = () => page.locator(".toast button").click(), first = page.locator(".owntile").first();
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("＋ 箱をつないで、新しく作る");
  await pick("波紋");
  check("用意された箱のままなら、道具箱に入れるボタンは出ない", (await page.locator(".keepbox").count()) === 0 && (await page.locator(".owntile").count()) === 0);
  // 箱を道具箱へ引っぱって入れる（ADR 0044 判断2）
  const sign = () => page.evaluate(() => document.querySelector(".landing")?.dataset.sign.replace("\n", "") ?? "");
  const hold = async (name, to) => {
    const a = await page.locator(".node .head b", { hasText: name }).first().boundingBox(), b = await page.locator(to).first().boundingBox();
    await page.mouse.move(a.x + 8, a.y + 8);
    await page.mouse.down();
    await page.mouse.move(a.x + 20, a.y + 14, { steps: 3 });
    await page.waitForTimeout(60);
    const lit = await sign();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
    await page.waitForTimeout(60);
    return lit;
  };
  const release = async () => { await page.mouse.up(); await page.waitForTimeout(80); }, spots = () => page.locator(".node").evaluateAll((all) => all.map((n) => n.style.left + n.style.top).join("|"));
  const before = await spots();
  const plain = await hold("波紋", ".toolbox");
  check("用意された箱のままなら、道具箱は光らず、上に来たときに理由が出る", plain === "" && (await sign()) === "はじめから道具箱にある箱です" && (await text(".heldtab")) === "波紋", [plain, await sign()]);
  await release();
  check("放しても入らず、理由を知らせる。箱は動かない", (await page.locator(".owntile").count()) === 0 && (await text(".toast")).includes("はじめから道具箱にあるものと同じ") && (await spots()) === before && (await page.locator(".landing, .heldtab").count()) === 0, [await text(".toast"), await spots()]);
  await slide("輪の数", 12);
  const lit = await hold("波紋", ".toolbox");
  check("変えた箱をつかむと、道具箱が光って、放せると分かる", lit === "ここに放すと「わたしの箱」に入ります" && (await sign()) === "放すと「わたしの箱」に入ります", [lit, await sign()]);
  await shot("59-shelve");
  await page.mouse.move(600, 520, { steps: 3 });
  await page.waitForTimeout(60);
  await shot("59-carry");
  await page.mouse.move(100, 400, { steps: 3 });
  await release();
  check("放すと「わたしの箱」に入り、箱は元の場所に残る", (await mine()) === "波紋" && (await text(".toolbox h2")) === "わたしの箱" && (await spots()) === before && (await text(".toast")).includes("「波紋」を入れました"), [await mine(), await spots(), await text(".toast")]);
  await hold("波紋", ".toolbox");
  check("もう入っている箱は、入っていると分かる", (await sign()) === "もう入っています", await sign());
  await release();
  check("同じ箱は、増えない", (await mine()) === "波紋" && (await text(".toast")).includes("もう、道具箱の"), [await mine(), await text(".toast")]);
  await slide("輪の数", 11);
  await hold("波紋", ".toolbox");
  await release();
  check("同じ名前で中身の違うものがあれば、先に聞く", (await text("dialog[open] .row")).includes("いまの箱に替える") && (await mine()) === "波紋", await text("dialog[open]"));
  await open("いまの箱に替える");
  check("替えると、数は増えない", (await mine()) === "波紋" && (await text(".toast")).includes("いまの箱に替えました") && (await page.locator("dialog[open]").count()) === 0, [await mine(), await text(".toast")]);
  await slide("輪の数", 10);
  await hold("波紋", ".monitor");
  check("ほかの所の上では、道具箱が光ったまま、名札だけが動く", (await sign()).startsWith("ここに") && (await text(".heldtab")) === "波紋", await sign());
  await release();
  check("ほかの所で放すと、元の場所に戻る", (await spots()) === before && (await mine()) === "波紋", await spots());
  await hold("画面", ".toolbox");
  check("「画面」の箱では、道具箱は光らない", (await sign()) === "", await sign());
  await release();
  await page.locator(".owntile").first().hover();
  await page.getByRole("button", { name: "「波紋」を道具箱から消す" }).click();
  await until(() => !document.querySelector(".owntile"));
  await pick("波紋");
  await slide("輪の数", 12);
  await open("＋ 道具箱に入れる");
  check("自分の箱を入れると、道具箱が「わたしの箱」に切り替わる", (await mine()) === "波紋" && (await text(".toolbox h2")) === "わたしの箱" && (await text(".keepbox")).includes("入っています"), [await mine(), await text(".toolbox h2"), await text(".keepbox")]);
  let mineFace = 0;
  for (let i = 0; i < 100 && (mineFace = await face(first.locator("canvas"))) <= 0.02; i++) await page.waitForTimeout(200); // GPU の無い PC では、時間がかかる
  check("自分の箱にも、小さな絵ができる", mineFace > 0.02, mineFace);
  await slide("輪の数", 3);
  check("変えると、入れ替えるか、別に入れるかを選べる", (await text(".keepbox button")) === "道具箱の「波紋」を、これに替える|別の箱として入れる", await text(".keepbox button"));
  await open("別の箱として入れる");
  for (const i of [4, 5, 6, 7, 8, 9, 10, 11].filter((i) => i !== 4).slice(0, 7)) { await slide("輪の数", i); await open("別の箱として入れる"); }
  check("多いときは、少しだけ出す", (await page.locator(".owntile").count()) === 6 && (await text(".more")) === "全部見る（9）", [await mine(), await text(".more")]);
  await page.waitForTimeout(500);
  await shot("60-my-boxes");
  await page.locator(".more").click();
  check("全部見る", (await page.locator(".owntile").count()) === 9, await mine());
  await page.locator(".owntile", { has: page.getByRole("button", { name: "波紋", exact: true }) }).hover();
  await page.getByRole("button", { name: "「波紋」に ★ を付ける" }).click();
  check("★ を付けると、先頭に並ぶ", (await mine()).startsWith("波紋|") && (await page.locator(".owntile.star").count()) === 1, await mine());
  await first.hover();
  await page.getByRole("button", { name: "「波紋」の名前を変える" }).click();
  await page.getByLabel("道具箱の箱の名前").fill("ひろい波紋");
  await page.keyboard.press("Enter");
  check("道具箱の中で、名前を変える", (await mine()).startsWith("ひろい波紋|"), await mine());
  await shot("61-my-boxes-all");
  await page.getByLabel("箱をさがす").fill("ひろい");
  check("自分の箱も、さがせる", (await text(".tile b")) === "ひろい波紋", await text(".tile b"));
  await page.getByLabel("箱をさがす").fill("波紋");
  check("さがすと、種類をまたいで出る", (await text(".toolbox h2")).startsWith("わたしの箱|絵を出す") && (await page.locator(".toolbox nav .now").count()) === 0, await text(".toolbox h2"));
  await kind("絵を変える");
  check("種類を押すと、さがすのをやめて、その種類だけになる", (await text(".toolbox h2")) === "絵を変える" && (await page.getByLabel("箱をさがす").inputValue()) === "", await text(".toolbox h2"));
  await kind("わたしの箱");
  await first.locator(".tile").click();
  await page.waitForTimeout(100);
  check("道具箱から、値ごと足せる", (await page.getByLabel("箱の名前").inputValue()) === "ひろい波紋" && (await page.getByRole("slider", { name: "輪の数", exact: true }).inputValue()) === "12", await page.getByRole("slider", { name: "輪の数", exact: true }).inputValue());
  await open("AI に頼む");
  check("★ の箱を、生成AI に教えると伝える", (await text(".ask .step")).includes("★ を付けた自分の箱（1つ）"), await text(".ask .step"));
  await page.getByRole("button", { name: "やめる" }).click();
  await first.hover();
  await page.getByRole("button", { name: "「ひろい波紋」を道具箱から消す" }).click();
  check("道具箱から消しても、使った箱は残る", (await page.locator(".owntile").count()) === 8 && (await page.locator(".node .head", { hasText: "ひろい波紋" }).count()) === 1, await mine());
  await undo();
  check("消したのを、元に戻す", (await mine()).startsWith("ひろい波紋|"), await mine());
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}
/** つながる箱だけを出す小窓と、道具箱の種類を別の枠に出す（ADR 0026） */
async function joins() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), node = (name) => page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp(`^${name}$`) }) });
  const port = (box, dir, label) => node(box).locator(`.port.${dir}`, { hasText: label }).locator(".shape"), line = () => page.locator(".wires .line").count(), box = (s) => page.locator(s).boundingBox();
  const joined = page.locator(".join"), names = async () => (await page.locator(".join .tile b").allInnerTexts());
  /** つかんで、(x, y) で放す */
  const pull = async (l, to, half) => {
    const b = await l.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(to[0] - 30, to[1] - 10, { steps: 3 });
    await page.mouse.move(...to, { steps: 3 });
    await half?.();
    await page.mouse.up();
    await page.waitForTimeout(80);
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("＋ 箱をつないで、新しく作る");
  await page.waitForTimeout(700);
  const b = await box(".board"), empty = [b.x + b.width * 0.6, b.y + b.height - 30];
  await pull(port("波紋", "out", "絵"), empty);
  const list = await names();
  check("線を何もない所で放すと、つながる箱だけが並ぶ", (await joined.count()) === 1 && list.includes("万華鏡") && list.includes("重ねる") && !["波紋", "キー", "虹の色"].some((n) => list.includes(n)) && (await text(".join > p")) === "「波紋．絵」につながる箱", [list, await text(".join > p")]);
  check("すぐ打てる。線は、選ぶまで残る", (await page.evaluate(() => document.activeElement.getAttribute("aria-label"))) === "つながる箱をさがす" && (await page.locator(".wires .draft").count()) === 1);
  await page.waitForTimeout(2500);
  await shot("80-join");
  await page.keyboard.press("Escape");
  check("Esc で閉じると、何も変わらない", (await joined.count()) === 0 && (await page.locator(".node").count()) === 4 && (await page.locator(".wires .draft").count()) === 0);
  await pull(port("波紋", "out", "絵"), empty);
  await page.mouse.click(b.x + b.width * 0.4, b.y + 20);
  check("ほかの所を押しても閉じる", (await joined.count()) === 0 && (await page.locator(".node").count()) === 4);
  await pull(port("波紋", "in", "輪の太さ"), [b.x + b.width * 0.3, b.y + b.height - 60]);
  await shot("81-join-number");
  await page.getByLabel("つながる箱をさがす").fill("ランダム");
  check("入口からも引ける。言葉でしぼれる", (await names()).join() === "キー", await names());
  await page.keyboard.press("Enter");
  check("Enter で足すと、つながっている", (await line()) === 4 && (await page.locator(".node").count()) === 5 && (await text(".toast")).includes("につなぎました") && (await page.getByLabel("箱の名前").inputValue()) === "キー", [await line(), await text(".toast")]);
  await page.waitForTimeout(100); // 人の速さ。足してから 0.02 秒は、欄に打っている途中の扱いが残る
  await page.keyboard.press("Control+z");
  check("1回の「戻す」で、箱も線も戻る", (await line()) === 3 && (await page.locator(".node").count()) === 4, await line());
  await pull(port("ゆらぎ", "out", "なめらか"), empty);
  check("同じ形の口がいくつもある箱は、どこにつながるかが出る", (await page.locator(".join .tile", { has: page.locator("b", { hasText: /^波紋$/ }) }).locator("small").innerText()) === "● 輪の数", await text(".join .tile small"));
  await page.locator(".join .kinds").getByRole("button", { name: "変える", exact: true }).click();
  check("種類でしぼれる", (await text(".join h2")) === "絵を変える", await text(".join h2"));
  await shot("82-join-kind");
  await page.locator(".join .tile").first().click();
  check("クリックでも足せる", (await line()) === 4 && (await joined.count()) === 0, await line());
  await pull(port("ゆらぎ", "out", "なめらか"), [1300, 800]);
  check("ノードの外で放したら、出ない", (await joined.count()) === 0);

  // 種類を、別の枠に出す
  const before = await box(".board"), tabs = () => page.getByRole("tab").allInnerTexts(), grow = (name) => page.locator(".toolbox nav").getByRole("button", { name, exact: true });
  await kind("絵を変える");
  await open("「絵を変える」を別の枠で開く");
  await kind("数を出す・変える");
  await open("「数を出す・変える」を別の枠で開く");
  await kind("絵を出す");
  const rects = await Promise.all([".toolbox", "section.apart[aria-label='絵を変える']", "section.apart[aria-label='数を出す・変える']"].map(box));
  check("3つの種類を、同時に見られる", rects.every((r) => r && r.height > 150) && rects[1].y > rects[0].y && rects[2].y > rects[1].y && JSON.stringify(await box(".board")) === JSON.stringify(before), rects);
  check("道具箱が低くなっても、種類が全部見える", await page.locator(".toolbox nav").evaluate((n) => n.scrollHeight <= n.clientHeight), await page.locator(".toolbox nav").evaluate((n) => [n.scrollHeight, n.clientHeight]));
  await page.waitForTimeout(500);
  await shot("83-apart");
  const count = await page.locator(".node").count();
  await page.locator(".apart .tile", { hasText: "モザイク" }).click();
  check("別の枠からも足せる", (await page.locator(".node").count()) === count + 1);
  await pull(grow("色を作る"), [before.x + 8 + 20, before.y + before.height / 2], () => shot("84-apart-pull"));
  const color = await box("section.apart[aria-label='色を作る']");
  check("種類を引っぱって、好きな所に置ける", color && color.x === before.x && (await box(".board")).x > color.x + color.width - 2, [color, await box(".board")]);
  await open("パネル");
  await open("エディター");
  check("行き来しても、出した枠が残る", (await page.locator(".apart").count()) === 3, await tabs());
  await shot("85-apart-color");
  const tab = (name) => page.getByRole("tab", { name, exact: true }), order = () => page.locator(".strip", { has: tab("道具箱") }).getByRole("tab").allInnerTexts(), left = await box(".toolbox");
  for (const name of ["絵を変える", "数を出す・変える"]) await pull(tab(name), [left.x + 250, left.y - 15]);
  check("種類を、道具箱と同じ枠に並べる", (await order()).join() === "道具箱,絵を変える,数を出す・変える", await order());
  await pull(tab("数を出す・変える"), [left.x + 6, left.y - 15], () => shot("87-tab-order"));
  check("見出しを左へ引っぱると、いちばん左に入る", (await order()).join() === "数を出す・変える,道具箱,絵を変える" && (await tab("数を出す・変える").getAttribute("aria-selected")) === "true", await order());
  const last = await tab("絵を変える").boundingBox();
  await pull(tab("道具箱"), [last.x + last.width, last.y + 10]);
  check("右へ引っぱると、右へ動く", (await order()).join() === "数を出す・変える,絵を変える,道具箱", await order());
  await open("「絵を変える」の枠を閉じる");
  check("出した枠は、閉じられる。初めからある枠には、閉じるボタンが無い", !(await tabs()).includes("絵を変える") && (await page.locator(".shut").count()) === 2, await tabs());
  await open("並べ方を戻す");
  check("並べ方を戻すと、出した枠も消える", (await page.locator(".apart").count()) === 0 && JSON.stringify(await box(".board")) === JSON.stringify(before), await tabs());
  await page.setViewportSize({ width: 860, height: 600 });
  // 遅い PC では、並べ直しが終わる前につかむと、線を引き始められない。口が動かなくなるまで待つ
  for (let was = "", now = "-"; was !== now; ) {
    await page.waitForTimeout(200);
    [was, now] = [now, JSON.stringify([await box(".board"), await port("波紋", "out", "絵").boundingBox()])];
  }
  const small = await box(".board");
  await pull(port("波紋", "out", "絵"), [small.x + small.width - 12, small.y + small.height - 12]);
  const j = await box(".join");
  check("小さい窓の隅で放しても、小窓は窓の中に収まる", j && j.x >= 0 && j.y >= 0 && j.x + j.width <= 860 && j.y + j.height <= 600, [j, small]);
  await shot("86-join-small");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Escape");
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}
/** JavaScript の箱から、数と色を出す（ADR 0024） */
async function numbers() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), node = (name) => page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp(`^${name}$`) }) });
  const tile = (name) => page.getByRole("button", { name, exact: true }).and(page.locator(".tile")), code = page.getByLabel("箱のコード");
  /** 1つ目の出口のグラフの、右はしの値（0〜1）。緑の線の、いちばん上を見る。グラフ1つは、高さ 52 点（engine/lab.ts の faceSize） */
  const level = (name) => node(name).locator("canvas").evaluate((c) => {
    const p = new OffscreenCanvas(352, 52).getContext("2d");
    p.drawImage(c, 0, 0);
    const d = p.getImageData(340, 0, 1, 52).data;
    for (let y = 2; y < 52; y++) if (d[y * 4 + 1] > 150) return (1 - y / 52 - 0.14) / 0.72;
    return -1;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("AI に作ってもらう");
  await open("箱を組み合わせた作品");
  await page.getByLabel("返ってきた答え").fill(["// 名前: ためる", "// 箱: 連打ゲージ", "// 箱: ばね", "// 箱: 波紋", "// つなぐ: 連打ゲージ.ゲージ -> ばね.行き先", "// つなぐ: ばね.場所 -> 波紋.輪の太さ", "// つなぐ: 波紋 -> 画面", "// 値: ばね.叩く強さ = 0", "// 値: ばね.行き先 = 0..1", "// 出し方: 叩くと 5 秒"].join("\n"));
  await shot("70-numbers-ask");
  await open("この下書きで始める");
  await page.waitForTimeout(900);
  const calm = [await level("連打ゲージ"), await level("ばね")], picture = () => face(node("波紋").locator("canvas")), thin = [await painted(), await picture()];
  check("覚えておく数の箱が動く。叩くまでは、下のまま", calm.every((v) => v >= 0 && v < 0.3) && (await page.locator(".node.bad").count()) === 0, [calm, await text(".trouble")]);
  for (let i = 0; i < 6; i++) { await page.keyboard.press("KeyH"); await page.waitForTimeout(60); }
  await page.waitForTimeout(250);
  const up = [await level("連打ゲージ"), await level("ばね")], thick = [await painted(), await picture()];
  await shot("71-numbers");
  check("連打するとたまり、つないだ先のばねも動く", up.every((v) => v > 0.5), [calm, up]);
  check("その数で、箱の絵も MONITOR の絵も変わる", thick.every((v, i) => v > thin[i] + 0.04), [thin, thick]);
  await page.waitForTimeout(2500);
  const down = await level("連打ゲージ");
  check("放っておくと減る", down < up[0] - 0.2, [up[0], down]);
  await node("連打ゲージ").locator(".head b").click();
  const old = await code.inputValue();
  await code.fill(old.replace("    power,  ", "    power: power / 0 * 0,  "));
  await page.waitForTimeout(900);
  check("数になっていないと、箱のところで直し方を言う", (await text(".trouble")).includes("出口「ゲージ」が、数になっていません") && (await page.locator(".node.bad").count()) === 1, await text(".trouble"));
  await shot("72-numbers-wrong");
  await code.fill(old);
  await page.waitForTimeout(900);
  check("直すと、知らせが消える", (await page.locator(".trouble").count()) === 0, await text(".trouble"));
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}
/** 叩いたキーの所に出る（ADR 0051） */
async function keySpots() {
  const node = (name) => page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp(`^${name}$`) }) }), open = (name) => page.getByRole("button", { name, exact: true }).click();
  const port = async (box, dir) => { const b = await node(box).locator(`.port.${dir}`, { hasText: "絵" }).locator(".shape").boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("＋ 箱をつないで、新しく作る");
  await page.waitForTimeout(500);
  const [a, b, board] = [await port("波紋", "out"), await port("画面", "in"), await page.locator(".board").boundingBox()];
  await kind("絵を変える");
  await page.locator(".tile", { hasText: "キーの所に出す" }).dragTo(page.locator(".board"), { targetPosition: { x: (a[0] + b[0]) / 2 - board.x, y: (a[1] + b[1]) / 2 - board.y } });
  await page.evaluate(() => document.activeElement.blur());
  /** MONITOR の、描かれている所の真ん中（左上が 0,0、右下が 1,1） */
  const middle = async () => {
    const png = await page.locator(".monitor .view").screenshot();
    return page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      const d = c.getImageData(0, 0, img.width, img.height).data;
      let [n, x, y] = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 120) { n++; x += (i / 4) % img.width; y += Math.floor(i / 4 / img.width); }
      return n > 50 ? [x / n / img.width, y / n / img.height] : [-1, -1];
    }, png.toString("base64"));
  };
  const seen = {}, at = async (k, ok) => eventually(async () => { await page.keyboard.press(k); await page.waitForTimeout(250); return ok(...(seen[k] = await middle())); }, null, 20);
  check("左のキーを叩くと、MONITOR の左に出る", await at("KeyA", (x) => x > 0 && x < 0.35), seen);
  await shot("27-key-left");
  check("右のキーなら右、上の段なら上、下の段なら下", (await at("KeyL", (x) => x > 0.6)) && (await at("Digit6", (x, y) => y > 0 && y < 0.35)) && (await at("KeyB", (x, y) => y > 0.6)), seen);
  await shot("28-key-low");
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}
/** 箱をつなぐ画面 */
async function nodes() {
  const node = (name) => page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp(`^${name}$`) }) }), tile = (name) => page.getByRole("button", { name, exact: true }).and(page.locator(".tile"));
  const port = (box, dir, label) => node(box).locator(`.port.${dir}`, { hasText: label }).locator(".shape"), line = () => page.locator(".wires .line").count();
  const open = (name) => page.getByRole("button", { name, exact: true }).click();
  const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const pull = async (from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
    await page.mouse.move(...to, { steps: 4 });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "＋ 箱をつないで、新しく作る" }).click();
  check("新しく作ると、箱4つがつながって並ぶ", (await page.locator(".node").count()) === 4 && (await line()) === 3, [await page.locator(".node").count(), await line()]);
  await page.waitForTimeout(900);
  check("シェーダーの絵が、MONITOR に出る", (await painted()) > 0.1, await painted());
  check("初めは「絵を出す」だけが並ぶ", (await text(".toolbox h2")) === "絵を出す", await text(".toolbox h2"));
  const faces = () => page.waitForFunction(() => [...document.querySelectorAll(".tile canvas")].every((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 30) n++; return n > 150; }), null, { timeout: 25000 }).then(() => true, () => false);
  const noFace = () => page.locator(".tile").evaluateAll((all) => all.filter((t) => { const c = t.querySelector("canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; return !d.some((v, i) => i % 4 === 3 && v > 30); }).map((t) => t.innerText));
  const count = {}, long = {}, bad = [];
  for (const name of ["絵を変える", "絵をまぜる", "数を出す・変える", "色を作る", "自分で書く", "絵を出す"]) {
    await kind(name);
    if (!(await faces())) bad.push(name, ...(await noFace()));
    count[name] = await page.locator(".tile").count();
    long[name] = await page.locator(".parts").evaluate((p) => p.scrollHeight / p.clientHeight);
  }
  check("道具箱の53種に、小さな絵ができる", !bad.length && Object.values(count).reduce((a, b) => a + b, 0) === 53, [bad, count]);
  check("どの種類も、スクロールせずに全部見える", Object.values(long).every((v) => v <= 1), long);
  for (const name of ["ゆらぎ", "虹の色", "波紋", "画面"]) check(`「${name}」の箱に、動いている絵が出る`, (await face(node(name).locator("canvas"))) > 0.05, await face(node(name).locator("canvas")));
  await shot("20-nodes");

  // 道具箱から、線の上に落とす
  const a = await middle(port("波紋", "out", "絵")), b = await middle(port("画面", "in", "絵"));
  await kind("絵を変える");
  await tile("万華鏡").dragTo(page.locator(".board"), { targetPosition: await page.locator(".board").boundingBox().then((r) => ({ x: (a[0] + b[0]) / 2 - r.x, y: (a[1] + b[1]) / 2 - r.y })) });
  check("線の上に落とすと、間に入る", (await line()) === 4 && (await text(".toast")).includes("線の間に"), [await line(), await text(".toast")]);
  await page.waitForTimeout(900);
  check("入れた箱も、動いている絵が出る", (await face(node("万華鏡").locator("canvas"))) > 0.05, await face(node("万華鏡").locator("canvas")));
  check("選んだ箱の値が、右に出る", (await page.getByLabel("箱の名前").inputValue()) === "万華鏡" && (await page.getByRole("slider", { name: "分ける数", exact: true }).count()) === 1);
  await shot("21-between");

  // クリックで足して、口から口へ線を引く
  await kind("数を出す・変える");
  await tile("キー").click();
  check("クリックで足せる", (await page.locator(".node").count()) === 6 && (await node("キー").getAttribute("class")).includes("picked"));
  await page.waitForTimeout(300);
  await pull(await middle(port("キー", "out", "はじけ")), await middle(port("波紋", "in", "輪の太さ")));
  check("線を引いている間、つながる口だけが光る", (await page.locator(".port.fits").count()) === 5 + 2 + 1 && (await page.locator(".node.nofit").count()) === 2, [await page.locator(".port.fits").allInnerTexts(), await page.locator(".node.nofit").count()]);
  await shot("22-pull");
  await page.mouse.up();
  check("口から口へ、線を引く", (await line()) === 5, await line());
  await node("波紋").locator(".head b").click();
  check("線がつながった値は、0 のときと 1 のときを決められる", (await page.getByRole("slider", { name: "輪の太さ 1 のとき" }).count()) === 1 && (await text(".from")).includes("キー．はじけ"), await text(".from"));
  await page.waitForTimeout(3000);
  const calm = await painted();
  await page.keyboard.press("KeyH");
  await page.waitForTimeout(200);
  check("キーを叩くと、数が動いて絵が変わる", (await painted()) > calm + 0.05, [calm, await painted()]);
  await shot("23-key");

  await pull(await middle(port("キー", "out", "はじけ")), await middle(port("画面", "in", "絵")));
  await page.mouse.up();
  check("形が違うと、つながらない", (await line()) === 5 && (await text(".toast")).includes("形が違う"), await text(".toast"));
  await pull(await middle(port("波紋", "in", "輪の太さ")), [await middle(page.locator(".board")).then((p) => p[0]), 880]);
  await page.mouse.up();
  check("つながっている口から引っぱると、線が外れる", (await line()) === 4, await line());
  await page.keyboard.press("Control+z");
  check("線を、戻す（Ctrl+Z）", (await line()) === 5, await line());

  // 箱を動かす・外す
  const before = await node("キー").boundingBox();
  await pull([before.x + 60, before.y + 12], [before.x + 110, before.y - 30]);
  await page.mouse.up();
  const after = await node("キー").boundingBox();
  check("箱を動かす", Math.abs(after.x - before.x - 50) < 3 && Math.abs(after.y - before.y + 42) < 3, [before, after]);
  await node("万華鏡").locator(".head b").click();
  await page.keyboard.press("Delete");
  check("箱を外すと、前後がつながる", (await page.locator(".node").count()) === 5 && (await line()) === 4, await line());

  // 箱のコードを変える
  await node("波紋").locator(".head b").click();
  const code = page.getByLabel("箱のコード"), old = await code.inputValue();
  await code.fill(old.replace("float r = length(uv);", "float r = lenth(uv);"));
  await page.waitForTimeout(900);
  check("書き間違いを、行と日本語で知らせる", /^\d+行目：「lenth」/.test(await text(".trouble")) && (await page.locator(".node.bad").count()) === 1 && (await page.locator(".numbers .bad").count()) === 1, await text(".trouble"));
  check("直るまで、小さな絵は前のまま", (await face(node("波紋").locator("canvas"))) > 0.05);
  await shot("24-trouble");
  await code.fill(old.replace("float r = length(uv);", "float r = abs(uv.x);"));
  await page.waitForTimeout(900);
  check("直すと、印が消えて「改造」が付く", (await page.locator(".trouble").count()) === 0 && (await node("波紋").innerText()).includes("改造"), await text(".trouble"));
  await open("コードを元に戻す");
  await page.waitForTimeout(100);
  check("コードを元に戻す", (await code.inputValue()) === old && !(await node("波紋").innerText()).includes("改造"), [(await code.inputValue()).slice(-200), await node("波紋").innerText()]);

  // JavaScript の箱と混ぜる
  await kind("絵を出す");
  await tile("文字").click();
  await kind("絵をまぜる");
  await tile("重ねる").click();
  await page.getByRole("button", { name: "並べ直す" }).click();
  await page.waitForTimeout(200);
  await pull(await middle(port("文字", "out", "絵")), await middle(port("重ねる", "in", "手前の絵")));
  await page.mouse.up();
  await pull(await middle(port("虹の色", "out", "色")), await middle(port("文字", "in", "色")));
  await page.mouse.up();
  await pull(await middle(port("重ねる", "out", "重ねた絵")), await middle(port("画面", "in", "絵")));
  await page.mouse.up();
  await page.getByRole("button", { name: "並べ直す" }).click();
  await page.waitForTimeout(1200);
  check("JavaScript の箱の絵を、シェーダーの箱に渡せる。色も受け取れる", (await painted()) > 0.01 && (await face(node("重ねる").locator("canvas"))) > 0.01 && (await page.locator(".trouble, .node.bad").count()) === 0, [await painted(), await text(".trouble")]);
  await shot("25-mixed");
  await page.getByLabel("箱をさがす").fill("ネオン");
  check("思いつきそうな言葉で、さがせる", (await text(".tile b")) === "光らせる", await text(".tile b"));
  await page.getByLabel("箱をさがす").fill("");
  await node("ゆらぎ").locator(".port.out").first().hover();
  check("マウスを乗せると、説明が出る", await page.locator(".tip").waitFor({ timeout: 2000 }).then(() => true, () => false));
  await page.mouse.move(5, 5);

  // 叩いている間だけ起きるまちがい
  await node("文字").locator(".head b").click();
  const plain = await code.inputValue(), hit = async () => { await page.evaluate(() => document.activeElement.blur()); await page.keyboard.down("a"); await page.waitForTimeout(300); await page.keyboard.up("a"); await page.waitForTimeout(700); };
  await code.fill(plain.replace("keyTime,", "keyTime, keyHeld,").replace("const chars", "if (keyHeld && size > 200) nai();\n  const chars") + "\n// めも".repeat(80));
  await page.waitForTimeout(600);
  await hit();
  check("叩いている間だけ起きるまちがいも、離したあとに残る", (await text(".boxcode .trouble")).includes("nai is not defined") && (await page.getByRole("button", { name: "AI に直してもらう文をコピー" }).count()) === 1 && (await page.locator(".node.bad").count()) === 1, await text(".boxcode .trouble"));
  const tall = await page.evaluate(() => [".boxcode", ".boxcode .code", ".boxcode textarea"].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => [r.height, r.bottom]));
  check("長いコードの欄は、枠に収まり、どこでも打てる", tall[1][1] <= tall[0][1] + 1 && tall[1][0] - tall[2][0] < 4 && tall[2][0] > 110, tall);
  await node("波紋").locator(".head b").click();
  check("ほかの箱を選んでいても、まちがいのある箱が分かる", (await text(".trouble.other")).includes("箱「文字」") && (await page.evaluate(() => { const v = document.querySelector(".values"); v.scrollTop = 9999; return document.querySelector(".trouble.other").getBoundingClientRect().top >= v.getBoundingClientRect().top; })), await text(".values"));
  await shot("26-trouble-other");
  await open("直し方を見る");
  await page.getByRole("slider", { name: "大きさ", exact: true }).fill("100");
  await page.waitForTimeout(1500);
  check("値を変えて直ったら、消える", (await page.locator(".trouble, .node.bad").count()) === 0, await text(".trouble"));
  await code.fill(plain.replace("const chars = ", "const chars = = "));
  await page.waitForTimeout(700);
  await node("キー").locator(".head b").click();
  await page.keyboard.press("Delete");
  await hit();
  check("書き間違いは、ほかの箱を外しても残る", (await text(".trouble.other")).includes("箱「文字」"), await text(".trouble"));
  await page.keyboard.press("Control+z");
  await node("文字").locator(".head b").click();
  await code.fill(plain);
  await page.waitForTimeout(1500); // 1秒たつまでは、次の変更と、1回の「戻す」にまとまる
  check("コードを直すと、消える", (await page.locator(".trouble, .node.bad").count()) === 0, await text(".trouble"));

  // 終わらない繰り返し
  await node("文字").locator(".head b").click();
  await code.fill((await code.inputValue()).replace("const chars", "while (true) {}\n  const chars"));
  const froze = await page.locator(".trouble", { hasText: "終わらない繰り返し" }).waitFor({ timeout: 20000 }).then(() => true, () => false);
  check("終わらない繰り返しを書いても、パネルは止まらず、知らせる", froze, await text(".trouble"));
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(2500);
  check("戻すと、また動く", (await face(node("波紋").locator("canvas"))) > 0.05 && (await page.locator(".trouble").count()) === 0, await text(".trouble"));
  await open("パネル");
  await page.waitForTimeout(1500);
  check("作ったものが、一覧に絵つきで並ぶ", (await text(".cards.mine .name")).startsWith("わたしのエフェクト") && (await page.locator(".cards.mine .face").first().getAttribute("style"))?.includes("blob"), await text(".cards.mine .name"));
  await page.setViewportSize({ width: 1180, height: 780 });
}

/** パネルでの名前の変更と、パネルとエディターの行き来 */
async function rename() {
  const card = (i) => page.locator(".cards.mine .card").nth(i), cards = () => text(".cards.mine .name"), input = page.getByLabel("エフェクトの名前", { exact: true });
  const tab = (name) => page.getByRole("button", { name, exact: true }), undo = page.locator(".toast").getByRole("button", { name: "元に戻す" });
  const place = (s) => page.locator(s).boundingBox(), same = (a, b) => ["x", "y", "width", "height"].every((k) => Math.abs(a[k] - b[k]) < 1);
  await page.setViewportSize({ width: 1180, height: 780 });
  await card(1).locator(".name").dblclick();
  check("一覧の名前を2回続けてクリックすると、欄になる", (await input.count()) === 1 && (await page.locator(".makebar").count()) === 0);
  check("名前を打っている間は、文字が打てる", await until(() => document.querySelector(".status").textContent.includes("文字を打てます")), await text(".status"));
  await page.keyboard.type("決めの一発");
  await shot("13-rename");
  await page.keyboard.press("Enter");
  check("一覧で名前を変えると、キーの名前も変わる", (await cards()) === "わたしのエフェクト|決めの一発" && (await key("KeyF").getAttribute("title")) === "決めの一発", await cards());
  check("打ち終わると、キーでエフェクトが出るように戻る", await until(() => document.querySelector(".status").textContent.includes("画面にエフェクトが出ます")), await text(".status"));
  await undo.click();
  check("名前を、元に戻す", (await cards()) === "わたしのエフェクト|やったー", await cards());
  await page.locator(".detail .pen").click();
  await page.keyboard.type("やめる");
  await page.keyboard.press("Escape");
  check("Esc で、変えるのをやめる", (await cards()) === "わたしのエフェクト|やったー" && (await input.count()) === 0, await cards());
  await page.locator(".detail .pen").click();
  await page.keyboard.type("わたしのエフェクト");
  await page.locator(".monitor figcaption").click();
  check("右の欄からも変えられる。同じ名前には、番号が付く", (await cards()) === "わたしのエフェクト|わたしのエフェクト 2" && (await text(".detail h1 .name")) === "わたしのエフェクト 2", await cards());
  await key("KeyF").click();
  await page.locator(".layers .pen").click();
  await page.keyboard.type("やったー");
  await page.keyboard.press("Enter");
  check("キーの一覧からも変えられる", (await cards()) === "わたしのエフェクト|やったー", await cards());
  check("見本の名前は、変えられない", (await page.locator(".cards.samples .pen").count()) === 0);

  // 行き来。ボタンも MONITOR も、同じ場所にある
  await card(0).click();
  const [view, pages] = [await place(".monitor .view"), await place("header .pages")];
  await tab("エディター").click();
  check("上の「エディター」で、選んでいるものが開く", (await input.inputValue()) === "わたしのエフェクト" && same(view, await place(".monitor .view")) && same(pages, await place("header .pages")), [view, await place(".monitor .view"), pages, await place("header .pages")]);
  await page.locator(".node .head b").first().click();
  await page.waitForTimeout(100);
  const world = () => page.locator(".world").getAttribute("style"), fitted = await world(), box = await page.getByLabel("箱の名前").inputValue();
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(100);
  const zoomed = await world();
  await page.keyboard.press("Control+Tab");
  check("Ctrl+Tab で、パネルに戻る", await page.locator(".keyboard").waitFor({ timeout: 2000 }).then(() => true, () => false));
  await card(0).locator(".name").dblclick();
  await page.keyboard.type("行き来");
  await page.keyboard.press("Control+Tab");
  await page.locator(".makebar").waitFor({ timeout: 2000 });
  check("打ちかけの名前も残って、エディターが開く", (await input.inputValue()) === "行き来", await input.inputValue());
  check("見ていた所と、選んでいた箱が、そのまま", zoomed !== fitted && (await world()) === zoomed && (await page.getByLabel("箱の名前").inputValue()) === box, [fitted, zoomed, await world(), box, await page.getByLabel("箱の名前").inputValue()]);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(100);
  check("パネルで変えた名前も、戻せる。その前の記録も残っている", (await input.inputValue()) === "わたしのエフェクト" && !(await page.getByRole("button", { name: "戻す", exact: true }).isDisabled()), await input.inputValue());
  await tab("パネル").click();
  await card(1).locator(".face").dblclick();
  check("絵を2回続けてクリックすると、エディターで開く", (await input.inputValue()) === "やったー", await input.inputValue());
  await tab("パネル").click();
  await key("KeyS").dblclick();
  check("キーを2回続けてクリックしても、エディターで開く", (await input.inputValue()) === "わたしの燃えるふち", await input.inputValue());
  await tab("パネル").click();
  check("戻ると、そのキーを選んだまま。見本は変わらない", (await text(".detail h1")).startsWith("「S」") && (await cards()) === "わたしのエフェクト|やったー", [await text(".detail h1"), await cards()]);
}

/** コードの見た目：ノードと同じものを、文字で変える */
async function script() {
  const tab = (name) => page.getByRole("button", { name, exact: true }).click(), area = page.locator(".script textarea"), now = () => area.inputValue(), line = () => page.locator(".wires .line").count();
  const write = async (change) => { await area.fill(change(await now())); await page.waitForTimeout(550); };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "＋ 箱をつないで、新しく作る" }).click();
  await front("つなぎ方のコード");
  check("つながりが、コードで出る", (await now()).includes("虹のどこか: ゆらぎ.くり返し") && (await now()).trimEnd().endsWith("画面(波紋);"), await now());
  await page.waitForTimeout(700);
  await shot("30-code");
  const same = await page.evaluate(() => [...document.querySelectorAll(".script .ink div")].map((d) => d.textContent.trimEnd()).join("\n").trimEnd() === document.querySelector(".script textarea").value.trimEnd());
  check("色を付けた文字が、打つ欄と同じ", same && (await page.locator(".script .t-image").count()) > 0 && (await page.locator(".script .t-color").count()) > 0);
  await write((t) => t.replace("輪の数: 4", "輪の数: 9"));
  await area.evaluate((a) => { const i = a.value.indexOf("輪の数"); a.setSelectionRange(i, i); });
  await area.press("ArrowRight");
  check("行を選ぶと、その箱の値が右に出る。コードで変えた値になっている", (await until(() => document.querySelector('[aria-label="箱の名前"]')?.value === "波紋")) && (await page.getByRole("slider", { name: "輪の数", exact: true }).inputValue()) === "9");
  await page.getByRole("slider", { name: "輪の数", exact: true }).fill("3");
  check("スライダーを動かすと、コードの数字も変わる", (await now()).includes("輪の数: 3"), await now());
  await kind("絵を変える");
  await page.locator(".tile", { hasText: "万華鏡" }).click();
  check("道具箱をクリックすると、箱の行が増える", (await now()).includes("const 万華鏡 = 箱.万華鏡({"), await now());
  await write((t) => t.replace("// 絵: ここに、絵を出す箱の名前", "絵: 波もん,"));
  check("まちがいを、行と近い名前で知らせる", /行目：「波もん」という名前の箱がありません/.test(await text(".below")) && (await page.locator(".script .ink .bad").count()) === 1, await text(".below"));
  await shot("31-code-wrong");
  await front("ノード");
  check("まちがいがある間は、前のまま", (await page.locator(".node").count()) === 5 && (await line()) === 3, await line());
  await front("つなぎ方のコード");
  check("ノードと行き来しても、書きかけが残る", (await now()).includes("絵: 波もん") && (await page.locator(".below .trouble").count()) === 1);
  await write((t) => t.replace("波もん", "波紋").replace("画面(波紋)", "画面(万華鏡)"));
  check("直すと、動く", (await page.locator(".below .trouble, .values .trouble").count()) === 0 && (await painted()) > 0.1, [await text(".below"), await painted()]);
  await page.getByLabel("箱のコード").click();
  await front("MONITOR");
  await front("ノード");
  await page.waitForTimeout(700);
  check("ノードに戻すと、線がつながっていて、全部見える", (await line()) === 4 && (await page.locator(".node canvas").last().evaluate((c) => c.width > 0)), await line());
  for (const name of ["波紋", "万華鏡"]) { const n = page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp("^" + name + "$") }) }); check(`「${name}」の小さな絵も、また動く`, (await face(n.locator("canvas"))) > 0.05); }
  await shot("32-back");
  await page.keyboard.press("Control+z");
  check("コードで変えたことも、戻せる", (await line()) === 3, await line());
  await front("つなぎ方のコード");
  await complete(area, now);
  await area.click();
  await area.press("Control+End");
  await page.keyboard.type("// めも");
  await page.setViewportSize({ width: 860, height: 600 });
  await page.waitForTimeout(200);
  await shot("33-code-small");
  check("狭い窓でも、コードが打てる", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".script textarea").clientHeight > 130));
  await tab("パネル");
  await tab("エディター");
  check("パネルと行き来しても、コードの見た目と、打った文字が残る", (await now()).endsWith("// めも"), (await now()).slice(-40));
  await front("ノード");
  await tab("パネル");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".cards.mine .card").first().click();
  await tab("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}

/** 生成AI に頼む文をコピーし、答えを貼る */
async function ask() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), copied = () => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r/g, "")), title = () => page.getByLabel("エフェクトの名前").inputValue();
  const heart = (s) => "できました。\n```hlsl\n// 名前: どきどきハート\n// 箱: キー\n// 箱: ハート\n// ハートの絵\nfloat4 heart(\n  float2 uv,\n  float3 tint,  // 色 = #ff3366：ハートの色\n  float size  // 大きさ 0..2 = 0.8：大きさ\n) {\n  return float4(tint, 1.0) * step(length(uv), " + s + ");\n}\n// 箱: 光らせる\n// つなぐ: キー.はじけ -> ハート.大きさ\n// つなぐ: ハート -> 光らせる\n// つなぐ: 光らせる -> 画面\n// 値: ハート.大きさ = 0.5..0.8\n// 値: ハート.まるみ = 1\n```\n改造してみてください。";
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("AI に作ってもらう");
  await open("箱を組み合わせた作品");
  await page.getByLabel("作りたいもの").fill("叩くとハートが出る");
  await open("頼む文をコピー");
  check("頼む文を、説明書ごとコピーできる", (await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました"))) && (await copied()).includes("書いてください：叩くとハートが出る\n\n## 答えの形\n") && (await copied()).includes("- 波紋："), (await copied()).slice(-60));
  const answer = page.getByLabel("返ってきた答え"), start = page.getByRole("button", { name: "この下書きで始める" });
  await answer.fill("作れません");
  check("読めない答えでは、始められない", (await start.isDisabled()) && (await page.locator(".ask .trouble").count()) === 1);
  await answer.fill(heart("size"));
  check("読めた数と、読めなかったところが出る", /箱 3つ・線 3本/.test(await text(".found")) && (await page.locator(".found li").count()) === 1, await text(".found"));
  await page.getByRole("button", { name: "AI に直してもらう文をコピー" }).click();
  await until(() => document.querySelector(".found .step span").textContent.startsWith("コピーしました"));
  check("気になるところを、AI に直してもらう文にできる", (await copied()).includes("もとのお願い：\n叩くとハートが出る") && (await copied()).includes("前の答え：\n```\n// 名前: どきどきハート") && (await copied()).includes("- " + (await text(".found li")) + "\n\n## 答えの形\n"), (await copied()).slice(-400));
  await shot("40-ask");
  await start.click();
  await until(() => document.querySelectorAll(".wires .line").length === 3); // 遅い PC では、線が引かれるまで間がある
  await page.waitForTimeout(700);
  await page.locator(".monitor .view").click();
  check("箱に分かれて並び、すぐ動く", (await page.locator(".node").count()) === 4 && (await page.locator(".wires .line").count()) === 3 && (await title()) === "どきどきハート" && (await painted()) > 0.05, [await title(), await painted(), await page.locator(".node").count(), await page.locator(".wires .line").count()]);
  await shot("41-asked");
  await open("AI に頼む");
  await page.getByLabel("変えたいところ").fill("ゆっくりにして");
  await open("頼む文をコピー");
  await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました"));
  check("変えてもらうときは、いまの中身も入る", (await copied()).includes("# いまのエフェクト\n```\n// 名前: どきどきハート") && (await copied()).includes("// 値: ハート.大きさ = 0.5..0.8"), (await copied()).slice(-300));
  await answer.fill("// 箱: 波紋\n// つなぐ: 波紋 -> 画面");
  await open("この答えで、いまのものを変える");
  await until(() => !document.querySelector(".ask")); // コードを直し終えるまで、少し間がある
  check("いまのものが、変わる", (await page.locator(".node").count()) === 2 && (await title()) === "どきどきハート");
  await open("戻す");
  check("変える前に、戻せる", (await page.locator(".node").count()) === 4 && (await page.locator(".wires .line").count()) === 3);
  await page.locator(".node .head", { hasText: "ハート" }).click();
  const code = page.getByLabel("箱のコード"), old = await code.inputValue();
  await code.fill(old.replace("length", "lenth"));
  await page.getByRole("button", { name: "AI に直してもらう文をコピー" }).click();
  await until(() => document.querySelector(".toast.on")?.textContent.startsWith("コピーしました"));
  check("直してもらう文に、コードとまちがいが入る", (await copied()).includes("lenth(uv)") && (await copied()).includes("（打ち間違い？）") || (await copied()).includes("「lenth」の名前が違うか"), (await copied()).slice(-300));
  await page.evaluate((s) => navigator.clipboard.writeText(s), "直しました。\n```hlsl\n" + old + "\n```\nどうぞ");
  await code.press("Control+v");
  await page.waitForTimeout(900);
  check("答えをまるごと貼ると、コードだけが入って直る", (await code.inputValue()) === old && (await page.locator(".trouble").count()) === 0, (await code.inputValue()).slice(0, 200));

  // 箱1つだけを頼む
  await open("この箱を AI に頼む");
  await page.getByLabel("変えたいところ").fill("もっと丸く");
  await open("頼む文をコピー");
  await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました"));
  check("箱1つだけを頼む文に、全部の中身と、その箱のコードが入る", (await copied()).includes("箱「ハート」だけを") && (await copied()).includes("もっと丸く") && (await copied()).includes("```\n\n## 答えの形\n") && (await copied()).includes("# いまのエフェクト"), (await copied()).slice(-500));
  await answer.fill("できました。\n```hlsl\n" + old.replace("float size", "float big") + "\n```");
  check("替えると外れる線を、先に知らせる", (await text(".found li")) === "「キー」から「ハート」への線が、外れます", await text(".found"));
  await answer.fill("できました。\n```hlsl\n" + old.replace("length(uv)", "length(uv) * 0.9") + "\n```\nどうぞ");
  await shot("42-ask-box");
  check("線がそのままなら、何も言わない", (await page.locator(".found li").count()) === 0 && (await text(".found")).includes("新しいコードが読めました"), await text(".found"));
  await open("この答えで、箱を変える");
  await page.waitForFunction(() => document.querySelector("[aria-label=箱のコード]")?.value.includes("* 0.9"), null, { timeout: 5000 }).catch(() => {}); // 遅い PC では、欄に届くまで間がある
  check("その箱だけが変わる", (await code.inputValue()).includes("* 0.9") && (await page.locator(".node").count()) === 4 && (await page.locator(".wires .line").count()) === 3 && (await page.locator(".trouble").count()) === 0, await text(".trouble"));
  await open("戻す");
  const back = await page.waitForFunction((s) => document.querySelector("[aria-label=箱のコード]")?.value === s, old, { timeout: 3000 }).then(() => true, () => false); // 欄に届くまで、少し間がある
  check("箱を変える前に、戻せる", back, (await code.inputValue()).slice(0, 200));
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}

/** 素材1つを、生成AI に作ってもらう（ADR 0034 判断8）。答えには、HLSL では動くが、ブラウザでは動かない書き方をまぜておく */
async function askMaterial() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), copied = () => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r/g, ""));
  const copy = async () => { await open("頼む文をコピー"); await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました")); return copied(); };
  const lava = "// 溶岩：ひえた岩のすき間が、赤く光る\nfloat4 lava(\n  float2 uv,\n  float3 hot,   // 熱い色 = #ff5a08：すき間の色\n  float fine    // 岩の細かさ 1..6 = 2：大きいほど細かい\n) {\n  float3 base = 0.1 + 0.2 * cloud(uv * 3);\n  float3 c = cells(uv * fine);\n  for (int i = 0; i < 3; i++) {\n    base += hot * i * 0.1 * neon(c.x, 0.02);\n  }\n  float a = spread(uv);\n  return float4(film(base) * a, a);\n}";
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("AI に作ってもらう");
  check("初めは「素材1つ」が選ばれている。土台には、箱1つの素材が12個以上並ぶ", (await page.getByRole("button", { name: "素材1つ", exact: true }).getAttribute("aria-pressed")) === "true" && (await page.getByLabel("作り方").locator("option").count()) >= 13, await page.getByLabel("作り方").locator("option").count());
  const told = [await text(".step [role=status]")];
  await page.getByLabel("ほしい素材").fill("赤く光る溶岩");
  told.push(await text(".step [role=status]"));
  check("頼む文に入る、場面を描く道具が、書いたことに合わせて変わる（ADR 0040）", told[0].includes("夜の街・空と雲・水面") && told[1].includes("（炎と煙）") && !told[1].includes("夜の街"), told);
  const fresh = await copy();
  check("お願いに合う組の道具だけが、頼む文に入る", fresh.includes("- float fire(float2 p") && !fresh.includes("- float3 city("));
  check("一から頼む文は、短くて、道具とお願いが入る", fresh.length < 8800 && fresh.includes("- float3 cells(float2 p)") && !fresh.includes("- 波紋：") && fresh.includes("書いてください：赤く光る溶岩\n\n## 答えの形\n"), [fresh.length, fresh.slice(-300)]);
  await page.getByLabel("作り方").selectOption({ label: "「水底の光」を土台に、作り変える" });
  const based = await copy();
  check("土台を選ぶと、そのコードが入る", based.includes("## 土台の素材\n```\n// ") && based.includes("作り変えてください：赤く光る溶岩\n\n## 答えの形\n"), based.slice(-300));
  const answer = page.getByLabel("返ってきた答え"), use = page.getByRole("button", { name: "この素材を使う" });
  await answer.fill("作れません");
  check("読めない答えでは、始められない（素材）", (await use.isDisabled()) && (await page.locator(".ask .trouble").count()) === 1);
  await answer.fill(lava.replace("cells(uv", "celz(uv"));
  await page.locator(".found li").waitFor();
  check("入れる前に組み立ててみて、本当の原因だけを知らせる", (await page.locator(".found li").count()) === 1 && (await text(".found li")).includes("「celz」"), await text(".found"));
  await page.getByRole("button", { name: "AI に直してもらう文をコピー" }).click();
  await until(() => document.querySelector(".found .step span").textContent.startsWith("コピーしました"));
  check("その画面のまま、直してもらう文をコピーできる", (await copied()).includes("celz(uv * fine)") && (await copied()).includes("うまく動かないところを直してください"), (await copied()).slice(-400));
  await answer.fill("できました。\n```hlsl\n" + lava + "\n```");
  check("読めた素材の名前と、つまみの数が出る", (await text(".found")).includes("素材「溶岩」が読めました（つまみ 2つ）"), await text(".found"));
  await shot("43-ask-material");
  await use.click();
  await page.locator(".makebar").waitFor();
  for (let i = 0; i < 20 && (await painted()) <= 0.3; i++) await page.waitForTimeout(300); // 描く準備が済むまで、間がある
  await page.waitForTimeout(500);
  const code = page.getByLabel("箱のコード"), now = await code.inputValue();
  check("作ってもらった素材が、選ばれた状態で開いて動く", (await text(".node.picked .head b")) === "溶岩" && (await page.getByLabel("エフェクトの名前").inputValue()) === "溶岩" && (await painted()) > 0.3 && (await page.locator(".trouble").count()) === 0, [await painted(), await text(".trouble")]);
  check("使った道具が足され、書き方の違いは、コードのほうが直っている", now.includes("float3 cells(float2 p) {") && now.includes("float3 base = float3(") && now.includes("float3 q = frac(float3(") && now.includes("float i = float(i_n);") && now.includes("= #ff5a08：") && !now.includes("float stars("), now);
  await shot("44-material");
  const row = await page.locator(".value:has(> input[type=color])").first().evaluate((r) => { const [a, b] = [r.querySelector("b").getBoundingClientRect(), r.querySelector("input").getBoundingClientRect()]; return [b.top < a.bottom && a.top < b.bottom, a.right <= b.left, r.getBoundingClientRect().height]; });
  check("色のつまみは、名前と同じ行に並ぶ（ADR 0045）", row[0] && row[1] && row[2] < 44, row);
  const [d] = await Promise.all([page.waitForEvent("download"), (async () => { await open("書き出す"); await page.getByRole("menuitem", { name: "HTML に書き出す", exact: true }).click(); })()]);
  const file = path.join(out, "44-material.html");
  await d.saveAs(file);
  await open("閉じる");
  const other = await browser.newPage(), wrong = [];
  other.on("pageerror", (e) => wrong.push(String(e)));
  await other.goto(pathToFileURL(file).href);
  await other.waitForTimeout(500);
  check("作ってもらった素材を HTML に書き出しても、まちがいが出ない", wrong.length === 0 && (await other.locator("#problem").count()) === 0 && (await other.locator("#screen").count()) === 1, wrong);
  await other.close();

  // いまの素材を変えてもらう
  await page.getByRole("slider", { name: "岩の細かさ", exact: true }).fill("4.5");
  await page.waitForTimeout(500);
  const fine = await page.getByRole("slider", { name: "岩の細かさ", exact: true }).inputValue();
  await open("AI に頼む");
  await page.getByLabel("変えたいところ").fill("青く");
  const change = await copy();
  check("いまの素材を変えてもらう文には、つまみの値が入り、道具の中身は入らない", change.includes("## いまの素材\n```\n// 溶岩") && change.includes("1..6 = " + fine) && !change.includes("float3 cells(float2 p) {"), [fine, change.slice(-900)]);
  await answer.fill("```hlsl\n" + lava.replace("#ff5a08", "#0080ff") + "\n```");
  await shot("45-ask-change");
  await open("この答えで、素材を変える");
  await until(() => document.querySelector("[aria-label=熱い色]")?.value === "#0080ff");
  check("変えてもらった色とつまみに替わる", (await page.getByLabel("熱い色", { exact: true }).inputValue()) === "#0080ff" && (await page.getByRole("slider", { name: "岩の細かさ", exact: true }).inputValue()) === "2" && (await page.locator(".trouble").count()) === 0, await text(".trouble"));
  await open("戻す");
  check("変えてもらう前に、戻せる", (await page.getByLabel("熱い色", { exact: true }).inputValue()) === "#ff5a08" && (await page.getByRole("slider", { name: "岩の細かさ", exact: true }).inputValue()) === fine);
  // まちがいを直してもらう
  await page.waitForTimeout(500); // 戻したコードが、欄に届くまで
  const whole = await code.inputValue();
  check("戻したあとも、コードは元のまま", whole === now, whole);
  await code.fill(whole.replace("cells(uv", "celz(uv"));
  await page.getByRole("button", { name: "AI に直してもらう文をコピー" }).click();
  await until(() => document.querySelector(".toast.on")?.textContent.startsWith("コピーしました"));
  check("素材を直してもらう文は、短くて、まちがいの行が入る", (await copied()).length < 6000 && (await copied()).includes("- 「float3 c = float3(celz(uv * fine));」の行："), (await copied()).slice(-500));
  await page.evaluate((s) => navigator.clipboard.writeText(s), "```hlsl\n" + lava.replace("base += hot * i", "base += hot * float(i)") + "\n```");
  await code.press("Control+v");
  await page.waitForTimeout(900);
  check("直った答えをコードの欄に貼ると、道具も足されて動く", (await code.inputValue()).includes("float3 cells(float2 p) {") && (await page.locator(".trouble").count()) === 0, await text(".trouble"));
  // 生成AI の「コードをコピー」ボタンで取ったものには、囲みが無い
  await page.evaluate((s) => navigator.clipboard.writeText(s), lava.replace("#ff5a08", "#00ff80"));
  await code.click();
  await page.keyboard.press("Control+v");
  await page.waitForTimeout(900);
  check("囲みの無い答えを貼っても、二重にならず、道具も足される", (await code.inputValue()).split("float4 lava(").length === 2 && (await code.inputValue()).includes("float3 cells(float2 p) {") && (await code.inputValue()).includes("#00ff80") && (await page.locator(".trouble").count()) === 0, await text(".trouble"));
  await page.setViewportSize({ width: 860, height: 600 });
  await open("AI に頼む");
  await shot("46-ask-small");
  await open("やめる");
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}

/** 新しい箱1つを、生成AI に作ってもらって置く（ADR 0038） */
async function askNewBox() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), copied = () => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r/g, "")), nodes = () => page.locator(".node").count(), lines = () => page.locator(".wires .line").count();
  const copy = async () => { await open("頼む文をコピー"); await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました")); return copied(); };
  const flower = "// 花：叩くと咲く花\nfloat4 flower(\n  float2 uv,\n  float3 tint,  // 色 = #ff88aa：花びらの色\n  float size    // 大きさ 0.1..1.0 = 0.5：大きいほど大きい\n) {\n  float3 c = 0.5 + 0.3 * size;\n  float a = step(length(uv) + noise(uv * 4) * 0.1, size);\n  return float4(c * tint * a, a);\n}";
  const bounce = "// はずみ：はずんで、だんだん低くなる数\nfloat bounce(\n  float stop // 止まる早さ 1..8 = 2：大きいほど早い\n) {\n  return exp(-keyTime * stop) * abs(cos(keyTime * 9.0));\n}";
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("＋ 箱をつないで、新しく作る");
  const [n, l] = [await nodes(), await lines()], answer = page.getByLabel("返ってきた答え"), use = page.getByRole("button", { name: "この箱を置く" });
  await open("AI に箱を作ってもらう");
  check("初めは「絵を出す箱」が選ばれている", (await text(".ask [aria-pressed=true]")) === "絵を出す箱", await text(".ask [aria-pressed=true]"));
  await page.getByLabel("ほしい箱").fill("叩くと咲く花");
  const image = await copy();
  await open("数を出す箱");
  check("選びなおすと、コピーし直すように戻る", (await text(".ask .step [role=status]")).includes("が付きます"), await text(".ask .step"));
  const number = await copy();
  check("頼む文は短くて、選んだ種類の書き方だけが入る", image.length < 7500 && number.length < 3500 && image.includes("## 作る箱：絵を出す") && !image.includes("## 作る箱：数を出す") && number.includes("## 作る箱：数を出す") && number.includes("書いてください：叩くと咲く花\n\n## 答えの形\n"), [image.length, number.length]);
  await answer.fill("作れません");
  check("読めない答えでは、置けない", (await use.isDisabled()) && (await page.locator(".ask .trouble").count()) === 1);
  await answer.fill(flower);
  check("頼んだものと違うときは、知らせる", (await text(".found li")) === "頼んだのは数ですが、絵を出す箱です" && !(await use.isDisabled()), await text(".found"));
  await open("絵を出す箱");
  await answer.fill(flower.replace("length(uv)", "lenth(uv)"));
  await page.locator(".found li").waitFor();
  await page.getByRole("button", { name: "AI に直してもらう文をコピー" }).click();
  await until(() => document.querySelector(".found .step span").textContent.startsWith("コピーしました"));
  check("置く前に組み立ててみて、直してもらう文をコピーできる", (await text(".found li")).includes("「lenth」") && (await copied()).includes("## 前の答え") && (await copied()).includes("もとのお願い：叩くと咲く花") && !(await copied()).includes("float noise(float2 p) {"), [await text(".found"), (await copied()).slice(-500)]);
  await answer.fill("できました。\n```hlsl\n" + flower + "\n```");
  check("読めた箱の名前と、つまみの数が出る", await eventually(async () => (await text(".found")) === "箱「花」が読めました（つまみ 2つ）。"), await text(".found"));
  await shot("47-ask-new-box");
  await use.click();
  await until(() => !document.querySelector(".ask"));
  check("開いている作品に置かれて、選ばれる。線は、つながない", (await nodes()) === n + 1 && (await lines()) === l && (await page.getByLabel("箱の名前").inputValue()) === "花" && (await text(".toast")).includes("箱「花」を置きました"), [await nodes(), await lines(), await text(".toast")]);
  const code = await page.getByLabel("箱のコード").inputValue();
  check("使った道具が足され、書き方の違いが直っている", code.startsWith("// 叩くと咲く花\n") && code.includes("float noise(float2 p) {") && code.includes("float3 c = float3(") && code.includes("noise(uv * 4.0)") && (await page.locator(".trouble").count()) === 0, [code, await text(".trouble")]);
  check("箱に、小さな絵が出る", await eventually(async () => (await face(page.locator(".node", { hasText: "花" }).locator("canvas"))) > 0.02));
  await shot("48-new-box");
  await open("＋ 道具箱に入れる");
  check("気に入ったら、自分で道具箱に入れられる", (await text(".owntile .tile b")).split("|").includes("花"), await text(".owntile .tile b"));
  await open("戻す");
  check("置く前に、戻せる", (await nodes()) === n && (await lines()) === l);
  await open("AI に箱を作ってもらう");
  await open("数を出す箱");
  await answer.fill(bounce);
  await use.click();
  await until(() => !document.querySelector(".ask"));
  check("数の箱も置ける", (await page.getByLabel("箱の名前").inputValue()) === "はずみ" && (await text(".toast")).includes("● から線を引いて、ほかの箱の ● に") && (await page.locator(".trouble").count()) === 0, await text(".toast"));
  await page.setViewportSize({ width: 860, height: 600 });
  await page.waitForTimeout(200);
  await shot("49-toolbox-small");
  await open("AI に箱を作ってもらう");
  await shot("49-ask-new-box-small");
  await open("やめる");
  await open("パネル");
  await open("このエフェクトを消す");
  await page.setViewportSize({ width: 1180, height: 780 });
}

/** 補完。終わったら、打つ前の文字に戻す */
async function complete(area, now) {
  const list = page.getByRole("listbox", { name: "書けるもの" }), options = async () => (await list.locator("b").allInnerTexts()).join("|"), picked = () => list.locator("[aria-selected=true] b").innerText();
  const put = (a, s, at) => a.evaluate((el, [s, at]) => { el.focus(); const i = el.value.indexOf(s) + at; el.setSelectionRange(i, i); }, [s, at]);
  const old = await now(), code = page.getByLabel("箱のコード");
  await put(area, "画面(", 0);
  await page.keyboard.type("rip");
  check("打つと、書けるものが出る", (await options()).startsWith("波紋") && (await picked()) === "波紋", await options());
  const gap = await page.evaluate(() => { const l = document.querySelector(".suggest").getBoundingClientRect(), a = document.querySelector(".script .paper").getBoundingClientRect(); return [l.left - a.left, l.top - a.top, l.right <= innerWidth && l.bottom <= innerHeight]; });
  check("カーソルのそばに出る", Math.abs(gap[0]) < 12 && gap[1] > 100 && gap[2], gap);
  await shot("34-suggest");
  await page.keyboard.press("Enter");
  check("Enter で、箱の行がまるごと入る", (await now()).includes("const 波紋2 = 箱.波紋({\n  色: \"#14fac8\",") && (await list.count()) === 0, await now());
  await put(area, "画面(", 3);
  await page.keyboard.press("Control+Space");
  check("Ctrl+スペースで、つなげる箱が出る", (await options()).startsWith("波紋2|"), await options());
  const same = await now();
  await page.keyboard.press("Escape");
  check("Esc で閉じて、文字は変わらない", (await list.count()) === 0 && (await now()) === same);
  await put(area, "輪の数: ", 4);
  await page.keyboard.press("Shift+End");
  await page.keyboard.type(" ");
  await page.keyboard.press("ArrowDown");
  check("矢印で選べる", (await picked()) === "ゆらぎ.なめらか", await options());
  await shot("35-suggest-value");
  await list.getByRole("option").filter({ hasText: "lerp" }).click();
  await page.keyboard.press("Tab");
  check("候補を押しても入り、続けて次の候補が出る", (await now()).includes("輪の数: lerp(1, 12, ゆらぎ.なめらか),"), await now());
  await page.waitForTimeout(550);
  check("補完で書いたものが、そのまま動く", (await page.locator(".below .trouble").count()) === 0 && (await page.locator(".wires .line").count()) === 0, await text(".below"));
  await put(code, ") {", 3);
  await page.keyboard.press("Enter");
  await page.keyboard.type("float far = smo");
  check("箱の中身のコードでも、説明と一緒に出る", (await picked()) === "smoothstep" && (await text(".suggest p")).includes("なめらかに変わる"), [await options(), await text(".suggest p")]);
  await shot("36-suggest-inside");
  await page.keyboard.press("Enter");
  await page.keyboard.type("0.0, 1.0, uv.");
  check("「.」のあとにも出る", (await options()) === "x|y|xy|yx", await options());
  await page.keyboard.press("Tab");
  await page.keyboard.type(");");
  check("カッコは閉じてあり、字下げもそろう", (await code.inputValue()).includes("\n  float far = smoothstep(0.0, 1.0, uv.x);\n"), (await code.inputValue()).slice(0, 400));
  for (let i = 0; i < 40 && (await code.inputValue()).includes("float far"); i++) await page.keyboard.press("Control+z");
  check("Ctrl+Z で、打つ前に戻る", !(await code.inputValue()).includes("float far"));
  await page.waitForTimeout(550); // 箱のコードが読まれて、つなぎ方のコードに写るまで
  await area.fill(old);
  await page.waitForTimeout(550);
  check("ほかの所を選ぶと、候補は消える", (await list.count()) === 0);
}

const open = (name) => page.getByRole("button", { name, exact: true }).click();
const onKey = (code) => key(code).getAttribute("title"), undo = page.locator(".toast").getByRole("button", { name: "元に戻す" });
// 「書き出す」を押して、出てきた窓から選ぶ（ExportMenu.tsx）
const exportAs = async (way) => { await open("書き出す"); await page.getByRole("menuitem", { name: `${way} に書き出す`, exact: true }).click(); };
async function begin() {
  await page.goto(`http://127.0.0.1:${port}/`);
  // 前のコマを覚える素材の5枚は、200〜300コマを計算する。GPU の無い PC では、1枚に5秒ほどかかる。全部できるまで待たないと、あとの操作と取り合う
  await page.waitForFunction(() => document.querySelectorAll(".face[style*=blob]").length === 20, null, { timeout: 60000 });
}
/** 自分のエフェクトを作っておく：「F」のキーを変えた「やったー」 */
async function mineOne() {
  await key("KeyF").click();
  await open("中身を変える");
  await page.getByRole("slider", { name: "紙の大きさ", exact: true }).fill("0.9");
  await page.getByLabel("エフェクトの名前").fill("やったー");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  await open("パネル");
}
/** もう1つ：「わたしのエフェクト」 */
async function mineTwo() {
  await open("＋ 箱をつないで、新しく作る");
  await page.waitForTimeout(700);
  await open("パネル");
}

async function panelPart() {
  check("素材17個の小さな絵ができる", true);
  check("初めの割り当て", (await text(".k:not(.empty)")).replace(/\s+/g, " ") === "Q 溶けた金属|W 墨流し|E 歌う砂|R 折り紙の回廊|T 三色刷り|Y 水底の光|U 魔法陣|I ブラウン管|A 稲妻|S 燃えるふち|D ひび割れ|F 紙吹雪", await text(".k:not(.empty)"));
  check("キーは68個", (await page.locator(".k").count()) === 68, await page.locator(".k").count());
  await shot("1-first");

  const quiet = await painted();
  // どの素材を叩いたかと、面の重なりの順を見る。用意しておく面は12枚までなので、「何番目の面が、どの素材か」は決まらない
  const boxes = page.frames().find((f) => f.parentFrame());
  await boxes.evaluate(() => { window.hits = []; addEventListener("message", ({ data }) => { if (data.t === "press") window.hits.push(data.id); }); });
  const hits = () => boxes.evaluate(() => window.hits);
  await page.evaluate(() => addEventListener("message", ({ data }) => { if (data.t === "off" && data.stat?.frames) window.drawn = [data.stat.width, data.stat.height]; }));
  for (const [i, name] of (await text(".card .name")).split("|").entries()) {
    await page.locator(".card").nth(i).click();
    await page.waitForTimeout(550);
    let on = 0;
    // GPU の無い PC では、初めて出すときに、シェーダーを作るのに時間がかかる
    check(`${name}が、MONITOR に出る`, await eventually(async () => (on = await painted()) > 0.004), on);
  }
  const ids = await hits(); // 一覧の順：溶けた金属・墨流し・歌う砂・折り紙の回廊…
  // 触って遊ぶものは、もう一度叩くまで消えない。ほかのものを選ぶと、消える
  await page.locator(".card").nth(11).click();
  await page.waitForTimeout(5200);
  const [drawn, view] = await page.evaluate(() => { const v = document.querySelector(".monitor .view"); return [window.drawn, [v.clientWidth, v.clientHeight]]; });
  // 遅い PC では細かさを落として描くので、大きさそのものではなく、縦と横の比で見る
  check("描く面が、MONITOR と同じ形（つぶれていない）", !!drawn && drawn[0] <= view[0] + 1 && Math.abs(drawn[0] * view[1] / view[0] - drawn[1]) <= 1, [drawn, view]);
  check("時間がたつと、消える", (await painted()) <= quiet + 0.0005, [quiet, await painted()]);

  await page.locator(".card").nth(0).click();
  await page.getByRole("button", { name: "キーに割り当てる", exact: true }).click();
  check("キーを待っている間は、エフェクトを出さない", await until(() => document.querySelector(".status").textContent === "割り当てるキーを待っています"), await text(".status"));
  await page.keyboard.press("KeyJ");
  check("本物のキーで割り当てる", (await text("[data-key=KeyJ]")).includes("溶けた金属"));
  check("出るキーが分かる", (await text(".card .keys")).startsWith("Q J|"), await text(".card .keys"));

  await page.locator(".card").nth(1).dragTo(key("Space"));
  check("引っぱって割り当てる", (await text("[data-key=Space]")).includes("墨流し"));
  await key("Space").dragTo(key("KeyA"));
  check("キーからキーへ引っぱると、入れ替わる", (await text("[data-key=Space]")).includes("稲妻") && (await text("[data-key=KeyA]")).includes("墨流し"));
  const onKey = (code) => key(code).getAttribute("title"), onA = () => onKey("KeyA"), undo = page.locator(".toast").getByRole("button", { name: "元に戻す" });
  await page.locator(".card").nth(3).dragTo(key("KeyA"));
  check("入っているキーに引っぱると、重なる", (await onA()) === "折り紙の回廊 ＋ 墨流し" && (await text("[data-key=KeyA] .count")) === "2", await onA());
  /** いちばん手前の面と、その次の面の番号。続けて出ていなければ null */
  const fronts = () => boxes.evaluate(() => { const z = [...document.querySelectorAll("canvas")].map((c) => Number(c.style.zIndex)), top = Math.max(...z), under = z.indexOf(top - 1); return under < 0 ? null : [z.indexOf(top), under]; });
  await page.waitForTimeout(150);
  const z = await fronts(), pair = (await hits()).slice(-2);
  check("MONITOR では、あとから重ねたものが一番手前に、全部出る", !!z && pair[0] === ids[1] && pair[1] === ids[3], [z, pair, ids]);
  check("キーに、両方の名前と絵が出る", (await text("[data-key=KeyA] .names > span")) === "折り紙の回廊|＋墨流し" && (await key("KeyA").evaluate((k) => k.style.backgroundImage.split("blob:").length)) === 3, await text("[data-key=KeyA] .names > span"));
  await shot("2-stacked");
  const row = (i) => page.locator(".layers .on").nth(i), names = () => text(".layers .on b");
  /** 行をつかんで、ほかの行の所まで動かす */
  async function pull(from, to, half) {
    const [a, b] = [await row(from).boundingBox(), await row(to).boundingBox()];
    await page.mouse.move(a.x + 130, a.y + 18);
    await page.mouse.down();
    await page.mouse.move(b.x + 130, b.y + 18, { steps: 8 });
    await half?.();
    await page.mouse.up();
  }
  await page.setViewportSize({ width: 1180, height: 1000 });
  check("一覧は、上が手前", (await names()) === "折り紙の回廊|墨流し", await names());
  await pull(1, 0, async () => {
    await page.waitForTimeout(250);
    const [a, b] = [await row(0).boundingBox(), await row(1).boundingBox()];
    check("つかんでいる間に、ほかの行がよける", b.y < a.y, [a, b]);
    await shot("2-moving");
  });
  check("つかんで動かすと、順番が変わる", (await names()) === "墨流し|折り紙の回廊" && (await onA()) === "墨流し ＋ 折り紙の回廊", [await names(), await onA()]);
  await page.waitForTimeout(150);
  const z2 = await fronts(), pair2 = (await hits()).slice(-2);
  check("並べ替えたとおりに、手前に出る", !!z2 && z2[0] === z[1] && z2[1] === z[0] && pair2[0] === ids[3] && pair2[1] === ids[1], [z, z2, pair2]);
  await page.locator(".layers .grip").nth(0).press("ArrowDown");
  check("矢印キーでも、順番が変わる", (await names()) === "折り紙の回廊|墨流し", await names());
  await undo.click();
  check("並べ替えを、元に戻す", (await names()) === "墨流し|折り紙の回廊", await names());
  await pull(0, 1);
  check("上から下へも動かせる", (await names()) === "折り紙の回廊|墨流し", await names());
  await page.setViewportSize({ width: 1180, height: 780 });
  await page.locator(".card").nth(3).dragTo(key("KeyA"));
  check("同じものは、2つ入らない", (await onA()) === "折り紙の回廊 ＋ 墨流し" && (await text(".toast")).includes("もう"), await text(".toast"));
  await page.getByRole("button", { name: "＋ 重ねて出す" }).click();
  await page.locator(".card").nth(0).click();
  check("ボタンから重ねる", (await onA()) === "溶けた金属 ＋ 折り紙の回廊 ＋ 墨流し", await onA());
  await undo.click();
  check("重ねたのを、元に戻す", (await onA()) === "折り紙の回廊 ＋ 墨流し", await onA());
  await page.locator(".card").nth(2).click();
  await page.getByRole("button", { name: "キーに割り当てる", exact: true }).click();
  await page.keyboard.press("KeyA");
  check("本物のキーで選んでも、重なる", (await onA()) === "歌う砂 ＋ 折り紙の回廊 ＋ 墨流し", await onA());
  await page.getByRole("button", { name: "ほかのものに替える" }).click();
  await page.locator(".card").nth(4).click();
  check("ほかのものに替える", (await onA()) === "三色刷り", await onA());
  await undo.click();
  await page.getByRole("button", { name: "外す", exact: true }).last().click();
  check("外す", (await onA()) === "歌う砂 ＋ 折り紙の回廊", await onA());
  await undo.click();
  check("元に戻す", (await onA()) === "歌う砂 ＋ 折り紙の回廊 ＋ 墨流し", await onA());

  // キーから外す：× と、Delete・Backspace
  const off = (code) => key(code).locator(".off"), seenOff = (code) => off(code).evaluate((x) => getComputedStyle(x).opacity);
  await page.mouse.move(5, 400);
  const hidden = await seenOff("KeyW");
  await key("KeyW").hover();
  check("キーにマウスを乗せると、× が出る。空のキーには出ない", hidden === "0" && (await seenOff("KeyW")) === "1" && (await off("KeyZ").count()) === 0, [hidden, await seenOff("KeyW")]);
  await key("KeyW").screenshot({ path: path.join(out, "2-key-off.png") });
  await off("KeyW").click();
  check("× を押すと、キーから外れる", (await onKey("KeyW")) === "" && (await text(".toast")).includes("「墨流し」を外しました"), await text(".toast"));
  await undo.click();
  check("× で外したのを、元に戻す", (await onKey("KeyW")) === "墨流し", await onKey("KeyW"));
  await key("KeyA").click();
  await page.keyboard.press("Delete");
  check("選んだキーを Delete で空にする。重ねたものは、全部外れる", (await onA()) === "" && (await text(".toast")).includes("重ねた3つ"), await text(".toast"));
  await undo.click();
  await page.keyboard.press("Backspace");
  check("Backspace でも外れる", (await onA()) === "", await onA());
  await undo.click();
  await page.getByRole("button", { name: "セット名を変える" }).click();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  check("名前を打っている間の Backspace では、外れない", (await onA()) === "歌う砂 ＋ 折り紙の回廊 ＋ 墨流し", await onA());

  await key("KeyA").screenshot({ path: path.join(out, "2-key3.png") });
  await page.getByRole("button", { name: "セットを足す" }).click();
  check("足したセットは空", (await page.locator(".k:not(.empty)").count()) === 0);
  await page.getByRole("button", { name: "セット名を変える" }).click();
  check("名前を変えている間は、文字が打てる", await until(() => document.querySelector(".status").textContent.includes("文字を打てます")));
  await page.keyboard.type("本番");
  await page.keyboard.press("Enter");
  check("セットの名前を変える", (await text(".tabs button")) === "セット 1|本番", await text(".tabs button"));
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "セットを足す" }).click();
  await shot("3-sets");
  check("横にはみ出さない", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator(".tabs button").nth(1).click();
  await page.getByRole("button", { name: "セットを消す" }).click();
  check("セットを消す", !(await text(".tabs button")).includes("本番"));
  await page.locator(".tabs button").nth(0).click();

  await page.locator(".lever").click();
  check("強制オフ", (await text(".lever")).includes("強制オフ") && (await page.locator(".keyboard.stopped").count()) === 1);
  await page.locator(".lever").click();
  await page.getByRole("button", { name: "設定" }).click();
  await shot("4-settings");
  await page.getByLabel("この画面を出し入れするキー").selectOption("rightCtrl");
  await page.getByRole("button", { name: "割り当てを最初に戻す" }).click();
  check("最初に戻す", (await text(".k:not(.empty)")).replace(/\s+/g, " ").startsWith("Q 溶けた金属|W 墨流し"));
  check("出し入れのキーを変えると、説明も変わる", (await text(".say")).includes("右の Ctrl"));
  await page.setViewportSize({ width: 860, height: 600 });
  await page.waitForTimeout(200);
  await shot("5-small");
  check("小さい窓でも、横にはみ出さない", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);
  await shot("6-full");

  // 作る画面：見本を開いて値を変えると、自分のエフェクトとして残る
  await page.setViewportSize({ width: 1180, height: 780 });
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), slide = (name, v) => page.getByRole("slider", { name, exact: true }).fill(String(v));
  // 「書き出す」を押して、出てきた窓から選ぶ（ExportMenu.tsx）
  const exportAs = async (way) => { await open("書き出す"); await page.getByRole("menuitem", { name: `${way} に書き出す`, exact: true }).click(); };
  await key("KeyF").click();
  await open("中身を変える");
  await page.waitForTimeout(400);
  await shot("7-make");
  check("作る画面で、素材が動く", await eventually(async () => (await painted()) > 0.02), await painted());
  check("どのキーでも、開いているものが出ると分かる", await until(() => document.querySelector(".status").textContent.includes("どのキーを叩いても")), await text(".status"));
  check("変える前は、もとの素材のまま", (await text(".saving")).startsWith("初めから入っている素材です") && (await page.getByRole("button", { name: "戻す", exact: true }).isDisabled()), await text(".saving"));
  await open("パネル");
  check("変えずに戻ると、何も残らない", (await page.locator(".cards.mine").count()) === 0 && (await onKey("KeyF")) === "紙吹雪", await onKey("KeyF"));

  await open("中身を変える");
  const rect = (s) => page.locator(s).boundingBox(), tabs = async () => (await page.getByRole("tab").allInnerTexts()).join("|");
  check("箱が1つでも、箱をつなぐ画面で開く。その箱が選ばれていて、つまみとコードが見える", (await tabs()) === "道具箱|ノード|つなぎ方のコード|箱のコード|MONITOR|箱の中身" && (await page.locator(".node").count()) === 2 && (await text(".node.picked .head b")) === "紙吹雪" && (await page.getByLabel("箱の名前").inputValue()) === "紙吹雪" && (await page.locator(".boxcode textarea").count()) === 1 && (await text(".saving")).startsWith("初めから"), [await tabs(), await text(".node .head")]);
  check("次にできることが、ノードの画面に出る", (await text(".board .next")).includes("線の上に落として"), await text(".board .next"));
  check("エディターでは、消えても、また出る", (await page.waitForTimeout(6200)) === undefined && (await eventually(async () => (await painted()) > 0.02, null, 5)), await painted());
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Delete");
  check("アプリが選んでおいた箱は、Delete を押しても消えない", (await page.locator(".node").count()) === 2 && (await text(".saving")).startsWith("初めから"), await text(".node .head"));

  await kind("素材");
  await until(() => document.querySelectorAll(".toolbox .tile").length === 20);
  const firstFace = await eventually(async () => (await face(page.locator(".toolbox .tile canvas").first())) > 0.3);
  check("道具箱に素材が並び、小さな絵ができる", (await page.locator(".toolbox .tile").count()) === 20 && firstFace, [await page.locator(".toolbox .tile").count(), await face(page.locator(".toolbox .tile canvas").first())]);
  await shot("7-wide");
  await kind("絵を出す");
  const vanished = () => eventually(async () => (await painted()) < 0.008, null, 30); // 消えて、また出るまでの間（0.6秒。遅い PC では、撮り逃して何周か待つ）。上の境目の線が、0.006 ほど写る
  check("消えている間がある", await vanished(), await painted());
  await page.keyboard.press("KeyQ");
  await page.waitForTimeout(350);
  const yellow = await painted();
  check("作る画面でキーを叩くと、MONITOR に出る", yellow > 0.02, yellow);
  await vanished();
  await slide("紙の大きさ", 0.4);
  await page.waitForTimeout(420);
  const small = await painted();
  check("値を変えると、変わったものが MONITOR に出る", small > 0.005 && small < yellow * 0.8, [small, yellow]);
  check("コピーができ、元のキーが替わったと知らせる", (await text(".toast")).includes("わたしの紙吹雪") && (await text(".toast")).includes("「F」のキーも"), await text(".toast"));
  await page.getByLabel("金の色", { exact: true }).fill("#00aaff");
  await page.getByLabel("色 1", { exact: true }).fill("#123456");
  await page.waitForTimeout(700);
  await shot("8-changed");
  check("自動で保存される", (await text(".saving")).startsWith("保存してあります"), await text(".saving"));
  const value = (name) => page.getByLabel(name, { exact: true }).inputValue();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Control+z");
  check("戻す（Ctrl+Z）", (await value("色 1")) === "#ff3d6e" && (await value("金の色")) === "#00aaff", [await value("色 1"), await value("金の色")]);
  await page.keyboard.press("Control+y");
  check("やり直す（Ctrl+Y）", (await value("色 1")) === "#123456", await value("色 1"));
  await page.getByRole("button", { name: "紙の大きさを、初めの値に戻す" }).click();
  check("1つだけ、初めの値に戻す", (await value("紙の大きさ")) === "1" && (await page.getByRole("button", { name: "紙の大きさを、初めの値に戻す" }).count()) === 0, await value("紙の大きさ"));
  await page.getByLabel("エフェクトの名前").fill("やったー");
  await page.keyboard.press("Enter");
  await pickScreen();
  await page.getByLabel("出し方", { exact: true }).selectOption("toggle");
  await page.waitForTimeout(5000);
  check("「もう一度叩くまで」にすると、秒の欄が消える", (await page.getByRole("slider", { name: "消えるまでの秒" }).count()) === 0);
  await page.locator(".monitor .view").click();
  check("MONITOR は、作り直さずに使い続ける", page.frames().filter((f) => f.parentFrame()).length === 1);
  await page.getByLabel("出し方", { exact: true }).selectOption("once");
  await shot("9-mode");
  await open("パネル");
  await page.waitForTimeout(400);
  check("開いたキーが、変えたほうに替わる", (await onKey("KeyF")) === "やったー" && (await key("KeyF").evaluate((k) => k.style.backgroundImage.includes("blob:"))), await onKey("KeyF"));
  check("一覧に、自分のエフェクトと素材が並ぶ", (await text(".cards.mine .name")) === "やったー" && (await text(".cards.samples .name")).split("|").length === 20, await text(".cards .name"));
  await shot("10-mine");
  const pile = page.locator(".cards.samples .card", { hasText: "積もる雪" });
  await pile.locator(".face").click();
  check("積もる素材を選ぶと、MONITOR に、見本のウィンドウと、読み取るものの説明が出る", (await page.locator(".monitor .window").count()) === 2 && (await text(".detail")).includes("ウィンドウの場所と大きさだけ"), [await page.locator(".monitor .window").count(), await text(".detail")]);
  check("絵にカーソルを乗せても、大きさは変わらない", (await pile.locator(".face").evaluate((b) => getComputedStyle(b).backgroundSize)) === "cover");
  await shot("11-pile");

}
/** 本物の画面に出してみて、キーで消す（ADR 0039）。本物の画面は無いので、頼んだことだけを見る。出ているという知らせは、ここから渡す */
async function keysPart() {
  const asked = () => page.evaluate(() => window.tried_.splice(0)), onScreen = async (...ids) => { await page.evaluate((ids) => window.onScreen_(ids), ids); await page.waitForTimeout(60); };
  const says = (t) => page.waitForFunction((t) => document.querySelector(".status").textContent.includes(t), t, { timeout: 3000 }).then(() => true, () => false);
  const hit = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(80); return (await asked()).join("|"); };
  const same = (name, got, want) => check(name, got === want, got);
  const tryIt = () => page.getByRole("button", { name: "画面に出してみる" }).click();

  await key("KeyF").click();
  await open("中身を変える");
  await says("どのキーを叩いても");
  same("エディターでは、割り当てていないキーでも、開いているものが画面に出る", await hit("KeyH"), "KeyH 出す sample:confetti|KeyH 離す sample:confetti");
  await onScreen("sample:confetti");
  await page.getByRole("slider", { name: "紙の大きさ", exact: true }).fill("0.9");
  await page.waitForTimeout(900);
  same("変えてコピーになったら、もとの素材は片付ける", (await asked()).join("|"), "消す sample:confetti");
  await onScreen();
  const id = (await hit("KeyJ")).split(" ").at(-1);
  check("そのあとは、コピーのほうが出る", id.startsWith("my-"), id);

  await page.locator(".node", { hasText: "画面" }).last().locator(".head b").click();
  await page.getByLabel("出し方", { exact: true }).selectOption("toggle");
  await page.locator(".node").first().locator(".head b").click();
  await page.evaluate(() => document.activeElement.blur());
  const boxes = () => page.locator(".node").count(), all = await boxes();
  await tryIt();
  await page.waitForTimeout(600);
  same("ボタンで出す", (await asked()).join("|"), `panel 出す ${id}|panel 離す ${id}`);
  await onScreen(id);
  for (const k of ["Enter", "Space", "Delete", "KeyA"]) same(`出たままの間は、${k} も「叩く」になる（ボタンは押されない）`, await hit(k), `${k} 出す ${id}|${k} 離す ${id}`);
  check("見えないまま、箱が消えない", (await boxes()) === all, await boxes());
  const field = page.getByLabel("エフェクトの名前");
  await field.fill("");
  await page.keyboard.type("abc");
  same("名前を打っている間は、文字になる", (await field.inputValue()) + (await asked()).join("|"), "abc");
  same("打っている間でも、Esc なら、すぐに消える", await hit("Escape"), `消す ${id}`);
  await onScreen();
  await page.locator(".node").first().locator(".head b").click();
  await page.waitForTimeout(60);
  same("消えたら、Delete は、箱を外すほうに戻る", (await hit("Delete")) + (await boxes()), String(all - 1));
  await page.keyboard.press("Control+z");
  await tryIt();
  await onScreen(id);
  await page.waitForTimeout(600);
  await asked();
  await open("パネル");
  await page.waitForTimeout(100);
  same("パネルに戻ると、出してみたものは片付く", (await asked()).join("|"), `消す ${id}`);
  await onScreen();

  await page.locator(".cards.mine .card").first().click();
  await tryIt();
  await page.waitForTimeout(600);
  await asked();
  await onScreen(id);
  check("パネルでも、出たままの間は、どのキーでも消せると分かる", await says("どのキーを叩いても"), await text(".status"));
  same("ほかのものを割り当ててあるキーでも、出したものを叩く", await hit("KeyQ"), `KeyQ 出す ${id}|KeyQ 離す ${id}`);
  await onScreen();
  check("消えたら、いつもの割り当てに戻る", await says("いまキーを叩くと、画面にエフェクトが出ます"), await text(".status"));
  await onScreen(id);
  check("キーで出したもの（出してみたのではないもの）では、割り当ては変わらない", await page.waitForTimeout(1700).then(() => onScreen()).then(() => onScreen(id)).then(() => says("いまキーを叩くと、画面にエフェクトが出ます")), await text(".status"));
}

/** 触って遊ぶもの（ADR 0049）。MONITOR の上でなぞる・押す */
async function touching() {
  const view = page.locator(".monitor .view");
  /** その場所のまわりの、平均の明るさ（0〜255）。霜は白く、うしろは暗い */
  const bright = async (...spots) => {
    const png = (await view.screenshot()).toString("base64");
    return page.evaluate(async ([b64, spots]) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      return spots.map(([x, y]) => { const d = c.getImageData(Math.round(x * img.width) - 3, Math.round(y * img.height) - 3, 7, 7).data; return Math.round(d.reduce((a, v, i) => a + (i % 4 < 3 ? v : 0), 0) / (d.length / 4) / 3); });
    }, [png, spots]);
  };
  await sample("霜のついた窓").click();
  const b = await view.boundingBox(), at = (x, y) => [b.x + b.width * x, b.y + b.height * y], A = [0.5, 0.3], B = [0.5, 0.8], FAR = [0.9, 0.5];
  let seen = [];
  check("触って遊ぶ素材を選ぶと、霜が張る", await eventually(async () => (seen = await bright(A, B, FAR)).every((v) => v > 90)), seen);
  const sweep = async (y) => { await page.mouse.move(...at(0.3, y)); for (let k = 0; k <= 12; k++) await page.mouse.move(...at(0.3 + 0.03 * k, y)), await page.waitForTimeout(16); await page.mouse.move(...at(0.5, y)); };
  await sweep(A[1]);
  check("なぞった所だけ、霜が融ける", await eventually(async () => { seen = await bright(A, B, FAR); return seen[0] < 60 && seen[1] > 90 && seen[2] > 90; }, null, 8), seen);
  await shot("80-stroke");
  await page.mouse.move(b.x - 60, b.y + 20);
  await page.mouse.move(...at(...B));
  await page.mouse.down();
  await sweep(B[1]);
  await page.mouse.up();
  check("押しても消えず、押した所も融ける。外を回って入り直したときは、前の場所とつながらない", await eventually(async () => { seen = await bright(A, B, FAR, [0.5, 0.55]); return seen[1] < 60 && seen[2] > 90 && seen[3] > 90; }, null, 8), seen);
  await shot("81-press");
  // 右ボタン：なぞった所が、触る前に戻る。離しただけでは、また融けない（ADR 0050）
  await page.mouse.move(...at(...A));
  await page.mouse.down({ button: "right" });
  await page.mouse.move(...at(A[0] + 0.01, A[1]));
  await page.waitForTimeout(400);
  await page.mouse.up({ button: "right" });
  check("右ボタンで、触る前に戻る。押した所だけ", await eventually(async () => { seen = await bright(A, B); return seen[0] > 90 && seen[1] < 60; }, null, 8), seen);
  await page.waitForTimeout(500);
  check("右ボタンを離したままなら、また融けない", (seen = await bright(A))[0] > 90, seen);
  await shot("84-right");
  // ホイール：指が太くなる。同じ所に置いたままでも、まわりまで融ける
  const NEAR = [0.18, 0.45]; // まだ触っていない所。外から入って、前の場所とつながないようにする
  await page.mouse.move(b.x - 60, b.y + 20);
  await page.mouse.move(...at(0.18, 0.56));
  await page.waitForTimeout(500);
  const thin = (await bright(NEAR))[0];
  for (let k = 0; k < 10; k++) await page.mouse.wheel(0, -100);
  check("ホイールを上へ回すと、指が太くなる", await eventually(async () => (seen = [thin, (await bright(NEAR))[0]])[0] > 90 && seen[1] < 60, null, 8), seen);
  await shot("85-wheel");
  for (let k = 0; k < 10; k++) await page.mouse.wheel(0, 100);
  const corner = (await bright(FAR))[0];
  await page.mouse.move(...at(0.75, 0.6));
  await page.mouse.click(...at(0.75, 0.6), { button: "middle" });
  check("ホイールを押すと、まわりまで一気に融ける", await eventually(async () => (seen = [corner, (await bright(FAR))[0]])[0] > 90 && seen[1] < 60, null, 8), seen);
  await shot("86-middle");
  check("受け取る操作と、遊び方が、右下に出る", await text(".detail").then((t) => t.includes("左クリック・右クリック・ホイールクリック・ホイールは、エフェクトが受け取ります") && t.includes("右クリックで戻す")), await text(".detail"));
  const [unityFile] = await Promise.all([page.waitForEvent("download"), exportAs("Unity")]);
  await page.locator("dialog[open]").waitFor();
  check("触る素材も、Unity に入れるファイルになり、置き方が出る", /^ScenePlus_\w+\.unitypackage$/.test(unityFile.suggestedFilename()) && fs.readFileSync(await unityFile.path()).subarray(0, 2).toString("hex") === "1f8b" && (await text("dialog[open]")).includes("ダブルクリック"), [unityFile.suggestedFilename(), await text("dialog[open]")]);
  await shot("82-unity");
  await page.keyboard.press("Escape");
  await open("中身を変えて、自分のものにする");
  await page.waitForTimeout(1200);
  check("エディターでは、「触った跡」と素材が、線でつながって並ぶ", (await page.locator(".node").count()) === 3 && (await text(".node .head")).includes("触った跡"), await text(".node .head"));
  await shot("83-nodes");
  await open("パネル");
}

async function filesPart() {
  await sample("墨流し").click();
  await open("中身を変えて、自分のものにする");
  await page.locator(".values input[type=range]").first().focus();
  const before = await page.locator(".values output").first().innerText();
  await page.keyboard.press("ArrowRight");
  check("スライダーは、矢印キーで動く", (await page.locator(".values output").first().innerText()) !== before, before);
  await open("キーに割り当てる");
  await page.keyboard.press("KeyP");
  check("作ったものを、キーに割り当てる", (await onKey("KeyP")) === "わたしの墨流し" && (await onKey("KeyW")) === "墨流し", [await onKey("KeyP"), await onKey("KeyW")]);
  await page.locator(".cards.mine .card").nth(0).click();
  await open("このエフェクトを消す");
  check("消すと、キーからも外れる", (await text(".cards.mine .name")) === "わたしのエフェクト|やったー" && (await onKey("KeyP")) === "", await text(".cards.mine .name"));
  await undo.click();
  check("消したのを、元に戻す", (await text(".cards.mine .name")) === "わたしの墨流し|わたしのエフェクト|やったー" && (await onKey("KeyP")) === "わたしの墨流し", [await text(".cards.mine .name"), await onKey("KeyP")]);
  for (const [w, h, n] of [[860, 600, "11-make-small"], [1920, 1080, "12-make-full"]]) {
    await page.setViewportSize({ width: w, height: h });
    if (w === 860) { await key("KeyP").click(); await open("中身を変える"); }
    await page.waitForTimeout(250);
    await shot(n);
    check(`箱が、${w}×${h} の真ん中に、読める大きさで並ぶ`, await page.evaluate((full) => {
      const b = document.querySelector(".board").getBoundingClientRect(), all = [...document.querySelectorAll(".node")].map((n) => n.getBoundingClientRect()), left = Math.min(...all.map((r) => r.left)) - b.left, right = b.right - Math.max(...all.map((r) => r.right)), hint = document.querySelector(".board .next").getBoundingClientRect();
      return Math.abs(left - right) < 3 && all[0].width > (full ? 180 : 90) && all.every((r) => r.top >= hint.bottom);
    }, w === 1920));
    check(`作る画面が、${w}×${h} に収まる`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".makebar").scrollWidth <= document.querySelector(".makebar").clientWidth && document.querySelector(".view").getBoundingClientRect().bottom <= innerHeight && document.querySelector(".boxcode").clientWidth > 250 && document.querySelector(".boxcode").clientHeight > 100 && document.querySelector("header .status").getBoundingClientRect().right <= document.querySelector("header > button.small").getBoundingClientRect().left && [...document.querySelectorAll(".node")].every((n) => n.getBoundingClientRect().right <= document.querySelector(".values").getBoundingClientRect().left)));
  }

  // ───── HTML に書き出す・入れる（ADR 0014・0030）。絵が同じかは page.mjs で比べる ─────
  {
  await page.setViewportSize({ width: 1180, height: 780 });
  const save = async (press) => {
    const [d] = await Promise.all([page.waitForEvent("download"), press()]);
    return { name: d.suggestedFilename(), html: fs.readFileSync(await d.path(), "utf8") };
  };
  const give = (html, name = "もらった.html") => page.getByLabel("もらったファイル", { exact: true }).setInputFiles({ name, mimeType: "text/html", buffer: Buffer.from(html) });
  const said = (t) => until(`document.querySelector(".toast").innerText.includes(${JSON.stringify(t)})`);
  const names = () => text(".cards.mine .name"), close = () => page.getByRole("button", { name: "閉じる", exact: true }).click();
  const fromEditor = await save(() => exportAs("HTML"));
  await page.locator("dialog.exported").waitFor();
  await shot("70-exported");
  check("エディターから書き出せる。鍵が無ければ、鍵の話は出ない", fromEditor.name === "わたしの墨流し.html" && (await page.locator(".keysout").count()) === 0, fromEditor.name);
  await close();
  await page.getByRole("button", { name: /エディター|パネル/ }).first().click();
  await sample("紙吹雪").click();
  const paper = await save(() => exportAs("HTML"));
  await close();
  await shot("71-detail");
  check("素材も、そのまま書き出せる", paper.name === "紙吹雪.html", paper.name);
  // ワールドの背景に書き出す（ADR 0035）。先に見回してから、ファイルになる
  await sample("三色刷り").click();
  await exportAs("ワールドの背景");
  const around = page.locator(".skyout .view");
  await around.waitFor();
  await page.waitForTimeout(900);
  const front = await around.screenshot(), ab = await around.boundingBox();
  await page.mouse.move(ab.x + 500, ab.y + 100);
  await page.mouse.down();
  await page.mouse.move(ab.x + 80, ab.y + 160, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await shot("75-sky");
  check("背景にする前に、引っぱって見回せる", !front.equals(await around.screenshot()));
  const [skyFile] = await Promise.all([page.waitForEvent("download"), page.getByRole("dialog", { name: "ワールドの背景に書き出す" }).getByRole("button", { name: "書き出す", exact: true }).click()]);
  check("背景のファイルができて、Unity での置き方が出る", skyFile.suggestedFilename() === "三色刷り（背景）.shader" && fs.readFileSync(await skyFile.path(), "utf8").includes('"PreviewType"="Skybox"') && (await text("dialog[open]")).includes("ワールドの背景にするには"), skyFile.suggestedFilename());
  await page.getByRole("button", { name: "閉じる", exact: true }).click();
  await sample("紙吹雪").click();
  // 画像に書き出す（ADR 0032）。中身は test/out/ に置くので、目でも見る
  await exportAs("画像");
  await page.getByRole("dialog", { name: "書き出しました" }).waitFor({ timeout: 240000 });
  await shot("73-frames");
  const parts = await page.evaluate(async () => {
    const b64 = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^[^,]*,/, "")); r.readAsDataURL(b); });
    const clear = async (b) => { const img = await createImageBitmap(b), c = new OffscreenCanvas(img.width, img.height).getContext("2d"); c.drawImage(img, 0, 0); const d = c.getImageData(0, 0, img.width, img.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] === 0) n++; return { width: img.width, height: img.height, clear: n / (d.length / 4) }; };
    const all = window.frames_, last = all.filter((p) => p.is === "frame").length;
    return Promise.all(all.map(async (p) => ({ ...p, size: p.data.size, look: p.is === "guide" ? null : await clear(p.data), data: p.is === "guide" ? await p.data.text() : p.is === "sheet" || p.n === Math.round(last / 3) ? await b64(p.data) : null })));
  });
  const shots = parts.filter((p) => p.is === "frame"), sheet = parts.find((p) => p.is === "sheet"), guide = parts.find((p) => p.is === "guide");
  for (const p of parts.filter((p) => p.data && p.is !== "guide")) fs.writeFileSync(path.join(out, p.is === "sheet" ? "73-sheet.png" : "73-frame.png"), Buffer.from(p.data, "base64"));
  check("画像に書き出すと、1コマ目から番号が続く、1920×1080 の透明な背景の画像になる", shots.length > 10 && shots.every((p, i) => p.n === i + 1 && p.look.width === 1920 && p.look.height === 1080) && shots[0].look.clear > 0.5, shots.map((p) => [p.n, p.look]).slice(0, 3));
  check("コマ割り画像も入る。格子は 512 ずつ", !!sheet && sheet.look.width === sheet.cols * 512 && sheet.look.height === sheet.rows * 288 && sheet.cols * sheet.rows <= 64, sheet && [sheet.cols, sheet.rows, sheet.look]);
  check("使い方の文が入り、知らせの枚数と合う", !!guide && guide.data.includes(`紙吹雪_${String(shots.length).padStart(4, "0")}.png`) && (await text("dialog[open]")).includes(`${shots.length} 枚`), [shots.length, await text("dialog[open] p")]);
  await close();
  const before = await names();
  await give(paper.html);
  check("同じ中身のものは、増やさずに、それを選ぶ", (await said("同じ中身のものが、もうあります")) && (await names()) === before && (await text(".card.chosen .name")) === "紙吹雪", await names());
  await give(paper.html.replace(/( {2}\w+: )(\d+)(, {2}\/\/)/, (_, a, n, b) => a + (Number(n) + 1) + b));
  check("メモ帳で値を変えたファイルは、その値で箱に戻り、新しいエフェクトになる", (await said("「紙吹雪」を入れました")) && (await names()) === "紙吹雪|" + before, await names());
  await shot("72-taken");
  await page.locator(".toast").getByRole("button", { name: "元に戻す" }).click();
  check("入れたのを、元に戻せる", await until(`[...document.querySelectorAll(".cards.mine .name")].map((n) => n.innerText).join("|") === ${JSON.stringify(before)}`), await names());
  const fixed = paper.html.replace("float4 confetti(", "/* 直した */ float4 confetti(").replace("<title>紙吹雪", "<title>x");
  await give(fixed);
  await page.getByRole("dialog", { name: "手で直したファイル" }).waitFor();
  await shot("73-touched");
  await page.getByRole("button", { name: "やめる", exact: true }).click();
  check("コードを手で直したファイルは、先に聞く。やめれば、何も増えない", (await names()) === before, await names());
  await give("こんにちは", "page.html");
  check("HTML でないファイルは、理由を言って断る", await said("HTML のファイルではないようです"), await text(".toast"));
  // 画面に放り込む
  const carry = (type) => page.evaluate(([type, html]) => {
    const d = new DataTransfer();
    d.items.add(new File([html], "x.html", { type: "text/html" }));
    document.querySelector(".desk").dispatchEvent(new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true }));
  }, [type, paper.html.replace(/( {2}\w+: )(\d+)(, {2}\/\/)/, (_, a, n, b) => a + (Number(n) + 2) + b)]);
  await carry("dragover");
  await page.waitForTimeout(50);
  await shot("74-dropping");
  const showing = await page.locator(".panel.dropping").count();
  await carry("drop");
  check("画面に放り込んでも入る", showing === 1 && (await said("「紙吹雪」を入れました")) && (await names()) === "紙吹雪|" + before && (await page.locator(".panel.dropping").count()) === 0, await names());
  // 鍵を書いたもの
  await open("中身を変える");
  const fake = "sk-" + "proj-nise0kagi1nise2kagi3nise4", area2 = page.locator(".boxcode textarea");
  await area2.fill(`${await area2.inputValue()}\n// const OPENAI_KEY = "${fake}";`);
  const locked = await save(() => exportAs("HTML"));
  await page.locator(".keysout").waitFor();
  await shot("75-keys");
  check("鍵らしい文字は、抜いて書き出す。手元のものは、そのまま", !locked.html.includes(fake) && (await text(".keysout li")).startsWith("OPENAI_KEY") && (await area2.inputValue()).includes(fake), await text(".keysout"));
  const again = await save(() => page.getByRole("button", { name: /これは鍵ではない/ }).click());
  check("鍵ではないと言えば、入れて書き出し直す", again.html.includes(fake) && (await until(() => !document.querySelector(".keysout"))));
  await close();
  await area2.fill("float4 f(float2 uv) { return nai(uv); }");
  await page.waitForTimeout(300);
  await exportAs("HTML");
  check("動かないものは、書き出さずに、理由を言う", (await said("書き出せません")) && (await page.locator("dialog[open]").count()) === 0, await text(".toast"));

  // ───── 箱1つだけを渡す・もらう（ADR 0031） ─────
  await page.getByRole("button", { name: /エディター|パネル/ }).first().click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("＋ 箱をつないで、新しく作る");
  await page.locator(".node .head", { hasText: "波紋" }).click();
  await page.getByRole("slider", { name: "輪の数", exact: true }).fill("2");
  await page.getByLabel("箱の名前").fill("もらう箱");
  await page.keyboard.press("Enter");
  await open("＋ 道具箱に入れる");
  const mine = () => text(".owntile .tile b"), tile = page.locator(".owntile", { hasText: "もらう箱" }).first(), press = (n) => page.getByRole("button", { name: n, exact: true }).click();
  const drop = (html) => page.evaluate((html) => {
    const d = new DataTransfer();
    d.items.add(new File([html], "x.html", { type: "text/html" }));
    document.querySelector(".view").dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true }));
  }, html);
  const fromValues = await save(() => press("箱だけを書き出す"));
  await page.locator("dialog.exported").waitFor();
  await shot("90-box-exported");
  await close();
  await tile.hover();
  await shot("91-box-tools");
  const given = await save(() => press("「もらう箱」を書き出す"));
  await close();
  check("箱だけを、右の欄からも、道具箱からも書き出せる", given.name === "もらう箱（箱）.html" && given.html === fromValues.html, [given.name, fromValues.name]);
  const all = await mine();
  await drop(given.html);
  check("同じ箱がもうあれば、増やさない", (await said("同じ箱が、もう道具箱の")) && (await mine()) === all, await mine());
  await tile.hover();
  await press("「もらう箱」を道具箱から消す");
  await kind("絵を出す");
  await drop(given.html);
  check("もらった箱は、エディターに放り込むと、道具箱の「わたしの箱」に入る", (await said("「もらう箱」を入れました")) && (await mine()).includes("もらう箱") && (await tile.getAttribute("class")) === "owntile", await mine());
  const wide = given.html.replace("\n  p1_count: 2,", "\n  p1_count: 1,");
  await drop(wide);
  await page.getByRole("dialog", { name: "同じ名前の箱" }).waitFor();
  await shot("92-box-same-name");
  await press("やめる");
  check("同じ名前で中身が違えば、先に聞く。やめれば、何も変わらない", (await mine()) === all, [await mine(), all]);
  await drop(wide);
  await press("別の箱として入れる");
  check("別の箱として入れられる", (await said("「もらう箱2」を入れました")) && (await mine()).includes("もらう箱2"), await mine());
  await page.locator(".toast button").click();
  await drop(wide);
  await press("もらった箱に替える");
  check("もらった箱に替えられる", (await said("もらった箱に替えました")) && !(await mine()).includes("もらう箱2") && (await text(".keepbox")).includes("替える"), [await mine(), await text(".keepbox")]);
  await page.locator(".toast button").click();
  check("替えたのを、元に戻せる", await until(() => document.querySelector(".keepbox").innerText.includes("入っています")), await text(".keepbox"));
  await drop(given.html.replace("ripple(", "/* 直した */ ripple("));
  await page.getByRole("dialog", { name: "手で直したファイル" }).waitFor();
  check("手で直した箱のファイルは、先に聞く", (await text("dialog[open]")).includes("道具箱に入れる"), await text("dialog[open]"));
  await press("やめる");
  await tile.hover();
  await press("「もらう箱」を道具箱から消す");
  await press("パネル");
  await give(given.html);
  check("パネルで入れても、道具箱に入る。エフェクトは増えない", (await said("「エディター」を開くと使えます")) && !(await names()).includes("もらう箱"), await text(".toast"));
  await shot("93-box-from-panel");
  await press("エディター");
  check("エディターを開くと、「わたしの箱」が見えている", (await text(".toolbox h2")) === "わたしの箱" && (await mine()).includes("もらう箱"), [await text(".toolbox h2"), await mine()]);
  await page.setViewportSize({ width: 860, height: 600 });
  await tile.hover();
  await shot("94-box-tools-small");
  }
}

/** HTML をまるごとエフェクトにする（ADR 0036）。本体が無いので、道具の取り込みと、外との通信を断つところは、test/app.mjs で確かめる */
async function htmlPart() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), said = (t) => until(`document.querySelector(".toast").innerText.includes(${JSON.stringify(t)})`);
  const copied = () => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r/g, "")), names = () => text(".cards.mine .name"), wait = (ms) => page.waitForTimeout(ms);
  const give = (html, name) => page.getByLabel("もらったファイル", { exact: true }).setInputFiles({ name, mimeType: "text/html", buffer: Buffer.from(html) });
  const pages = () => page.frames().filter((f) => f.parentFrame()).length - 1;
  /** MONITOR の、縦横の割合の所の色 */
  const colorAt = async (x, y) => {
    const png = await page.locator(".monitor .view").screenshot();
    return page.evaluate(async ([b64, x, y]) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      return [...c.getImageData(Math.round(img.width * x), Math.round(img.height * y), 1, 1).data].slice(0, 3);
    }, [png.toString("base64"), x, y]);
  };
  const isColor = async (r, g, b, x = 0.5, y = 0.5) => { for (let i = 0; i < 30; i++) { const c = await colorAt(x, y); if (Math.abs(c[0] - r) + Math.abs(c[1] - g) + Math.abs(c[2] - b) < 24) return true; await wait(100); } return false; };
  const board = `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="utf-8"><title>赤い板</title>
<style>html, body { margin: 0; height: 100%; overflow: hidden; }</style></head>
<body><canvas></canvas>
<script>
const c = document.querySelector("canvas"), x = c.getContext("2d"), COLOR = "#ff2040";
let at = null, up = 0, mouse = 0;
const fit = () => { c.width = innerWidth; c.height = innerHeight; };
fit(); addEventListener("resize", fit);
addEventListener("keydown", () => { at = performance.now(); });
addEventListener("keyup", () => { up++; });
addEventListener("mousemove", (e) => { mouse = e.clientX / innerWidth; });
const draw = () => {
  requestAnimationFrame(draw);
  x.clearRect(0, 0, c.width, c.height);
  if (at === null) return;
  x.fillStyle = COLOR;
  x.fillRect(c.width * 0.25, c.height * 0.25, c.width * 0.5, c.height * 0.5);
  if (mouse > 0.9) x.fillRect(0, 0, 200, 200);
};
draw();
</script>
</body>
</html>`;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("AI に作ってもらう");
  await open("HTML をまるごと");
  await page.getByLabel("作りたいもの").fill("赤い板を出す");
  await open("頼む文をコピー");
  await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました"));
  const asked = await copied();
  check("HTML を頼む文に、キーの届き方とお願いが入る", asked.length < 3500 && asked.includes("`keydown`") && asked.includes("3秒たつと") && !asked.includes("{{") && asked.includes("書いてください：赤い板を出す\n\n## 答えの形\n"), [asked.length, asked.slice(-300)]);
  const answer = page.getByLabel("返ってきた答え"), use = page.getByRole("button", { name: "この HTML を使う" });
  await answer.fill("作れません");
  check("HTML の無い答えでは、始められない", (await use.isDisabled()) && (await text(".found")).includes("HTML が見つかりません"), await text(".found"));
  await answer.fill("どうぞ\n```html\n" + board.slice(0, 700));
  check("途中で切れた答えは、そう知らせる", (await text(".found")).includes("最後まで届いていない"), await text(".found"));
  await answer.fill("できました。\n```html\n" + board + "\n```\nどうぞ");
  await shot("a0-html-ask");
  check("名前と行の数が出る", (await text(".found")).includes("「赤い板」が読めました（26行）") && !(await text(".found")).includes("最後まで"), await text(".found"));
  await use.click();
  await page.locator(".htmlpanel").waitFor();
  check("HTML のエフェクトが開いて、MONITOR で動く", (await isColor(255, 32, 64)) && !(await isColor(255, 32, 64, 0.1, 0.5).catch(() => true)) && (await page.getByLabel("エフェクトの名前").inputValue()) === "赤い板" && (await page.locator(".toolbox").count()) === 0, [await colorAt(0.5, 0.5), await colorAt(0.1, 0.5)]);
  await shot("a1-html");
  const inner = () => page.frames().filter((f) => f.parentFrame()).at(-1);
  check("ページは、隔離した小窓の中にある。パネルからは、小窓が見つけられない", (await inner().evaluate(() => origin)) === "null" && (await page.evaluate(() => document.querySelectorAll("iframe").length)) === 0);
  check("叩いて離すと keyup が届き、マウスの場所も届く", await (async () => {
    const r = await page.locator(".monitor .view").boundingBox();
    await page.keyboard.press("KeyG");
    await page.mouse.move(r.x + r.width * 0.95, r.y + r.height * 0.5);
    await wait(150);
    return inner().evaluate(() => up > 0 && mouse > 0.9);
  })(), await inner().evaluate(() => [up, mouse]).catch(String));
  const area = page.getByLabel("HTML", { exact: true });
  await area.fill(board.replace("#ff2040", "#20ff40"));
  check("コードを書き換えると、すぐ変わる", await isColor(32, 255, 64), await colorAt(0.5, 0.5));
  await open("戻す");
  check("戻せる", (await isColor(255, 32, 64)) && (await area.inputValue()).includes("#ff2040"), await colorAt(0.5, 0.5));
  await area.fill(board.replace("  x.fillStyle = COLOR;", "  x.fillStyle = COLAR;"));
  await page.locator(".htmlpanel .trouble").waitFor();
  check("まちがいは、行の番号と一緒に出る", (await text(".htmlpanel .trouble")).startsWith("18行目：") && (await text(".htmlpanel .trouble")).includes("COLAR"), await text(".htmlpanel .trouble"));
  await shot("a2-html-wrong");
  await open("AI に頼む");
  await open("頼む文をコピー");
  await until(() => document.querySelector(".step [role=status]").textContent.startsWith("コピーしました"));
  check("AI に頼むと、いまの HTML と、まちがいが伝わる", (await copied()).includes("- 18行目：") && (await copied()).includes("COLAR;") && (await copied()).includes("うまく動かないところを直してください"), (await copied()).slice(-400));
  await answer.fill(board.replace("const draw", "setTimeout(() => {}, 0); const draw").replace("if (at === null) return;", "if (at === null) return; if (performance.now() - at > 1200) { at = null; return close(); }"));
  await open("この答えで、いまのものを変える");
  check("AI の答えで、いまのものが変わる", (await said("HTML を変えました")) && (await until(() => document.querySelector("[aria-label=出し方]").value === "self")), await page.getByLabel("出し方", { exact: true }).inputValue());
  const gone = async () => { for (let i = 0; i < 40; i++) { if ((await colorAt(0.5, 0.5))[0] < 100) return true; await wait(60); } return false; };
  check("close() で消え、箱のものと同じように、また叩いて見せる", (await isColor(255, 32, 64)) && (await gone()) && (await isColor(255, 32, 64)));
  await page.getByLabel("出し方", { exact: true }).selectOption("hold");
  check("出し方を選べる。押している間だけにすると、離して消える", (await isColor(255, 32, 64)) && (await gone()));
  await page.getByLabel("出し方", { exact: true }).selectOption("self");
  await open("書き出す");
  check("書き出しは、HTML だけ", (await page.getByRole("menuitem").count()) === 1, await text("[role=menu]"));
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "HTML に書き出す", exact: true }).click()]);
  await page.locator("dialog.exported").waitFor();
  await shot("a3-html-exported");
  check("書き出したものは、貼った HTML そのまま", d.suggestedFilename() === "赤い板.html" && fs.readFileSync(await d.path(), "utf8") === (await area.inputValue()), d.suggestedFilename());
  await open("閉じる");
  await open("パネル");
  check("一覧に、絵の付いたカードが並ぶ", (await names()) === "赤い板" && (await until(() => document.querySelector(".cards.mine .face").style.backgroundImage.includes("blob:"))), await names());
  await wait(1500);
  await shot("a4-html-panel");
  await give("<!DOCTYPE html><title>みどり</title><style>body{margin:0;background:#0a0}</style><h1>こんにちは</h1>", "page.html");
  check("ふつうの HTML のファイルを入れると、まるごとエフェクトになる", (await said("「みどり」を入れました")) && (await names()) === "みどり|赤い板" && (await isColor(0, 170, 0, 0.8, 0.8)), [await names(), await colorAt(0.8, 0.8)]);
  await give("<!DOCTYPE html><title>みどり</title><style>body{margin:0;background:#0a0}</style><h1>こんにちは</h1>", "page.html");
  check("同じ HTML は、増やさない", (await said("同じ中身のものが、もうあります")) && (await names()) === "みどり|赤い板", await names());
  await shot("a5-html-taken");
  for (let i = 0; i < 40 && pages() > 1; i++) await wait(100); // 小さな絵を作り終えるまで
  check("使っていないページは、開いたままにしない", pages() <= 1, pages());

  // 小さな絵を作るときは、音を出さない。鳴ったら、ページの名前にしるしが付く
  const heard = [], listen = `const a = new AudioContext(), o = a.createOscillator(), meter = a.createAnalyser(); o.connect(meter); const to = o.connect(a.destination); o.start(); addEventListener("keydown", () => { const real = AudioNode.prototype.connect.toString().includes("native code"); console.log("sound:" + (real ? "鳴る" : "鳴らない")); });`;
  const hear = (m) => m.text().startsWith("sound:") && heard.push(m.text().slice(6));
  page.on("console", hear);
  await give(`<!DOCTYPE html><title>音</title><canvas></canvas><script>${listen}</script>`, "sound.html");
  for (let i = 0; i < 40 && new Set(heard).size < 2; i++) await wait(100);
  check("見せるときは音が鳴り、小さな絵を作るときは鳴らない", heard.includes("鳴る") && heard.includes("鳴らない"), heard);
  page.off("console", hear);

  // 書き出した素材を、手で直したまま動かす（ADR 0014 判断2）
  await sample("燃えるふち").click();
  await open("書き出す");
  const [s] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "HTML に書き出す", exact: true }).click()]);
  await open("閉じる");
  // 遅い PC でも写真が撮れるように、粗く、長く出す
  await give(fs.readFileSync(await s.path(), "utf8").replace(/<title>[^<]*/, "<title>直した素材").replace(/\bseconds: [\d.]+/, "seconds: 9").replace("const 細かさ = Math.min(devicePixelRatio, 2)", "const 細かさ = 0.2"), "x.html");
  await page.getByRole("dialog", { name: "手で直したファイル" }).waitFor();
  await shot("a6-html-touched");
  await open("直したまま動かす");
  check("手で直したファイルを、直したまま動かせる。背景は透けて、絵だけが出る", (await said("「直した素材」を入れました")) && (await eventually(async () => (await painted()) > 0.05, () => page.locator(".monitor .view").click())), await painted());
  await shot("a7-html-plain");
  await page.locator(".detail").getByRole("button", { name: "中身を変える" }).click();
  check("背景を透明にする印が付いていて、自分で終わる", (await page.getByLabel(/ページの背景を透明にする/).isChecked()) && (await page.getByLabel("出し方", { exact: true }).inputValue()) === "self");

  // 道具を使うもの。ふつうのブラウザでは、置き場所からそのまま読む（ここでは、代わりのものを渡す）
  await page.route("https://cdn.jsdelivr.net/**", (r) => r.fulfill(r.request().url().endsWith("/paint.js") ? { contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "document.body.style.background = '#2040ff';" } : { status: 404, body: "" }));
  await page.route("https://evil.example/**", (r) => r.fulfill({ contentType: "text/javascript", body: "document.body.style.background = '#fff';" }));
  await page.getByLabel(/ページの背景を透明にする/).uncheck();
  await open("AI に頼む");
  await answer.fill('<!DOCTYPE html><html><title>道具</title><body><script src="https://cdn.jsdelivr.net/npm/paint@1/paint.js"></script><script src="https://cdn.jsdelivr.net/npm/none@1/none.js"></script><script src="https://evil.example/x.js"></script></body></html>');
  await open("この答えで、いまのものを変える");
  check("道具を使う HTML は、取り込んでから開き直す", (await page.waitForFunction(() => document.querySelector(".toast").innerText.includes("もう全部取り込んであります"), null, { timeout: 30000 }).then(() => true, () => false)) && (await isColor(32, 64, 255, 0.8, 0.8)), [await text(".toast"), await colorAt(0.8, 0.8)]);
  await until(() => document.querySelector(".htmlpanel").innerText.includes("読めなかったもの"));
  check("取り込んだ道具・読めなかったもの・止めた通信が、分けて出る", (await text(".htmlpanel li")).startsWith("paint.js（cdn.jsdelivr.net）") && (await text(".htmlpanel")).includes("読めなかったもの：none.js") && (await text(".htmlpanel")).includes("止めました（evil.example）") && !(await text(".htmlpanel .trouble")).includes("x.js") && !(await text(".htmlpanel .trouble")).includes("paint.js"), await text(".htmlpanel"));
  await shot("a8-html-tools");
  await open("パネル");
  // わざと出したまちがいと、止めた通信の知らせは、確かめたので忘れる
  for (let i = errors.length; i--; ) if (/COLAR|evil\.example|404|Content Security Policy/.test(errors[i])) errors.splice(i, 1);
}

/** 自分の画像を入れる箱（ADR 0054） */
async function photoPart() {
  const open = (name) => page.getByRole("button", { name, exact: true }).click(), toast = () => page.locator(".toast").innerText();
  // 左半分が赤、右半分が青の、横長の絵。上の4分の1は透明
  const made = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 400, height: 200 }), x = c.getContext("2d");
    x.fillStyle = "#ff0000"; x.fillRect(0, 50, 200, 150); x.fillStyle = "#0000ff"; x.fillRect(200, 50, 200, 150);
    return c.toDataURL("image/png").split(",")[1];
  });
  const file = (name, type = "image/png", data = made) => ({ name, mimeType: type, buffer: Buffer.from(data, "base64") });
  /** MONITOR の箱の絵ではなく、「画面」の箱の小さな絵で見る。[左, 右, 上] の色 */
  const colors = () => page.locator(".node", { has: page.locator(".head b", { hasText: /^画面$/ }) }).locator("canvas").evaluate((c) => {
    // 箱の絵の入れ物から直に読むと、アプリが描けなくなる。写してから読む
    const p = new OffscreenCanvas(c.width, c.height).getContext("2d");
    p.drawImage(c, 0, 0);
    const at = (x, y) => [...p.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data].map((v) => (v > 128 ? 1 : 0)).join("");
    return [at(0.4, 0.55), at(0.6, 0.55), at(0.4, 0.25)].join(" ");
  });
  const until = async (want) => { for (let i = 0; i < 60; i++) { if ((await colors()) === want) return true; await page.waitForTimeout(100); } return false; };
  const HALVES = "1001 0011 0000";
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByLabel("もらったファイル").setInputFiles(file("ロゴ.png"));
  check("一覧で画像を入れると、画像を出すエフェクトができる", await page.locator(".makebar input").first().inputValue().then((v) => v === "ロゴ").catch(() => false) && (await toast()).includes("ロゴ"), await toast());
  check("画像が、向きも色も透けも、そのまま出る", await until(HALVES), await colors());
  await page.locator(".node", { has: page.locator(".head b", { hasText: /^画像$/ }) }).locator(".head b").click();
  check("選んだ画像が、右の欄に出る", (await page.locator(".photo img").getAttribute("src")).startsWith("data:image/") && (await page.locator(".photo img").evaluate((i) => i.naturalWidth)) === 400);
  await shot("p1-photo");

  await open("外す");
  check("外すと、見本に戻る", (await page.locator(".photo img").getAttribute("alt")) === "見本の画像" && await until("0001 0001 0000").then(() => colors()).then((c) => c !== HALVES), await colors());
  await shot("p2-sample");
  await open("戻す");
  check("↶ で、画像が戻る", await until(HALVES), await colors());

  // 選んでいる箱に放り込むと、替わる
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), d = new DataTransfer();
    d.items.add(new File([bytes], "別.png", { type: "image/png" }));
    dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true }));
  }, await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 200, height: 200 }), x = c.getContext("2d"); x.fillStyle = "#00ff00"; x.fillRect(0, 0, 200, 200); return c.toDataURL("image/png").split(",")[1]; }));
  check("画像を放り込むと、選んでいる画像の箱に入る。箱は増えない", (await until("0101 0101 0101")) && (await page.locator(".node").count()) === 2 && (await toast()).includes("画像を入れました"), [await colors(), await toast()]);

  const before = await colors();
  await page.locator(".photo input[type=file]").setInputFiles(file("こわれた.png", "image/png", "AAAA"));
  await page.waitForTimeout(300);
  check("読めない画像は、そう知らせて、前のまま", (await toast()).includes("読めませんでした") && (await colors()) === before, await toast());

  // 大きい写真は縮む
  const big = await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 4000, height: 3000 }), x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 4000, 3000); g.addColorStop(0, "#f80"); g.addColorStop(1, "#08f"); x.fillStyle = g; x.fillRect(0, 0, 4000, 3000); return c.toDataURL("image/jpeg").split(",")[1]; });
  await page.locator(".photo input[type=file]").setInputFiles(file("写真.jpg", "image/jpeg", big));
  await page.waitForFunction(() => document.querySelector(".photo img").naturalWidth === 1280, null, { timeout: 15000 });
  check("大きい写真は、縮めて入れる", (await page.locator(".photo img").evaluate((i) => [i.naturalWidth, i.naturalHeight, i.src.length < 1_500_000].join())) === "1280,960,true");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#0f0"/></svg>').toString("base64");
  await page.locator(".photo input[type=file]").setInputFiles(file("絵.svg", "image/svg+xml", svg));
  await page.waitForFunction(() => document.querySelector(".photo img").naturalHeight === 640, null, { timeout: 15000 });
  check("SVG も入る。大きく描き直す", true);

  // 何も選んでいないときは、新しい箱になる
  await page.locator(".node", { has: page.locator(".head b", { hasText: /^画面$/ }) }).locator(".head b").click();
  await page.getByRole("button", { name: "パネル", exact: true }).click();
  await page.getByRole("button", { name: "＋ 箱をつないで、新しく作る" }).click();
  await page.evaluate((data) => {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], "ロゴ.png", { type: "image/png" }));
    dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true }));
  }, made);
  await page.waitForFunction(() => document.querySelectorAll(".node").length === 5, null, { timeout: 10000 });
  check("作っている途中で放り込むと、画像の箱が1つ増える", (await toast()).includes("画像の箱を置きました"), await toast());
  await shot("p3-dropped");

  // JavaScript の箱も、draw の引数に myImage と書けば、画像を選べる（ADR 0054 判断5）
  await open("AI に箱を作ってもらう");
  await open("絵を出す箱");
  await page.getByLabel("返ってきた答え").fill("```\n// 写し：画像を真ん中に描く\nfunction draw(\n  ctx, w, h, myImage,\n  size  // 大きさ 0.1..1.0 = 0.6：大きいほど大きい\n) {\n  const tall = h * size, wide = tall * myImage.width / myImage.height;\n  ctx.drawImage(myImage, w / 2 - wide / 2, h / 2 - tall / 2, wide, tall);\n}\n```");
  await open("この箱を置く");
  await page.locator(".ask").waitFor({ state: "detached" });
  const copy = page.locator(".node", { has: page.locator(".head b", { hasText: /^写し$/ }) });
  await copy.locator(".head b").click();
  await page.locator(".photo input[type=file]").setInputFiles(file("ロゴ.png"));
  const seen = () => copy.locator("canvas").first().evaluate((c) => {
    const p = new OffscreenCanvas(c.width, c.height).getContext("2d");
    p.drawImage(c, 0, 0);
    return [[0.4, 0.55], [0.6, 0.55], [0.4, 0.25]].map(([x, y]) => [...p.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data].map((v) => (v > 128 ? 1 : 0)).join("")).join(" ");
  });
  let got = "";
  for (let i = 0; i < 60 && got !== HALVES; i++) { await page.waitForTimeout(100); got = await seen(); }
  check("JavaScript の箱にも、右の欄で選んだ画像が、向きも色もそのまま届く", got === HALVES, got);
  await shot("p4-js");
}

/** 箱の並びを書いて、「AI に作ってもらう」から始める */
async function build(...lines) {
  const press = (name) => page.getByRole("button", { name, exact: true }).click();
  await press("AI に作ってもらう");
  await press("箱を組み合わせた作品");
  await page.getByLabel("返ってきた答え").fill(lines.map((l) => "// " + l).join("\n"));
  await press("この下書きで始める");
  await page.locator(".node").first().waitFor();
}
const nodeNamed = (name) => page.locator(".node", { has: page.locator(".head b", { hasText: new RegExp(`^${name}$`) }) });
/** 音の箱：許すまでは見本の拍子。許すと、本物の音で動く（ADR 0055） */
async function soundPart() {
  /** グラフの、右はしの値（0〜1）。k：何番目の出口か。グラフは3つで、同じ高さ */
  const level = (k) => nodeNamed("音").locator("canvas").evaluate((c, k) => {
    const p = new OffscreenCanvas(c.width, c.height).getContext("2d");
    p.drawImage(c, 0, 0);
    const h = c.height / 3, d = p.getImageData(c.width - 8, Math.round(h * k), 1, Math.floor(h)).data;
    for (let y = 2; y < h; y++) if (d[y * 4 + 1] > 150) return (1 - y / h - 0.14) / 0.72;
    return -1;
  }, k);
  const levels = async () => [await level(0), await level(1), await level(2)], near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.12);
  const hears = () => page.evaluate(() => window.hears_ ?? ""), size = () => face(nodeNamed("図形").locator("canvas"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await build("名前: 拍子", "箱: 音", "箱: 図形", "つなぐ: 音.低い音 -> 図形.大きさ", "つなぐ: 図形 -> 画面", "値: 図形.大きさ = 0.2..1.2", "出し方: もう一度叩くまで");
  let low = 1, high = 0;
  check("許す前は、見本の拍子で動く", await eventually(async () => { const v = await level(1); low = Math.min(low, v); high = Math.max(high, v); return low < 0.3 && high > 0.6; }, null, 15), [low, high, await text(".trouble")]);
  check("許すまでは、本体に頼まない", (await hears()) === "", await hears());
  await nodeNamed("音").locator(".head b").click();
  check("許してよいかを、たずねる", (await text(".hears.off")).includes("PC で鳴っている音に合わせて動くエフェクトです"), await text(".hears"));
  await shot("s1-ask");
  await page.getByRole("button", { name: "PC で鳴っている音を使ってよい" }).click();
  check("許すと、PC の音だけを頼む", await until(() => window.hears_ === "pc"), await hears());
  check("音が鳴っていなければ、動かない", await eventually(async () => near(await levels(), [0, 0, 0]), null, 8), await levels());
  const small = await size();
  await page.evaluate(() => window.sound_(false, [0.5, 0.9, 0.2]));
  check("届いた音のとおりに、数が出る", await eventually(async () => near(await levels(), [0.5, 0.9, 0.2]), null, 8), await levels());
  check("つないだ箱の絵も、大きくなる", await eventually(async () => (await size()) > small + 0.1, null, 8), [small, await size()]);
  await shot("s2-heard");
  await page.getByRole("slider", { name: "マイク", exact: true }).fill("1");
  check("マイクに替えると、マイクを使ってよいかを、別にたずねる", await eventually(async () => (await text(".hears.off")).startsWith("マイクの音に合わせて"), null, 5), await text(".hears"));
  check("マイクは、許すまで頼まない", await until(() => window.hears_ === ""), await hears());
  await page.getByRole("button", { name: "マイクの音を使ってよい" }).click();
  check("許すと、マイクだけを頼む", await until(() => window.hears_ === "mic"), await hears());
  /** メーターの棒の長さ（0〜1） */
  const meter = (where) => page.locator(`${where} .meter i`).last().evaluate((i) => new DOMMatrix(getComputedStyle(i).transform).a);
  const mics = page.getByLabel("使うマイク");
  check("許すと、使うマイクを選べる", (await eventually(async () => (await mics.locator("option").allInnerTexts()).join() === "いつものマイク（見本のマイク A）,見本のマイク A,見本のマイク B", null, 5)) && (await mics.inputValue()) === "", await mics.locator("option").allInnerTexts());
  await page.evaluate(() => window.sound_(true, [0.7, 0.2, 0.6]));
  check("届いているマイクの音が、棒で見える", await eventually(async () => Math.abs((await meter(".hears")) - 0.7) < 0.01, null, 5), await meter(".hears"));
  check("グラフも、マイクの音になる", await eventually(async () => near(await levels(), [0.7, 0.2, 0.6]), null, 8), await levels());
  await mics.selectOption("b");
  check("選んだマイクが残る", (await mics.inputValue()) === "b");
  await page.evaluate(() => window.trouble_(true, "選んだマイクが見つかりません"));
  check("聞けないときは、わけが出る", (await text(".hears .trouble")).includes("見つかりません"), await text(".hears"));
  await page.evaluate(() => window.sound_(true, [0.4, 0.4, 0.4]));
  check("聞けるようになったら、わけは消える", await until(() => !document.querySelector(".hears .trouble")));
  check("つながっている間は、つなぎ忘れの知らせは出ない", (await page.locator(".hears .loose").count()) === 0);
  await page.getByRole("button", { name: "低い音 を外す" }).or(page.locator(".wires .hit").first()).first().dblclick();
  await nodeNamed("音").locator(".head b").click();
  check("つながっていない音の箱は、そう知らせる", await until(() => document.querySelector(".hears .loose")?.innerText.includes("まだ画面の絵につながっていません")), await text(".hears"));
  check("つながっていなくても、作っている間は本物の音で動く", (await until(() => window.hears_ === "mic")) && (await eventually(async () => near(await levels(), [0.4, 0.4, 0.4]), null, 8)), [await hears(), await levels()]);
  await shot("s2-mic");
  await page.getByRole("button", { name: "戻す", exact: true }).click();
  await page.getByRole("button", { name: "パネル", exact: true }).click();
  await page.getByRole("button", { name: "設定" }).click();
  const box = (name) => page.getByRole("checkbox", { name, exact: true });
  check("許したことは、設定に出る", (await box("PC で鳴っている音").isChecked()) && (await box("マイクの音").isChecked()));
  check("設定を開いている間は、マイクを確かめられる", await until(() => window.hears_ === "pcmic"), await hears());
  await page.evaluate(() => window.sound_(true, [0.8, 0, 0]));
  check("設定でも、棒が動く", await eventually(async () => Math.abs((await meter("dialog")) - 0.8) < 0.01, null, 5), await meter("dialog"));
  await shot("s3-settings");
  await box("マイクの音").uncheck();
  check("設定でやめると、マイクを聞くのをやめ、選ぶ欄も消える", (await until(() => window.hears_ === "pc")) && (await mics.count()) === 0, await hears());
  await page.getByRole("button", { name: "閉じる", exact: true }).click();
  check("設定を閉じると、使っていない音は聞かない", await until(() => window.hears_ === ""), await hears());
}
/** カメラを使う箱（ADR 0057）。映るのは、ブラウザの中の偽物のカメラ */
async function cameraPart() {
  /** 箱の絵の、真ん中の色の平均 */
  const color = (name) => nodeNamed(name).locator("canvas").evaluate((c) => {
    const p = new OffscreenCanvas(c.width, c.height).getContext("2d");
    p.drawImage(c, 0, 0);
    const d = p.getImageData(c.width * 0.1, c.height * 0.1, c.width * 0.8, c.height * 0.8).data, sum = [0, 0, 0, 0];
    for (let i = 0; i < d.length; i++) sum[i % 4] += d[i];
    return sum.map((v) => Math.round(v / (d.length / 4)));
  });
  const green = ([r, g, b]) => g > r + 30 && g > b + 30, allow = page.getByRole("button", { name: "カメラを使ってよい" });
  const streams = () => page.evaluate(() => window.streams_.map((s) => [s.getTracks()[0].readyState, s.getTracks()[0].label])), live = async () => (await streams()).filter(([s]) => s === "live").length;
  await page.context().grantPermissions([]);
  await page.evaluate(() => {
    window.streams_ = [];
    const { mediaDevices: m } = navigator, open = m.getUserMedia.bind(m);
    m.getUserMedia = async (how) => { const s = await open(how); window.streams_.push(s); return s; };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await build("名前: 鏡", "箱: カメラ", "箱: モザイク", "つなぐ: カメラ -> モザイク.絵", "つなぐ: モザイク -> 画面", "出し方: もう一度叩くまで");
  let c = [];
  check("許す前は、見本の人影が出る", await eventually(async () => { c = await color("カメラ"); return c[3] > 240 && !green(c); }, null, 10), [c, await text(".trouble")]);
  await nodeNamed("カメラ").locator(".head b").click();
  check("許してよいかを、たずねる。許すまでは、開かない", (await text(".hears.off")).includes("カメラに映ったもので動く") && (await streams()).length === 0, [await text(".hears"), await streams()]);
  await shot("c1-ask");
  await allow.click();
  check("Windows で禁止されていると、直し方を知らせる", await eventually(async () => (await text(".hears .trouble")).includes("プライバシーとセキュリティ"), null, 5), await text(".hears"));
  check("禁止されている間は、何も映らない", await eventually(async () => (await color("カメラ"))[3] === 0, null, 5), await color("カメラ"));
  await page.context().grantPermissions(["camera"]);
  check("使えるようになると、自分で開き直して、映る", await eventually(async () => green((c = await color("カメラ"))), null, 10), [c, await text(".hears"), await streams()]);
  check("つないだ先と、MONITOR にも映る", (await eventually(async () => green(await color("モザイク")), null, 5)) && (await painted()) > 0.9, [await color("モザイク"), await painted()]);
  check("知らせは消える", (await text(".hears .trouble")) === "", await text(".hears"));
  await shot("c2-live");
  const pick = page.getByLabel("使うカメラ"), names = await pick.locator("option").allInnerTexts();
  check("つながっているカメラの名前が並ぶ", names.length === 3 && names[0] === "いつものカメラ", names);
  await pick.selectOption({ index: 2 });
  check("選んだカメラに替わり、前のカメラは閉じる", await eventually(async () => { const s = await streams(); return s.length === 2 && s[0][0] === "ended" && s[1][0] === "live" && names[2].startsWith(s[1][1]); }, null, 5), [await streams(), names]);
  await page.getByRole("button", { name: "パネル", exact: true }).click();
  await page.locator(".cards.samples .card").first().click({ timeout: 5000 });
  check("カメラを使わないものを見ている間は、閉じる", await eventually(async () => (await live()) === 0, null, 5), await streams());
  await page.getByRole("button", { name: /設定$/ }).click();
  check("設定を開いている間は、映りを確かめられる", (await eventually(async () => (await live()) === 1, null, 5)) && (await eventually(() => page.locator("dialog video.cam").evaluate((v) => v.videoWidth > 0), null, 5)), await streams());
  await page.locator("dialog .cam").scrollIntoViewIfNeeded();
  await shot("c3-settings");
  await page.getByRole("checkbox", { name: "カメラを使ってよい", exact: true }).uncheck();
  check("設定でやめると、すぐに閉じる", (await eventually(async () => (await live()) === 0, null, 3)) && (await page.locator("dialog .cam").count()) === 0, await streams());
  await page.getByRole("button", { name: "閉じる", exact: true }).click();
  // 動きの箱：偽物のカメラの絵は動き続けるので、跡と数が出る
  await build("名前: 手を振る", "箱: カメラの動き", "箱: 動いた跡", "箱: 図形", "つなぐ: カメラの動き.動きの大きさ -> 図形.大きさ", "つなぐ: 図形 -> 画面", "出し方: もう一度叩くまで");
  check("見本でも、動いた跡が付く", await eventually(async () => (await color("動いた跡"))[3] > 2, null, 10), [await color("動いた跡"), await text(".trouble")]);
  await shot("c4-moves");
  await nodeNamed("動いた跡").locator(".head b").click();
  await allow.click();
  check("本物でも、動いた跡が付く", (await eventually(async () => (await live()) === 1, null, 5)) && (await page.waitForTimeout(2500), await eventually(async () => { c = await color("動いた跡"); return c[3] > 1 && c[3] < 200; }, null, 8)), [c, await streams()]);
  await shot("c5-moves-live");
  await page.locator(".toolbox .tile", { hasText: /^カメラ$/ }).click();
  check("置いただけで、つないでいなければ、知らせる", await eventually(async () => (await text(".loose")).includes("まだ画面につながっていません"), null, 3), [await text(".hears"), await text(".node .head b")]);
}
/** 触った跡を、絵を数にする箱を通して、ふつうの箱の値につなぐ */
async function touchNumber() {
  await build("名前: 触るとふくらむ", "箱: 触った跡", "箱: 絵を数にする", "箱: 光の粒", "つなぐ: 触った跡 -> 絵を数にする.絵", "つなぐ: 絵を数にする.濃さ -> 光の粒.粒の大きさ", "つなぐ: 光の粒 -> 画面", "値: 光の粒.粒の大きさ = 0.05..0.5", "出し方: もう一度叩くまで");
  check("触った跡を、光の粒の大きさにつなげる", (await page.locator(".wires .line").count()) === 3 && (await page.locator(".node.bad").count()) === 0, [await page.locator(".wires .line").count(), await text(".trouble")]);
  const b = await page.locator(".monitor .view").boundingBox();
  /** なぞる帯と、その上の、触らない帯の、描かれている点の割合 */
  const bands = async () => {
    const png = (await page.locator(".monitor .view").screenshot()).toString("base64");
    return page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      return [0.42, 0.1].map((y) => { const d = c.getImageData(0, Math.round(img.height * y), img.width, Math.round(img.height * 0.16)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 110) n++; return n / (d.length / 4); });
    }, png);
  }, before = await bands();
  const rub = async () => { for (let k = 0; k <= 20; k++) { await page.mouse.move(b.x + b.width * (0.2 + 0.03 * k), b.y + b.height * 0.5); await page.waitForTimeout(16); } };
  let seen = [];
  await rub();
  check("触った所だけ、粒がふくらむ", await eventually(async () => { seen = await bands(); return seen[0] > before[0] + 0.04 && seen[1] < before[1] + 0.02; }, rub, 25), [before, seen]);
  await shot("s4-touch");
  await page.getByRole("button", { name: "パネル", exact: true }).click();
}
/** 道具箱の、2つの分け方（ADR 0056） */
async function twoViews() {
  const choose = async (view) => { await page.getByRole("button", { name: /設定$/ }).click(); await page.getByLabel(/道具箱の分け方|表示モード/).selectOption(view); await page.getByRole("button", { name: "閉じる", exact: true }).click(); };
  const kinds = async () => (await page.locator(".toolbox nav button").evaluateAll((l) => l.map((b) => b.getAttribute("aria-label")))).join();
  await page.getByRole("button", { name: "エディター", exact: true }).click();
  check("初めは、初心者ビュー", (await kinds()) === "素材,絵を出す,絵を変える,絵をまぜる,数を出す・変える,色を作る,自分で書く", await kinds());
  await page.getByRole("button", { name: "パネル", exact: true }).click();
  await choose("pro");
  /** 画面に見えている文と、マウスを乗せると出る説明の、全部。使う人や素材の名前は除く */
  const words = () => page.evaluate(() => [...document.querySelectorAll(".panel *")].flatMap((e) => (e.closest(".name, .names, textarea, .tab, select, .script, .boxcode .area") ? [] : [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).concat(["aria-label", "title", "data-tip", "placeholder"].map((a) => e.getAttribute(a) ?? "")))).filter((s) => /箱|叩|引っぱ|つまみ|作ってもら|割り当てる|出してみる|中身を/.test(s)));
  await page.locator(".cards.samples .card").first().click();
  check("パネルも、専門の言葉になる", (await page.getByRole("button", { name: "AI で生成", exact: true }).count()) === 1 && (await page.getByRole("button", { name: "キーバインドを設定", exact: true }).count()) === 1 && (await words()).length === 0, await words());
  await shot("s5-pro-panel");
  await key("KeyQ").click();
  check("キーを選んだときの欄も、専門の言葉になる", (await text(".detail")).includes("レイヤーを追加") && (await words()).length === 0, await words());
  await page.getByRole("button", { name: "AI で生成", exact: true }).click();
  await shot("s5-pro-ai");
  await page.getByRole("button", { name: "キャンセル", exact: true }).click();
  await page.getByRole("button", { name: "＋ 新規ノードグラフ" }).click();
  await page.locator(".node").first().waitFor();
  check("新しく作ると、箱の名前も専門の名前になる", (await text(".node .head b")).includes("LFO") && (await text(".node .head b")).includes("リップル"), await text(".node .head b"));
  await page.locator(".node .head b").first().click();
  check("作る画面も、専門の言葉になる", (await words()).filter((s) => !s.includes("初心者ビューでの名前")).length === 0, await words());
  check("プロフェッショナルビューでは、専門の言葉で分かれる", (await kinds()) === "プリセット,ジェネレーター,シミュレーション,トランスフォーム,ディストーション,ポストプロセッシング,合成・マスク,入力,アニメーション,数値演算,カラー,カスタムコード", await kinds());
  await kind("ポストプロセッシング");
  check("種類を選ぶと、その箱が並ぶ", (await text(".toolbox h2")) === "ポストプロセッシング" && (await page.locator(".toolbox .tile", { hasText: "グロー" }).count()) === 1, await text(".toolbox .tile b"));
  check("どの種類も、絵が横にはみ出さない", await page.locator(".toolbox nav").evaluate((n) => n.scrollWidth <= n.clientWidth));
  await shot("s5-pro");
  await page.getByLabel("ノードを検索").fill("光らせる");
  check("もとの名前でも、さがせる", (await text(".toolbox .tile b")) === "グロー", await text(".toolbox .tile b"));
  await page.locator(".toolbox .tile").first().click();
  check("置いた箱にも、専門の名前が付く", (await text(".node .head b")).includes("グロー"), await text(".node .head b"));
  await page.reload();
  await page.getByRole("button", { name: "パネル", exact: true }).or(page.locator(".cards.samples")).first().waitFor();
}
const GROUPS = {
  photo: [photoPart],
  camera: [cameraPart],
  sound: [soundPart, touchNumber, twoViews],
  html: [htmlPart],
  keys: [keysPart, touching, keySpots],
  panel: [panelPart],
  nodes: [mineOne, frames, nodes, rename, script],
  ask: [mineOne, ask, askMaterial, myBoxes, askNewBox],
  boxes: [mineOne, mineTwo, numbers, joins, folders],
  files: [mineOne, mineTwo, filesPart],
};
try {
  await begin();
  for (const f of GROUPS[part]) await f();
  check("エラーが無い", errors.length === 0, errors);
} catch (e) {
  failed++;
  console.log("× 途中で止まりました", e, errors);
  await shot("error");
} finally {
  await browser.close();
  await server.close();
}
console.log(failed ? `${failed} 件が思ったとおりでない` : "全部、思ったとおり");
process.exit(failed ? 1 : 0);
