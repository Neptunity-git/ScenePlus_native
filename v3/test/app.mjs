// 本体（exe）を demo で起動し、WebView の点検用の口からのぞいて、本体とつながった画面を確かめる。本物のマウスとキーは動かさない。
// 使い方：npm run web → cargo build --release → npm run test:app
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "sceneplus-app-"));
// 先に2つ入れておく：前の形（版1）のファイルと、シェーダーの箱をつないだもの（波紋 → 光らせる → 光らせる → 画面。重いほうの例）
const put = (id, effect) => {
  fs.mkdirSync(path.join(dir, "effects", id), { recursive: true });
  fs.writeFileSync(path.join(dir, "effects", id, "effect.json"), JSON.stringify({ id, show: { mode: null, seconds: null, out: null }, shot: 0.5, ...effect }));
};
put("my-a1old", { version: 1, name: "前の形", code: fs.readFileSync(path.join(root, "test/js/impact.js"), "utf8"), values: { word: "前の形" } });
const part = (id, name, kind = "hlsl") => ({ id, name, base: name && "box:" + name, kind, code: name ? fs.readFileSync(path.join(root, "engine/parts", name + ".hlsl"), "utf8") : "", values: {}, to: {}, x: id * 230, y: 0 });
put("my-a2glow", { version: 2, name: "光る波紋", nodes: [part(1, "ripple"), part(2, "glow"), part(3, "glow"), part(4, "", "screen")], wires: [1, 2, 3].map((from) => ({ from, out: "out", to: from + 1, slot: "picture" })) });
const app = spawn(path.join(root, "app/target/release/sceneplus.exe"), ["demo", dir], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9337" } });
const ended = new Promise((ok) => app.on("exit", ok));
let failed = 0, screenSize = [0, 0];
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "○" : "×"} ${name}${ok ? "" : `　${JSON.stringify(more)}`}`);
};
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, "keys.json"), "utf8"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let browser;
  for (let i = 0; !browser && i < 40; i++) browser = await chromium.connectOverCDP("http://127.0.0.1:9337").catch(() => wait(250));
  const pages = () => browser.contexts().flatMap((c) => c.pages());
  const find = async (end) => {
    for (let i = 0; i < 60; i++) {
      const p = pages().find((p) => p.url().replace(/^\w+:\/\/[^/]+/, "") === end);
      if (p) return p;
      await wait(100);
    }
  };
  const overlay = await find("/overlay.html"), panel = (await find("/index.html")) ?? (await find("/"));
  check("パネルと透明な画面が開く", !!panel && !!overlay, pages().map((p) => p.url()));
  const errors = [];
  for (const p of [panel, overlay]) p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await panel.waitForFunction(() => document.querySelectorAll(".face[style*=blob]").length >= 22, null, { timeout: 30000 });
  check("素材と、しまってあったものの、小さな絵ができる", true);
  check("前の形のファイルも読める", (await panel.locator(".cards.mine .name").allInnerTexts()).join("|") === "光る波紋|前の形", await panel.locator(".cards.mine .name").allInnerTexts());
  const sample = (i) => panel.locator(".cards.samples .card").nth(i);
  const labels = await panel.locator(".k b").allInnerTexts();
  check("キーの文字が、この PC のもの", labels.length >= 60 && labels.includes("A") && labels.includes("スペース"), labels);
  console.log("　キー：" + labels.join(" "));

  for (const name of ["前の形", "光る波紋"]) {
    await panel.locator(".cards.mine .card", { hasText: name }).click();
    await panel.getByRole("button", { name: "画面に出してみる" }).click();
    await wait(700);
  }
  // クリックやホイールを使うものが出ている間だけ、使うものを受け取ると本体に言う。確認の間は、フックを付けないので、本物のクリックは止まらない
  const catches = () => fs.readdirSync(path.join(dir, "perf")).flatMap((f) => [...fs.readFileSync(path.join(dir, "perf", f), "utf8").matchAll(/"catch":(\{.*?\})/g)].map((m) => Object.entries(JSON.parse(m[1])).filter(([, on]) => on).map(([k]) => k).sort().join("+") || "none")).join();
  const until = async (want) => { for (let i = 0; i < 40 && catches() !== want; i++) await wait(100); return catches() === want; };
  await panel.locator(".cards.samples .card", { hasText: "霜のついた窓" }).click();
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  check("マウスで触る素材が出ると、クリックとホイールを受け取る", await until("left+middle+right+wheel"), catches());
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  check("消えると、どれもアプリに戻る", await until("left+middle+right+wheel,none"), catches());
  await panel.getByRole("button", { name: "＋ フォルダ", exact: true }).click();
  await panel.keyboard.type("配信用");
  await panel.keyboard.press("Enter");
  await panel.locator(".cards.mine .card", { hasText: "光る波紋" }).click();
  await panel.locator(".place select").selectOption({ label: "配信用" });
  await wait(300);
  const folders = JSON.parse(fs.readFileSync(path.join(dir, "folders.json"), "utf8")).list;
  check("フォルダが、ファイルに残る", folders.length === 1 && folders[0].name === "配信用" && folders[0].effects.join() === "my-a2glow", folders);
  await panel.locator(".folderstrip .tab").click();
  await panel.reload();
  await panel.locator(".folderstrip .tab").waitFor();
  check("開いていたフォルダから始まる", (await panel.locator(".folderstrip .tab").getAttribute("aria-pressed")) === "true" && (await panel.locator(".cards.mine .name").allInnerTexts()).join() === "光る波紋");
  await panel.locator(".folders .tab", { hasText: "全部" }).click();
  await panel.waitForFunction(() => document.querySelectorAll(".face[style*=blob]").length >= 22, null, { timeout: 30000 });
  await sample(2).click();
  await panel.locator("[data-key=Space]").click();
  await panel.getByRole("button", { name: "エフェクトを選ぶ" }).click();
  await sample(2).click();
  await wait(300);
  check("割り当てが、ファイルに残る", saved().sets[0].keys.Space?.[0] === "sample:sand", saved());
  await panel.locator(".toast").waitFor();
  await panel.getByRole("button", { name: "外す", exact: true }).click();
  await wait(300);
  check("外すと、ファイルからも消える", !saved().sets[0].keys.Space);

  // 素材を変えると、コピーがファイルに残り、キーが替わり、透明な画面に出る
  const mine = () => (fs.existsSync(path.join(dir, "effects")) ? fs.readdirSync(path.join(dir, "effects")).filter((id) => !id.startsWith("my-a")) : []);
  await panel.locator("[data-key=KeyF]").click();
  await panel.getByRole("button", { name: "中身を変える" }).click();
  await wait(500);
  check("開いただけでは、何も残らない", mine().length === 0, mine());
  await panel.getByRole("slider", { name: "紙の大きさ", exact: true }).fill("2");
  await panel.getByLabel("金の色", { exact: true }).fill("#00aaff");
  await wait(900);
  const [id] = mine(), file = () => JSON.parse(fs.readFileSync(path.join(dir, "effects", id, "effect.json"), "utf8"));
  check("変えると、コピーがファイルに残る", mine().length === 1 && file().name === "わたしの紙吹雪" && file().version === 2 && file().nodes[0].values.size === 2 && file().nodes[0].values.gold === "#00aaff", id && file());
  check("開いたキーが、コピーに替わる", saved().sets[0].keys.KeyF?.[0] === id, saved());
  await panel.screenshot({ path: path.join(root, "test/out/app-make.png") });
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  await wait(600);
  await panel.getByRole("button", { name: "パネル", exact: true }).click();
  await panel.getByRole("button", { name: "設定" }).click();
  await panel.waitForFunction(() => document.querySelectorAll("dialog option").length >= 6);
  console.log("　画面：" + (await panel.locator("dialog label").first().locator("option").allInnerTexts()).join(" / "));
  await panel.getByLabel("この画面を出し入れするキー").selectOption("rightCtrl");
  await wait(300);
  check("設定が残る", JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8")).toggleKey === "rightCtrl");
  fs.mkdirSync(path.join(root, "test/out"), { recursive: true });
  await panel.screenshot({ path: path.join(root, "test/out/app-panel.png") });

  await panel.getByRole("button", { name: "閉じる", exact: true }).click();
  const size = () => panel.evaluate(() => [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, screen.width * devicePixelRatio, screen.height * devicePixelRatio].map(Math.round));
  await panel.getByRole("button", { name: "全画面にする" }).click();
  await panel.getByRole("button", { name: "窓に戻す" }).waitFor();
  await wait(500);
  const [w, h, sw, sh] = await size();
  screenSize = [sw, sh];
  check("全画面にすると、枠もタスクバーも消える", w === sw && h === sh, [w, h, sw, sh]);
  await panel.getByRole("button", { name: "窓に戻す" }).click();
  await panel.getByRole("button", { name: "全画面にする" }).waitFor();
  await wait(500);
  check("窓に戻る", (await size())[1] < sh);

  // 守り：エフェクトの小窓の中から、外へ出る・本体の命令を呼ぶ
  const box = overlay.frames().find((f) => f.url().includes("fx.boxes"));
  check("透明な画面は、隔離した小窓で描いている", !!box, overlay.frames().map((f) => f.url()));
  const tried = await box.evaluate(async () => {
    const t = async (f) => { try { return "できた " + String(await f()).slice(0, 80); } catch (e) { return "×" + e.name; } };
    const inWorker = (code) => new Promise((ok) => {
      const w = new Worker("data:text/javascript," + encodeURIComponent(`(async () => { try { postMessage("できた " + (await (${code})())) } catch (e) { postMessage("×" + e.name) } })()`));
      w.onmessage = (e) => ok(e.data);
      w.onerror = () => ok("×error");
      setTimeout(() => ok("×返事なし"), 1500);
    });
    const ipc = `() => fetch("http://ipc.localhost/first_board", { method: "POST", body: "{}" }).then((r) => r.status)`;
    return {
      "外へ fetch": await t(() => fetch("http://example.com/")),
      "命令（通信で）": await t(() => fetch("http://ipc.localhost/first_board", { method: "POST", body: "{}" }).then((r) => r.status)),
      "命令（道具で）": await t(() => Promise.race([window.__TAURI_INTERNALS__.invoke("first_board"), new Promise((_, ng) => setTimeout(() => ng(new DOMException("", "返事なし")), 1500))])),
      "親の画面": await t(() => parent.document.title),
      "Worker から外へ": await inWorker(`() => fetch("http://example.com/").then((r) => r.status)`),
      "Worker から命令": await inWorker(ipc),
      WebRTC: typeof RTCPeerConnection === "undefined" ? "×無い" : "できた",
    };
  });
  for (const [k, v] of Object.entries(tried)) check(`小窓の中から、${k}：できない`, v.startsWith("×"), v);
  check("画面のエラーが無い", errors.filter((e) => !/Content Security Policy|ipc\.localhost|example\.com/.test(e)).length === 0, errors);
} catch (e) {
  failed++;
  console.log("× 途中で止まりました", e);
}
const code = await Promise.race([ended, wait(40000).then(() => "終わらない")]);
check("素材を全部出して、自分で終わる", code === 0, code);
const perf = fs.readdirSync(path.join(dir, "perf")).flatMap((f) => fs.readFileSync(path.join(dir, "perf", f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).v));
check("エフェクトのエラーが無い", !perf.some((v) => v.problem), perf.filter((v) => v.problem));
check("作ったものが、透明な画面に出た", perf.some((v) => v.frames && v.id?.startsWith("my-")), perf.map((v) => v.id));
for (const id of ["my-a1old", "my-a2glow"]) check(`${id} が、透明な画面に出た`, perf.some((v) => v.frames && v.id === id), perf.map((v) => v.id));
const glow = perf.find((v) => v.frames && v.id === "my-a2glow");
if (glow) console.log(`　シェーダーの箱（光る波紋）：${glow.width}×${glow.height}、${(glow.frames / glow.seconds).toFixed(1)}fps、25ms を超えたコマ ${glow.longFrames}/${glow.frames}、キーの知らせ→描くまで ${glow.late[0]?.toFixed(1)}ms`);
const runs = perf.filter((v) => v.frames), late = runs.flatMap((v) => v.late).sort((a, b) => a - b);
// 拡大率によっては、2px 大きくなる。重いときは、縦横の比はそのままで、細かさを落とす
check("描く面が、画面と同じ形（つぶれていない）", runs.length > 0 && runs.every((v) => v.width <= screenSize[0] + 2 && Math.abs(v.width / v.height - screenSize[0] / screenSize[1]) < 0.02), [runs.map((v) => [v.width, v.height]), screenSize]);
const sum = (k) => runs.reduce((n, v) => n + v[k], 0);
console.log(`　${runs[0]?.width}×${runs[0]?.height}、${(sum("frames") / sum("seconds")).toFixed(1)}fps、25ms を超えたコマ ${sum("longFrames")}/${sum("frames")}、キーの知らせ→描くまで 中央 ${late[late.length >> 1]?.toFixed(1)}ms・最大 ${late.at(-1)?.toFixed(1)}ms`);
// WebView は、本体より少し遅れて終わる
await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => console.log("　片付けられなかったフォルダ：" + dir));
console.log(failed ? `${failed} 件が思ったとおりでない` : "全部、思ったとおり");
process.exit(failed ? 1 : 0);
