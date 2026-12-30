// 本体（exe）で、カメラを使うエフェクト（ADR 0057）を確かめる。使うのは、WebView の中の偽物のカメラ。本物は開かない。
// 使い方：npm run web → cargo build --release → npm run test:app:camera
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "sceneplus-camera-"));
const code = (name) => fs.readFileSync(path.join(root, "engine/parts", name + ".hlsl"), "utf8");
fs.mkdirSync(path.join(dir, "effects/my-c1"), { recursive: true });
fs.writeFileSync(path.join(dir, "effects/my-c1/effect.json"), JSON.stringify({ version: 2, id: "my-c1", name: "鏡", show: { mode: "toggle", seconds: null, out: null }, shot: 0.5, wires: [{ from: 1, out: "out", to: 2, slot: "picture" }],
  nodes: [{ id: 1, name: "カメラ", base: "box:camera", kind: "hlsl", code: code("camera"), values: {}, to: {}, x: 0, y: 0 }, { id: 2, name: "画面", base: "", kind: "screen", code: "", values: {}, to: {}, x: 230, y: 0 }] }));
// 偽物のカメラの指定と、のぞき口の指定は、1つの文字で渡す。のぞけたなら、偽物の指定も効いている
const app = spawn(path.join(root, "app/target/release/sceneplus.exe"), ["demo", dir, "wait"], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--use-fake-device-for-media-stream --remote-debugging-port=9339" } });
const ended = new Promise((ok) => app.on("exit", ok)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "○" : "×"} ${name}${ok ? "" : `　${JSON.stringify(more)}`}`);
};
const eventually = async (f, seconds = 6) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(100)) if (await f()) return true; return false; };
try {
  let browser;
  for (let i = 0; !browser && i < 40; i++) browser = await chromium.connectOverCDP("http://127.0.0.1:9339").catch(() => wait(250));
  const find = async (end) => { for (let i = 0; i < 60; i++, await wait(100)) { const p = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().replace(/^\w+:\/\/[^/]+/, "") === end); if (p) return p; } };
  const overlay = await find("/overlay.html"), panel = (await find("/index.html")) ?? (await find("/"));
  await panel.locator(".cards.mine .card").waitFor();
  const see = (page) => page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then((s) => { const t = s.getTracks()[0], { label } = t; t.stop(); return label; }, (e) => "×" + e.name));
  check("許すまでは、本体が断る", (await see(panel)) === "×NotAllowedError" && (await see(overlay)) === "×NotAllowedError", [await see(panel), await see(overlay)]);
  for (const p of [panel, overlay]) await p.evaluate(() => {
    window.streams_ = [];
    const { mediaDevices: m } = navigator, open = m.getUserMedia.bind(m);
    m.getUserMedia = async (how) => { const s = await open(how); window.streams_.push(s.getTracks()[0]); return s; };
  });
  const live = (page) => page.evaluate(() => window.streams_.filter((t) => t.readyState === "live").map((t) => t.label));
  await panel.locator(".cards.mine .card").click();
  await panel.getByRole("button", { name: "カメラを使ってよい" }).click();
  check("許すと、パネルの MONITOR に映る", await eventually(async () => (await live(panel)).length === 1), await live(panel));
  const label = (await live(panel))[0] ?? "";
  if (!label.startsWith("fake")) throw new Error("偽物のカメラではない：" + label);
  check("ブラウザの確認の窓は出ず、選べるカメラの名前が並ぶ", await eventually(async () => (await panel.getByLabel("使うカメラ").locator("option").allInnerTexts()).some((t) => t.startsWith("fake"))));
  check("叩くまで、透明な画面は開かない", (await live(overlay)).length === 0);
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  check("出すと、透明な画面でも開く", await eventually(async () => (await live(overlay)).length === 1), await live(overlay));
  await wait(4000);
  await panel.screenshot({ path: path.join(root, "test/out/app-camera.png") });
  const seen = await overlay.screenshot({ path: path.join(root, "test/out/app-camera-overlay.png") }).then(async (png) => overlay.evaluate(async (b64) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(1, 1).getContext("2d");
    c.drawImage(img, 0, 0, 1, 1);
    return [...c.getImageData(0, 0, 1, 1).data];
  }, png.toString("base64")));
  check("透明な画面に、映っている（偽物のカメラは緑）", seen[1] > seen[0] + 30 && seen[1] > seen[2] + 30, seen);
  // 使う人のコードが動く小窓からは、許してあっても開けない
  const box = overlay.frames().find((f) => f.url().includes("fx.boxes"));
  check("エフェクトの小窓の中からは、開けない", (await box.evaluate(() => (navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({ video: true }).then(() => "できた", (e) => "×" + e.name) : "×無い"))).startsWith("×"));
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  check("消えて少したつと、閉じる", await eventually(async () => (await live(overlay)).length === 0, 8), await live(overlay));
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  await eventually(async () => (await live(overlay)).length === 1);
  await panel.getByRole("button", { name: "設定" }).click();
  await panel.getByRole("checkbox", { name: "カメラを使ってよい" }).uncheck();
  check("設定でやめると、出ている途中でも、どちらも閉じる", await eventually(async () => !(await live(overlay)).length && !(await live(panel)).length, 2), [await live(overlay), await live(panel)]);
  check("やめたあとは、また断る", (await see(panel)) === "×NotAllowedError", await see(panel));
  check("設定が、ファイルに残る", JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8")).seeCamera === false);
  await panel.getByRole("button", { name: "閉じる", exact: true }).click();
  await panel.getByRole("button", { name: "画面に出してみる" }).click();
  await wait(1500);
  void panel.close().catch(() => {});
} catch (e) {
  failed++;
  console.log("× 途中で止まりました", e);
  app.kill();
}
if ((await Promise.race([ended, wait(10000).then(() => "終わらない")])) === "終わらない") app.kill();
await ended;
const stats = fs.readdirSync(path.join(dir, "perf")).flatMap((f) => fs.readFileSync(path.join(dir, "perf", f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).v)).filter((v) => v.frames);
for (const s of stats) console.log(`　${s.width}×${s.height}、${(s.frames / s.seconds).toFixed(1)}fps、25ms を超えたコマ ${s.longFrames}/${s.frames}`);
await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => console.log("　片付けられなかったフォルダ：" + dir));
console.log(failed ? `${failed} 件が思ったとおりでない` : "全部、思ったとおり");
process.exit(failed ? 1 : 0);
