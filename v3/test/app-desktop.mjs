// 本体（exe）で、画面の絵を使うエフェクト（ADR 0058）を確かめる。撮った絵は、保存しない（数字だけを比べる）。
// 使い方：npm run web → cargo build --release → npm run test:app:desktop　（EXE=… で、ほかの exe を使える）
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "sceneplus-desktop-"));
const code = (name) => fs.readFileSync(path.join(root, "engine/parts", name + ".hlsl"), "utf8");
const node = (id, name, code, base = "box:" + name) => ({ id, name, base, kind: "hlsl", code, values: {}, to: {}, x: 0, y: 0 });
const effect = (id, name, nodes, wires) => {
  fs.mkdirSync(path.join(dir, "effects", id), { recursive: true });
  fs.writeFileSync(path.join(dir, "effects", id, "effect.json"), JSON.stringify({ version: 2, id, name, show: { mode: "toggle", seconds: null, out: null }, shot: 0.5, nodes: [...nodes, { id: 9, name: "画面", base: "", kind: "screen", code: "", values: {}, to: {}, x: 230, y: 0 }], wires }));
};
effect("my-d1", "そのまま", [node(1, "desktop", code("desktop"))], [{ from: 1, out: "out", to: 9, slot: "picture" }]);
// 画面を使わない、ふつうのエフェクト。左半分を赤くする
effect("my-d2", "左が赤", [node(1, "red", "float4 red(float2 uv) { float on = step(uv.x, 0.0); return float4(on, 0.0, 0.0, on); }", "")], [{ from: 1, out: "out", to: 9, slot: "picture" }]);
// パネルを全画面で出して、うしろのものが写らないようにする
fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ version: 1, screen: null, toggleKey: "ctrl", fullScreen: true }));
const app = spawn(process.env.EXE ?? path.join(root, "app/target/release/sceneplus.exe"), ["demo", dir, "wait"], { stdio: "inherit", env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9340" } });
const ended = new Promise((ok) => app.on("exit", ok)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "○" : "×"} ${name}${ok ? "" : `　${JSON.stringify(more)}`}`);
};
/** 絵を 16×9 の色の並びにする（この場で捨てる） */
const small = (page, png) => page.evaluate(async (b64) => {
  const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(16, 9).getContext("2d");
  c.drawImage(img, 0, 0, 16, 9);
  return [...c.getImageData(0, 0, 16, 9).data];
}, png.toString("base64"));
const far = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const flip = (a) => Array.from({ length: 9 }, (_, y) => a.slice((8 - y) * 64, (9 - y) * 64)).flat();
try {
  let browser;
  for (let i = 0; !browser && i < 40; i++) browser = await chromium.connectOverCDP("http://127.0.0.1:9340").catch(() => wait(250));
  const find = async (end) => { for (let i = 0; i < 60; i++, await wait(100)) { const p = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().replace(/^\w+:\/\/[^/]+/, "") === end); if (p) return p; } };
  const others = await find("/overlay.html"), overlay = await find("/overlay.html?glass"), panel = (await find("/index.html")) ?? (await find("/"));
  await panel.locator(".cards.mine .card").first().waitFor();
  await wait(1500);
  const pick = (name) => panel.locator(".cards.mine .card", { hasText: name }).click();
  await pick("そのまま");
  // 画面が変わらないと、新しい絵は届かない。はしの1点を動かし続ける
  await panel.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;right:0;bottom:0;width:4px;height:4px;z-index:9999"; document.body.append(d); (function turn(t) { d.style.background = `hsl(${t % 360} 90% 50%)`; requestAnimationFrame(turn); })(0); });
  const out = panel.getByRole("button", { name: "画面に出してみる" });
  for (let k = 0; k < 2; k++) {
    await out.click();
    await wait(k ? 1200 : 4000);
    const a = await small(overlay, await overlay.screenshot()), b = await small(overlay, await panel.screenshot());
    check(`${k ? "続けて出しても" : "出すと"}、画面の絵が、そのままの向きで映る`, a.some((v, i) => i % 4 === 3 && v > 250) && far(a, b) < 12 && far(flip(a), b) > far(a, b) * 1.5, { そのまま: far(a, b), 逆さ: far(flip(a), b), 不透明: a[3] });
    await out.click();
    await wait(700);
  }
  // 窓は2枚（ADR 0058 判断3）。撮った絵にほかのエフェクトが映るなら、録画にも映る（撮り方が同じ）
  const red = (a) => { const at = (x) => a.slice((4 * 16 + x) * 4, (4 * 16 + x) * 4 + 4); return [at(3), at(12)].map(([r, g, b, o]) => o > 250 && r > 200 && g < 60 && b < 60); };
  await pick("左が赤");
  await out.click();
  await wait(800);
  await pick("そのまま");
  await out.click();
  await wait(1500);
  const back = await small(others, await others.screenshot({ omitBackground: true })), front = await small(overlay, await overlay.screenshot({ omitBackground: true }));
  check("ふつうのエフェクトは、うしろの窓に出る", red(back).join() === "true,false" && back[(4 * 16 + 12) * 4 + 3] === 0, back.slice(4 * 64, 5 * 64));
  check("画面を撮っている間も、ふつうのエフェクトは、撮った絵（＝録画）に映る", red(front).join() === "true,false", front.slice(4 * 64, 5 * 64));
  await out.click();
  await pick("左が赤");
  await out.click();
  await wait(700);
  // 素材の重さ。いちばん大きい、いまの画面で、2.5 秒ずつ
  for (const name of ["水になる画面", "ブラックホール", "割れる画面"]) {
    await panel.locator(".cards.samples .card", { hasText: name }).click();
    await out.click();
    await wait(2500);
    if (name !== "割れる画面") await out.click();
    await wait(name === "割れる画面" ? 2800 : 1500);
  }
  void panel.close().catch(() => {});
} catch (e) {
  failed++;
  console.log("× 途中で止まりました", e);
  app.kill();
}
if ((await Promise.race([ended, wait(10000).then(() => "終わらない")])) === "終わらない") app.kill();
await ended;
const stats = fs.readdirSync(path.join(dir, "perf")).flatMap((f) => fs.readFileSync(path.join(dir, "perf", f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).v)).filter((v) => v.frames);
for (const s of stats) {
  const old = s.old.toSorted((a, b) => a - b), at = (k) => old[Math.floor(k * (old.length - 1))]?.toFixed(1);
  console.log(`　${s.id}：${s.width}×${s.height}、${(s.frames / s.seconds).toFixed(1)}fps、25ms を超えたコマ ${s.longFrames}/${s.frames}。画面の絵は ${(old.length / s.seconds).toFixed(1)} 枚/秒、画面に出てから描くまで 中央 ${at(0.5)}ms・9割 ${at(0.9)}ms。初めの1枚は ${old.length ? s.old[0].toFixed(0) : "届かない"}`);
}
await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => console.log("　片付けられなかったフォルダ：" + dir));
console.log(failed ? `${failed} 件が思ったとおりでない` : "全部、思ったとおり");
process.exit(failed ? 1 : 0);
