// 書き出した HTML が、アプリの中と同じ絵になるかを、画面を出さない Edge で、点ごとに比べる（ADR 0011・0016 判断8）。
// 使い方：npm run web && npm run test:page　（test/out/page/ に、書き出した HTML が残る。違ったものは、2枚の絵も残る）
// 片方だけなら npm run test:page -- pictures（絵を比べる）／ clock（本物の時計で動かす）
import { edge } from "./edge.mjs";
import { runnerImport } from "vite";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "test/out/page"), part = process.argv[2];
if (part && !["pictures", "clock"].includes(part)) throw new Error(`${part}：pictures・clock のどちらかを選ぶ`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const load = async (file) => (await runnerImport(path.join(root, file), { root, configFile: path.join(root, "vite.config.ts"), logLevel: "warn" })).module;
const { ALL, named } = await load("test/cases.ts"), { usesWindows } = await load("engine/windows.ts"), { boxOf } = await load("engine/graph.ts"), { pack, packBox } = await load("studio/export/pack.ts"), { PARTS } = await load("engine/parts/index.ts"), { guide } = await load("engine/touch.ts"), { shotOf, touchable } = await load("engine/effect.ts"), { TOUCHES } = await load("engine/samples/index.ts");
// 日本語版でない Windows でも、同じ字体になることを、いつも確かめる
const browser = await edge("--lang=en-US");

let failed = 0;
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "○" : "×"} ${name}${ok ? "" : `　${JSON.stringify(more)}`}`);
};
const b64 = (url) => Buffer.from(url.split(",")[1], "base64");
async function write(name, effect, box) {
  const made = await (box ? packBox(box) : pack(effect));
  if (made.problem) throw new Error(`${name}：${made.problem}`);
  const file = path.join(out, name.replace(/[\\/:*?"<>|（）]/g, "_") + ".html");
  fs.writeFileSync(file, made.html);
  return { file, url: pathToFileURL(file).href, html: made.html };
}
/** アプリの中の絵。一覧の小さな絵と同じ作り方（engine/worker.ts の shoot） */
const app = await browser.newPage();
await app.setContent("<!DOCTYPE html><body></body>");
await app.evaluate(() => { window.shots = new Map(); addEventListener("message", ({ data: d }) => d.t === "shot" && "png" in d && window.shots.get(d.n)(d.png)); });
await app.addScriptTag({ path: path.join(root, "dist/boxes.js") });
let count = 0;
const once = (effect, size) => app.evaluate(async ([n, effect, size]) => {
  const png = await new Promise((ok) => { window.shots.set(n, ok); postMessage({ t: "shot", n, effect, size }, "*"); });
  if (!png) return null;
  return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([png], { type: "image/png" })); });
}, [++count, effect, size]);
/** アプリは、5秒で作れなければあきらめる。GPU の無い PC では、初めの1枚がこれに当たるので、もう一度頼む */
const inApp = async (effect, size) => (await once(effect, size)) ?? (await once(effect, size)) ?? once(effect, size);
/** 時計・乱数・コマを、手で進められるようにする。乱数は、アプリの中の絵と同じ並び */
const byHand = () => {
  let now = 0, seed = 7, waiting = [];
  performance.now = () => now;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.requestAnimationFrame = (f) => waiting.push(f);
  window.isReady = () => waiting.length > 0; // 使う人の画像を読み終わって、いちばん下の行まで進んだか
  // hands：コマごとの、お手本の指。アプリの中の絵と同じ道をなぞる
  window.playTo = (at, hands) => {
    // 触るものは、最後のコマだけ画面に描く。途中のコマも素材まで描くと、GPU の無い PC では順番待ちが詰まる。覚える絵への描き込みは、毎コマする
    const { prototype: gl } = WebGL2RenderingContext, draw = gl.drawArrays;
    let last = false;
    if (hands) gl.drawArrays = function (...how) { if (last || this.getParameter(this.FRAMEBUFFER_BINDING)) draw.apply(this, how); };
    dispatchEvent(new KeyboardEvent("keydown", { code: "F13" }));
    for (let t = 0, i = 0; t <= at; t += 1 / 60, i++) {
      now = t * 1000;
      last = t + 1 / 60 > at;
      const h = hands?.[i];
      if (h?.touch) dispatchEvent(new PointerEvent("pointermove", { clientX: h.mouse[0] * innerWidth, clientY: h.mouse[1] * innerHeight }));
      else if (h) document.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
      for (const f of waiting.splice(0)) f(now);
    }
    return document.querySelector("#screen").toDataURL("image/png");
  };
};
async function inPage(url, { at, width, height }, touch) {
  const page = await browser.newPage({ viewport: { width, height } }), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(byHand);
  await page.goto(url);
  await page.waitForFunction(() => window.isReady(), null, { polling: 20 });
  const png = await page.evaluate((at) => window.playTo(...at), [at, touch && Array.from({ length: Math.ceil(at * 60) + 2 }, (_, i) => guide(i / 60))]);
  await page.close();
  return { png, errors };
}
/** 違う点の割合と、いちばん大きな差。painted は、描かれている点の割合 */
const compare = (a, b) => app.evaluate(async (urls) => {
  const [a, b] = await Promise.all(urls.map(async (u) => {
    const img = await createImageBitmap(await (await fetch(u)).blob(), { premultiplyAlpha: "none" }), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
    c.drawImage(img, 0, 0);
    return c.getImageData(0, 0, img.width, img.height);
  }));
  if (a.width !== b.width || a.height !== b.height) return { rate: 1, most: 255, painted: 0 };
  let differ = 0, most = 0, painted = 0;
  const n = a.data.length / 4;
  for (let i = 0; i < n; i++) {
    // 透明な点の色は意味が無いので、黒い背景に重ねたときの差で比べる
    let d = Math.abs(a.data[i * 4 + 3] - b.data[i * 4 + 3]);
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a.data[i * 4 + k] * a.data[i * 4 + 3] - b.data[i * 4 + k] * b.data[i * 4 + 3]) / 255);
    if (d >= 3) differ++;
    if (a.data[i * 4 + 3]) painted++;
    most = Math.max(most, d);
  }
  return { rate: differ / n, most: Math.round(most), painted: painted / n };
}, [a, b]);

/** 違ってよい点の割合。細い線のふちは、アプリの中で同じものを2回描いても、0.007% くらいの点が変わる（GPU の描き方の揺れ） */
const SAME = 0.0002;
/** JavaScript の箱が画像を回して描くと、GPU の無い PC では、半透明のふちがわずかに変わる（CI で 0.17%・最大の差 6）。目に見えない差だけを許す */
const cutsPhoto = (e) => e.nodes.some((n) => n.kind === "js" && n.code.includes("myImage"));
const alike = (e, d) => d.rate <= SAME || (cutsPhoto(e) && d.rate <= 0.005 && d.most <= 8);
try {
  let same = 0, pairs = 0;
  for (const [i, effect] of part === "clock" ? [] : ALL.entries()) {
    const { url } = await write(effect.name, effect);
    for (const [width, height] of i < 7 ? [[640, 360], [390, 700]] : [[640, 360]]) {
      const size = { at: shotOf(effect), width, height }, mine = await inApp(effect, size), { png, errors } = await inPage(url, size, touchable(effect) && !usesWindows(effect));
      const diff = mine ? await compare(mine, png) : null, ok = !!diff && alike(effect, diff) && diff.painted > 0 && !errors.length;
      pairs++;
      if (diff?.most === 0) same++;
      if (!ok || diff.most > 2) check(`アプリと同じ絵：${effect.name}（${width}×${height}。差が3以上の点 ${(diff?.rate * 100).toFixed(4)}%・最大の差 ${diff?.most}）`, ok, { diff, errors });
      if (!ok && mine) for (const [k, u] of [["app", mine], ["html", png]]) fs.writeFileSync(path.join(out, `${effect.name}-${width}-${k}.png`), b64(u));
    }
  }
  if (part !== "clock") check(`${ALL.length}種を、アプリの中の絵と比べた（縦長の画面も入れて ${pairs} 組。全部の点が同じものは ${same} 組）`, pairs === ALL.length + 7);
  if (part !== "pictures") await clock();
} catch (e) {
  failed++;
  console.log("× 途中で止まりました", e);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} 件が思ったとおりでない` : "全部、思ったとおり");
process.exit(failed ? 1 : 0);

// ───── 本物の時計で動かす ─────
async function clock() {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } }), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const seen = () => page.locator("#screen").evaluate((c) => getComputedStyle(c).visibility === "visible" && c.width > 300);
  // 遅い PC（GitHub の、GPU の無い PC）では、「いま出ているか」を外から聞く前に、消える時刻が来る。出たことを、ページの中で数えておく
  await page.addInitScript(() => {
    window.did = { shown: 0, keys: 0, frames: 0 };
    addEventListener("keydown", () => window.did.keys++, true);
    requestAnimationFrame(function f() { window.did.frames++; requestAnimationFrame(f); });
    addEventListener("DOMContentLoaded", () => {
      const c = document.querySelector("#screen");
      if (c) new MutationObserver(() => { if (c.style.visibility === "visible" && c.width > 300) window.did.shown++; }).observe(c, { attributes: true });
    });
  });
  const did = () => page.evaluate(() => ({ ...window.did, focus: document.hasFocus(), now: Math.round(performance.now()) }));
  /** 叩いて、出るまで待つ。出なければ、5秒ごとに叩き直す */
  const appears = async (tap) => {
    const { shown } = await did();
    for (let k = 0; k < 300; k++) {
      if (k % 50 === 0) await tap();
      if ((await did()).shown > shown) return true;
      await wait(100);
    }
    return false;
  };
  const until = async (f) => { for (let k = 0; k < 100; k++) { if (await f()) return true; await wait(100); } return false; };
  const gone = () => until(async () => !(await seen()));
  const of = (name) => ALL.find((e) => e.name === name), wait = (ms) => page.waitForTimeout(ms);
  await page.goto((await write("落雷", { ...of("落雷"), show: { mode: "once", seconds: 0.8 } })).url);
  await page.screenshot({ path: path.join(out, "hint.png") });
  check("開くと、何をすればよいかが出る", (await page.locator("#hint").innerText()).includes("キーを叩くか、画面をタップ"));
  check("叩くと出て、説明は消える", (await appears(() => page.keyboard.press("KeyA"))) && (await page.locator("#screen").evaluate((c) => c.width === 800)) && (await page.locator("#hint").count()) === 0);
  await wait(1500);
  check("決めた秒がたつと消える", await gone());
  check("クリックでも出る", await appears(() => page.mouse.click(300, 200)), await did());
  await page.goto((await write("ためて放つ", of("ためて放つ"))).url);
  await page.keyboard.down("KeyA");
  await wait(600);
  const held = (await until(seen)) && (await did()).keys === 1;
  await page.keyboard.up("KeyA");
  await wait(2200);
  check("「押している間」のものは、離すと、終わりの演出をしてから消える", held && (await gone()), await did());
  await page.goto((await write("はじめの形", { ...of("はじめの形"), show: { mode: "toggle" } })).url);
  await page.keyboard.press("KeyA");
  await wait(500);
  const on = await until(seen);
  await page.keyboard.press("KeyA");
  await wait(800);
  check("「もう一度叩くまで」のものは、もう一度叩くと消える", on && (await gone()), await did());
  // 消すために叩いた分まで数えると、薄くなる間に、出だしの動きがもう一度見える
  const watch = "function draw(ctx, w, h, keyTime, keyCount, keyHeld) { (window.saw ??= []).push([keyTime, keyCount, keyHeld]); ctx.fillStyle = \"#ff0000\"; ctx.fillRect(0, 0, w, h); }";
  await page.goto((await write("見張り", { id: "my-watch", name: "見張り", shot: 0.5, show: { mode: "toggle" }, wires: [{ from: 1, out: "out", to: 2, slot: "picture" }],
    nodes: [{ id: 1, name: "見張り", base: "", kind: "js", code: watch, values: {}, to: {}, x: 0, y: 0 }, { id: 2, name: "", base: "", kind: "screen", code: "", values: {}, to: {}, x: 200, y: 0 }] })).url);
  await page.keyboard.press("KeyA");
  await until(seen);
  await wait(500);
  await page.keyboard.press("KeyA");
  await gone();
  const saw = await page.evaluate(() => window.saw);
  check("消すために叩いても、出だしの動きは、もう一度始まらない", saw.length > 3 && saw.every(([t, n], i) => n === 1 && (!i || t >= saw[i - 1][0])), saw.slice(-12));
  check("エラーが無い", errors.length === 0, errors);

  // 右クリック・ホイールクリック・ホイール（ADR 0050）。使うものだけを受け取り、使わないものは、ブラウザに任せる
  const frost = TOUCHES[0], mouse = async (values) => {
    const e = { ...frost, nodes: frost.nodes.map((n) => (n.base === "box:trace" ? { ...n, values: { ...n.values, ...values } } : n)) };
    const made = await write("触る", e);
    fs.writeFileSync(made.file, made.html.replace("requestAnimationFrame(コマ);\n</script>", "window.look = () => ({ 触り方, 回した });\n$&")); // 中の値を、のぞけるようにする
    await page.goto(made.url);
    await page.evaluate(() => { window.got = []; for (const name of ["contextmenu", "wheel"]) addEventListener(name, (e) => window.got.push(name + (e.defaultPrevented ? "：使う" : "：任せる"))); });
    await appears(() => page.keyboard.press("KeyA"));
    const how = [];
    for (const button of ["left", "right", "middle"]) {
      await page.mouse.move(200, 200);
      await page.mouse.down({ button });
      how.push(await page.evaluate(() => window.look().触り方));
      await page.mouse.up({ button });
    }
    for (let k = 0; k < 12; k++) await page.mouse.wheel(0, -100);
    await until(() => page.evaluate(() => window.got.filter((g) => g.startsWith("wheel")).length === 12));
    return [how.join(), await page.evaluate(() => window.look().回した), await page.evaluate(() => [...new Set(window.got)].sort().join())];
  };
  const [all, none] = [await mouse({}), await mouse({ undo: 0, burst: 0, scroll: 0 })];
  check("書き出した HTML でも、右クリック・ホイールクリック・ホイールが届く。回しすぎても 10 まで", all.join("|") === "2,3,4|10|contextmenu：使う,wheel：使う", all);
  check("強さを 0 にしたものは、ブラウザに任せる", none.join("|") === "2,1,1|0|contextmenu：任せる,wheel：任せる", none);
  check("触るページで、エラーが無い", errors.length === 0, errors);

  // 叩いたキーの場所（ADR 0051）。キーならキーボードの中の場所、画面を押したら、押した所
  const spots = async (code, kind) => {
    await page.goto((await write("キーの場所", named("キーの場所", kind === "js" ? { nodes: [{ ...of("落雷").nodes[0], code }, of("落雷").nodes[1]], wires: of("落雷").wires } : code))).url);
    for (const k of ["KeyQ", "Numpad3", "ArrowLeft", "F2"]) { await page.keyboard.press(k); await wait(120); }
    await page.mouse.click(200, 90);
    await wait(120);
    return page.evaluate(() => [...new Set(window.spots)]);
  };
  const got = await spots("function draw(ctx, w, h, keyPlace) { (window.spots ??= []).push([keyPlace.x / w, keyPlace.y / h].map((n) => n.toFixed(2)).join()); ctx.fillRect(0, 0, w, h); }", "js");
  check("書き出した HTML でも、叩いたキーの場所が届く", got.join("|") === "0.04,0.25|0.67,0.75|0.00,0.50|0.50,0.50|0.25,0.20", got);

  // JavaScript の箱に届く、ウィンドウの場所（ADR 0052 判断8）。見本のウィンドウに着地し、つかんで動かすと、一緒に動く
  const stand = `const p = { x: 0, y: -20, vy: 0 };
function draw(ctx, w, h, dt, windowTop, windowMove) {
  if (!p.x) p.x = w * 0.3;
  const m = windowMove(p.x, p.y);
  p.x += m.x; p.y += m.y; p.vy += 1800 * dt;
  const far = windowTop(p.x, p.y), fall = p.vy * dt;
  if (fall >= far) { p.y += far; p.vy = 0; } else p.y += fall;
  window.spot = [p.x / w, p.y / h].map((n) => n.toFixed(2)).join();
  ctx.fillStyle = "#ffcc00"; ctx.fillRect(p.x - 20, p.y - 40, 40, 40);
}`;
  const rain = of("落雷"), alone = { ...rain, nodes: rain.nodes.map((n) => (n.kind === "js" ? { ...n, code: stand } : n)), show: { mode: "toggle" } }, ring = PARTS.find((p) => p.id === "box:glow");
  const js = alone.nodes.find((n) => n.kind === "js"), end = alone.nodes.find((n) => n.kind === "screen"), pic = boxOf(ring).inputs.find((a) => a.type === "image").name, out1 = boxOf(ring).outputs[0].name;
  const two = { ...alone, nodes: [...alone.nodes, { ...js, id: 90, name: ring.name, base: ring.id, kind: ring.kind, code: ring.code, values: {}, to: {} }], wires: [{ ...alone.wires[0], from: js.id, to: 90, slot: pic }, { ...alone.wires[0], from: 90, out: out1, to: end.id }] };
  for (const [how, made] of [["箱1つ", alone], ["光らせる箱とつないだもの", two]]) {
    await page.goto((await write(`ウィンドウに立つ_${how}`, named("ウィンドウに立つ", made))).url);
    await page.keyboard.press("KeyA");
    await wait(1500);
    const { width, height } = page.viewportSize(), first = await page.evaluate(() => window.spot);
    await page.mouse.move(width * 0.2, height * 0.52);
    await page.mouse.down();
    await page.mouse.move(width * 0.4, height * 0.32, { steps: 12 });
    await wait(200);
    const carried = await page.evaluate(() => window.spot);
    await page.mouse.up();
    await page.screenshot({ path: path.join(out, "stand.png") });
    check(`書き出した HTML でも、JavaScript の箱が、見本のウィンドウに立ち、一緒に動く（${how}）`, first === "0.30,0.50" && carried === "0.50,0.30" && errors.length === 0, [first, carried, errors]);
  }

  // 箱1つだけを渡すページ（ADR 0031）。絵そのものは、上の比べ方で確かめてある
  for (const id of ["glow", "wave", "rainbow", "gauge", "letters"]) {
    const { name, kind, code } = PARTS.find((p) => p.id === "box:" + id);
    await page.goto((await write(`箱_${name}`, null, { version: 1, id: "my-a", name, base: "box:" + id, kind, code, values: {}, star: false, used: 0 })).url);
    if (id === "glow") await page.screenshot({ path: path.join(out, "box-before.png") });
    const shown = await appears(() => page.keyboard.press("KeyA"));
    await wait(300);
    await page.screenshot({ path: path.join(out, `box-${id}.png`) });
    check(`箱のページ：${name}。見本が動いて、コードが読める`, shown && (await page.locator("h1").innerText()) === `箱「${name}」` && (await page.locator("pre").innerText()) === code && (await page.locator("#problem").count()) === 0, await did());
  }
  check("箱のページで、エラーが無い", errors.length === 0, errors);

  const key = "sk-" + "proj-nise0kagi1nise2kagi3nise4", base = of("落雷");
  const locked = await write("鍵", named("鍵", { ...base, nodes: base.nodes.map((n) => (n.kind === "js" ? { ...n, code: `const OPENAI_KEY = "${key}";\n${n.code}` } : n)) }));
  await page.goto(locked.url);
  check("鍵を抜いたファイルは、開くと、自分の鍵が要ることを知らせる", (await page.locator("#needkey").innerText()).includes("OPENAI_KEY") && !locked.html.includes(key));
  await page.screenshot({ path: path.join(out, "needkey.png") });
  fs.writeFileSync(locked.file, locked.html.replace(/ここに自分の鍵を入れる:OPENAI_KEY(?=")/, "jibun"));
  await page.goto(locked.url);
  check("鍵を書き換えると、知らせは消える", (await page.locator("#needkey").count()) === 0);

  const text = await write("まちがい", base), lines = text.html.split("\n"), at = lines.findIndex((l) => l.includes("function draw("));
  for (const [name, broken] of [["動かしたときのまちがい", `nai(); `], ["書き方のまちがい", `let let; `]]) {
    const to = name.startsWith("動") ? lines.findIndex((l, i) => i > at && l.trim().startsWith(") {")) + 1 : at;
    fs.writeFileSync(text.file, lines.with(to, broken + lines[to]).join("\n"));
    await page.goto(text.url);
    await page.keyboard.press("KeyA");
    await until(async () => (await page.locator("#problem").count()) > 0);
    const said = await page.locator("#problem").innerText().catch(() => "");
    check(`${name}は、何行目かを出す`, said.includes(`${to + 1} 行目`), [said, to + 1]);
  }
  await page.screenshot({ path: path.join(out, "problem.png") });
}
