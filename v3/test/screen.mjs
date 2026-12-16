// 画面を出さない Edge で、まとめた画面（dist/）を開いて確かめる。本体（Rust）は無いので、studio/browser.ts が代わりをする。
// 使い方：npm run web && npm run test:screen　（test/out/ に、画面の写真が残る）
import { chromium } from "playwright-core";
import { preview } from "vite";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "test/out");
fs.mkdirSync(out, { recursive: true });
const server = await preview({ root, configFile: false, logLevel: "warn", preview: { port: 4179, strictPort: true, host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "msedge" });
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
const text = async (s) => (await page.locator(s).allInnerTexts()).join("|");
const shot = (name) => page.screenshot({ path: path.join(out, name + ".png") });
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

try {
  await page.goto("http://127.0.0.1:4179/");
  await page.waitForFunction(() => document.querySelectorAll(".face[style*=blob]").length === 5, null, { timeout: 20000 });
  check("見本5つの小さな絵ができる", true);
  check("初めの割り当て", (await text(".k:not(.empty)")).replace(/\s+/g, " ") === "A 打ち上げ花火|S 落雷|D 画面が割れる|F ドン！|G ためて放つ", await text(".k:not(.empty)"));
  check("キーは68個", (await page.locator(".k").count()) === 68, await page.locator(".k").count());
  await shot("1-first");

  const quiet = await painted();
  await page.evaluate(() => addEventListener("message", ({ data }) => { if (data.t === "off" && data.stat?.frames) window.drawn = [data.stat.width, data.stat.height]; }));
  for (const [i, name] of ["打ち上げ花火", "落雷", "画面が割れる", "ドン！", "ためて放つ"].entries()) {
    await page.locator(".card").nth(i).click();
    await page.waitForTimeout(i === 1 ? 90 : 550);
    const on = await painted();
    check(`${name}が、MONITOR に出る`, on > 0.004, on);
  }
  await page.waitForTimeout(4200);
  const [drawn, view] = await page.evaluate(() => { const v = document.querySelector(".monitor .view"); return [window.drawn, [v.clientWidth, v.clientHeight]]; });
  check("描く面が、MONITOR と同じ大きさ（つぶれていない）", !!drawn && drawn.every((n, i) => Math.abs(n - view[i]) <= 1), [drawn, view]);
  check("時間がたつと、消える", (await painted()) <= quiet + 0.0005, [quiet, await painted()]);

  await page.locator(".card").nth(0).click();
  await page.getByRole("button", { name: "キーに割り当てる", exact: true }).click();
  check("キーを待っている間は、エフェクトを出さない", await until(() => document.querySelector(".status").textContent === "割り当てるキーを待っています"), await text(".status"));
  await page.keyboard.press("KeyJ");
  check("本物のキーで割り当てる", (await text("[data-key=KeyJ]")).includes("打ち上げ花火"));
  check("出るキーが分かる", (await text(".card .keys")).startsWith("A J|"), await text(".card .keys"));

  await page.locator(".card").nth(1).dragTo(key("Space"));
  check("引っぱって割り当てる", (await text("[data-key=Space]")).includes("落雷"));
  await key("Space").dragTo(key("KeyA"));
  check("キーからキーへ引っぱると、入れ替わる", (await text("[data-key=Space]")).includes("花火") && (await text("[data-key=KeyA]")).includes("落雷"));
  const onKey = (code) => key(code).getAttribute("title"), onA = () => onKey("KeyA"), undo = page.locator(".toast").getByRole("button", { name: "元に戻す" });
  await page.locator(".card").nth(3).dragTo(key("KeyA"));
  check("入っているキーに引っぱると、重なる", (await onA()) === "ドン！ ＋ 落雷" && (await text("[data-key=KeyA] .count")) === "2", await onA());
  const boxes = page.frames().find((f) => f.parentFrame());
  const fronts = () => boxes.evaluate(() => [...document.querySelectorAll("canvas")].map((c) => Number(c.style.zIndex)));
  await page.waitForTimeout(150);
  const z = await fronts(); // 並びは見本の順：花火・落雷・割れる・ドン！・ためて放つ
  check("MONITOR では、あとから重ねたものが一番手前に、全部出る", z[3] === Math.max(...z) && z[1] === z[3] - 1, z);
  check("キーに、両方の名前と絵が出る", (await text("[data-key=KeyA] .names > span")) === "ドン！|＋落雷" && (await key("KeyA").evaluate((k) => k.style.backgroundImage.split("blob:").length)) === 3, await text("[data-key=KeyA] .names > span"));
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
  check("一覧は、上が手前", (await names()) === "ドン！|落雷", await names());
  await pull(1, 0, async () => {
    await page.waitForTimeout(250);
    const [a, b] = [await row(0).boundingBox(), await row(1).boundingBox()];
    check("つかんでいる間に、ほかの行がよける", b.y < a.y, [a, b]);
    await shot("2-moving");
  });
  check("つかんで動かすと、順番が変わる", (await names()) === "落雷|ドン！" && (await onA()) === "落雷 ＋ ドン！", [await names(), await onA()]);
  await page.waitForTimeout(150);
  const z2 = await fronts();
  check("並べ替えたとおりに、手前に出る", z2[1] === Math.max(...z2) && z2[3] === z2[1] - 1, z2);
  await page.locator(".layers .grip").nth(0).press("ArrowDown");
  check("矢印キーでも、順番が変わる", (await names()) === "ドン！|落雷", await names());
  await undo.click();
  check("並べ替えを、元に戻す", (await names()) === "落雷|ドン！", await names());
  await pull(0, 1);
  check("上から下へも動かせる", (await names()) === "ドン！|落雷", await names());
  await page.setViewportSize({ width: 1180, height: 780 });
  await page.locator(".card").nth(3).dragTo(key("KeyA"));
  check("同じものは、2つ入らない", (await onA()) === "ドン！ ＋ 落雷" && (await text(".toast")).includes("もう"), await text(".toast"));
  await page.getByRole("button", { name: "＋ 重ねて出す" }).click();
  await page.locator(".card").nth(0).click();
  check("ボタンから重ねる", (await onA()) === "打ち上げ花火 ＋ ドン！ ＋ 落雷", await onA());
  await undo.click();
  check("重ねたのを、元に戻す", (await onA()) === "ドン！ ＋ 落雷", await onA());
  await page.locator(".card").nth(2).click();
  await page.getByRole("button", { name: "キーに割り当てる", exact: true }).click();
  await page.keyboard.press("KeyA");
  check("本物のキーで選んでも、重なる", (await onA()) === "画面が割れる ＋ ドン！ ＋ 落雷", await onA());
  await page.getByRole("button", { name: "ほかのものに替える" }).click();
  await page.locator(".card").nth(4).click();
  check("ほかのものに替える", (await onA()) === "ためて放つ", await onA());
  await undo.click();
  await page.getByRole("button", { name: "外す", exact: true }).last().click();
  check("外す", (await onA()) === "画面が割れる ＋ ドン！", await onA());
  await undo.click();
  check("元に戻す", (await onA()) === "画面が割れる ＋ ドン！ ＋ 落雷", await onA());

  await key("KeyA").screenshot({ path: path.join(out, "2-key3.png") });
  await page.getByRole("button", { name: "セットを足す" }).click();
  check("足したセットは空", (await page.locator(".k:not(.empty)").count()) === 0);
  await page.getByRole("button", { name: "名前を変える" }).click();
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
  check("最初に戻す", (await text(".k:not(.empty)")).replace(/\s+/g, " ").startsWith("A 打ち上げ花火|S 落雷"));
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
  await key("KeyF").click();
  await open("中身を変える");
  await page.waitForTimeout(400);
  await shot("7-make");
  check("作る画面で、見本が動く", (await painted()) > 0.02, await painted());
  check("キーは、MONITOR で動く", await until(() => document.querySelector(".status").textContent.includes("MONITOR で動きます")), await text(".status"));
  check("変える前は、見本のまま", (await text(".saving")).startsWith("見本です") && (await page.getByRole("button", { name: "戻す", exact: true }).isDisabled()), await text(".saving"));
  await open("◀ コントロールパネル");
  check("変えずに戻ると、何も残らない", (await page.locator(".cards.mine").count()) === 0 && (await onKey("KeyF")) === "ドン！", await onKey("KeyF"));

  await open("中身を変える");
  await page.waitForTimeout(2600);
  check("叩かなければ、消えている", (await painted()) < 0.003, await painted()); // 上の境目の線が、0.002 ほど写る
  await page.keyboard.press("KeyQ");
  await page.waitForTimeout(350);
  const yellow = await painted();
  check("作る画面でキーを叩くと、MONITOR に出る", yellow > 0.02, yellow);
  await page.waitForTimeout(2600);
  await slide("大きさ", 120);
  await page.waitForTimeout(420);
  const small = await painted();
  check("値を変えると、変わったものが MONITOR に出る", small > 0.005 && small < yellow * 0.8, [small, yellow]);
  check("コピーができ、元のキーが替わったと知らせる", (await text(".toast")).includes("わたしのドン！") && (await text(".toast")).includes("「F」のキーも"), await text(".toast"));
  await page.getByLabel("うしろの色", { exact: true }).fill("#00aaff");
  await page.getByLabel("文字", { exact: true }).fill("やった");
  await page.waitForTimeout(700);
  await shot("8-changed");
  check("自動で保存される", (await text(".saving")).startsWith("保存してあります"), await text(".saving"));
  const value = (name) => page.getByLabel(name, { exact: true }).inputValue();
  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Control+z");
  check("戻す（Ctrl+Z）", (await value("文字")) === "ドン！" && (await value("うしろの色")) === "#00aaff", [await value("文字"), await value("うしろの色")]);
  await page.keyboard.press("Control+y");
  check("やり直す（Ctrl+Y）", (await value("文字")) === "やった", await value("文字"));
  await page.getByRole("button", { name: "大きさを、初めの値に戻す" }).click();
  check("1つだけ、初めの値に戻す", (await value("大きさ")) === "230" && (await page.getByRole("button", { name: "大きさを、初めの値に戻す" }).count()) === 0, await value("大きさ"));
  await page.getByLabel("エフェクトの名前").fill("やったー");
  await page.keyboard.press("Enter");
  await page.getByLabel("出し方", { exact: true }).selectOption("toggle");
  await page.waitForTimeout(4500);
  check("「もう一度叩くまで」にすると、秒の欄が消える", (await page.getByRole("slider", { name: "消えるまでの秒" }).count()) === 0);
  await page.locator(".monitor .view").click();
  const still = await page.evaluate(() => document.querySelector("iframe") !== null);
  check("MONITOR は、作り直さずに使い続ける", still && page.frames().filter((f) => f.parentFrame()).length === 1);
  await page.getByLabel("出し方", { exact: true }).selectOption("once");
  await shot("9-mode");
  await open("◀ コントロールパネル");
  await page.waitForTimeout(400);
  check("開いたキーが、変えたほうに替わる", (await onKey("KeyF")) === "やったー" && (await key("KeyF").evaluate((k) => k.style.backgroundImage.includes("blob:"))), await onKey("KeyF"));
  check("一覧に、自分のエフェクトと見本が並ぶ", (await text(".cards.mine .name")) === "やったー" && (await text(".cards.samples .name")).split("|").length === 5, await text(".cards .name"));
  await shot("10-mine");

  await page.locator(".cards.samples .card").nth(1).click();
  await open("中身を変えて、自分のものにする");
  await page.locator(".values input[type=range]").first().focus();
  const before = await page.locator(".values output").first().innerText();
  await page.keyboard.press("ArrowRight");
  check("スライダーは、矢印キーで動く", (await page.locator(".values output").first().innerText()) !== before, before);
  await open("キーに割り当てる");
  await page.keyboard.press("KeyQ");
  check("作ったものを、キーに割り当てる", (await onKey("KeyQ")) === "わたしの落雷" && (await onKey("KeyS")) === "落雷", [await onKey("KeyQ"), await onKey("KeyS")]);
  await page.locator(".cards.mine .card").nth(0).click();
  await open("このエフェクトを消す");
  check("消すと、キーからも外れる", (await text(".cards.mine .name")) === "やったー" && (await onKey("KeyQ")) === "", await text(".cards.mine .name"));
  await undo.click();
  check("消したのを、元に戻す", (await text(".cards.mine .name")) === "わたしの落雷|やったー" && (await onKey("KeyQ")) === "わたしの落雷", [await text(".cards.mine .name"), await onKey("KeyQ")]);
  for (const [w, h, n] of [[860, 600, "11-make-small"], [1920, 1080, "12-make-full"]]) {
    await page.setViewportSize({ width: w, height: h });
    if (w === 860) { await key("KeyQ").click(); await open("中身を変える"); }
    await page.waitForTimeout(250);
    await shot(n);
    check(`作る画面が、${w}×${h} に収まる`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".makebar").scrollWidth <= innerWidth && document.querySelector(".view").getBoundingClientRect().bottom <= innerHeight));
  }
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
