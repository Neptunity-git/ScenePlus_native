// 素材のコード（.hlsl）を、アプリと同じ組み立て方で描いて、1枚に並べる。道具（tools.hlsl）を作るときに、すぐ目で見るためのもの
// 使い方：node test/compare/look.mjs 出す絵.png [t=6] [key=99] [sky] [cost] 素材1.hlsl[?つまみ=値&…] 素材2.hlsl …
//   key：叩いてからの秒 / sky：ワールドの背景として、前・右・後ろ・上を見た絵も並べる / cost：2560×1440 を1枚描く時間（夜の街を 1 とした比べ）も測る
import { chromium } from "playwright-core";
import { runnerImport } from "vite";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../.."), [out, ...rest] = process.argv.slice(2);
const load = async (file) => (await runnerImport(path.join(root, file), { root, configFile: path.join(root, "vite.config.ts"), logLevel: "warn" })).module;
const { readMaterial } = await load("studio/ask/material.ts"), { screenShader, skyShader, VERTEX } = await load("engine/shader.ts"), { skyOf } = await load("engine/sky.ts"), { boxOf, liveWires, single } = await load("engine/graph.ts");
const T = Number(rest.find((a) => a.startsWith("t="))?.slice(2) ?? 6), KEY = Number(rest.find((a) => a.startsWith("key="))?.slice(4) ?? 99), sky = rest.includes("sky"), cost = rest.includes("cost");
const CITY = "// 街：重さの比べに使う\nfloat4 town(\n  float2 uv,\n  float tall // 見る高さ 0.0..4.0 = 2.0\n) {\n  return float4(film(city(uv, float3(0.02, 0.03, 0.1), float3(1.0, 0.7, 0.4), float3(0.6, 0.8, 1.0), tall, time * 0.5 + 12.0)), 1.0);\n}";
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const jobs = rest.filter((a) => /\.hlsl(\?|$)/.test(a)).map((a) => { const [f, q] = a.split("?"); return { title: path.basename(a).slice(0, 60), text: fs.readFileSync(f, "utf8"), set: Object.fromEntries(new URLSearchParams(q ?? "")) }; });
if (cost) jobs.unshift({ title: "夜の街", text: CITY, set: {} });
// 1つがまちがっていても、ほかは描く
const bad = [], list = jobs.flatMap(({ title, text, set }) => {
  const m = readMaterial(text);
  if (!m || m.problem) { bad.push(`× ${title}：${m?.problem ?? "読めない"}`); return []; }
  const g = single(m.name, m.code, "", "hlsl"), n = g.nodes.find((x) => x.kind === "hlsl"), w = liveWires(g)[0], values = {};
  for (const x of boxOf(n).inputs) { const v = set[x.name] ?? x.def; values[`p${n.id}_${x.name}`] = x.type === "color" ? rgb(v) : Number(v); n.values[x.name] = x.type === "color" ? v : Number(v); }
  return { title: `${title} ${m.name}`, flat: screenShader(g, w), round: skyShader(g, w, skyOf(g)), values };
});
const browser = await chromium.launch({ channel: "msedge" }), page = await browser.newPage({ viewport: { width: 1300, height: 700 } });
await page.setContent(`<!DOCTYPE html><meta charset=utf-8><style>body{margin:0;background:#222;color:#eee;font:13px sans-serif;width:1300px}canvas{margin:1px}</style>`);
const said = await page.evaluate(async ({ list, VERTEX, T, KEY, sky, cost }) => {
  const paper = new OffscreenCanvas(16, 16), gl = paper.getContext("webgl2", { preserveDrawingBuffer: true }), said = [];
  const make = (src) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, src]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x).slice(0, 600)); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  const draw = (p, values, w, h, mouse, t) => {
    if (paper.width !== w || paper.height !== h) [paper.width, paper.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    const u = (k) => gl.getUniformLocation(p, k), all = { time: t, keyTime: KEY, keyCount: 1, keyHeld: 0, endTime: 0, opacity: 1, ...values };
    for (const [k, v] of Object.entries(all)) Array.isArray(v) ? gl.uniform3fv(u(k), v) : gl.uniform1f(u(k), v);
    gl.uniform2f(u("mouse"), ...mouse);
    gl.uniform2f(u("screenEdge"), w / h, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const timed = [];
  for (const j of list) {
    let flat;
    try { flat = make(j.flat); } catch (e) { said.push(`× ${j.title}：${e.message}`); continue; }
    const row = document.createElement("div"), views = [[flat, 640, 360, [0.5, 0.5]]];
    if (sky) { const r = make(j.round); for (const m of [[0.5, 0.5], [0.75, 0.5], [1, 0.5], [0.5, 0.85]]) views.push([r, 320, 180, m]); }
    row.append(j.title, document.createElement("br"));
    for (const [p, w, h, m] of views) {
      const c = document.createElement("canvas");
      [c.width, c.height] = [w, h];
      draw(p, j.values, w, h, m, T);
      c.getContext("2d").drawImage(paper, 0, 0);
      row.append(c);
    }
    row.style.cssText = sky ? "width:1300px" : "display:inline-block;width:644px";
    document.body.append(row);
    timed.push({ title: j.title, flat, values: j.values, best: Infinity });
  }
  // 全部を順に、何周も描いて、いちばん速かった回を採る（ほかのプログラムが GPU を使っていると、遅い回が混ざるため）
  if (cost) {
    for (let i = 0; i < 16; i++) for (const j of timed) { const from = performance.now(); draw(j.flat, j.values, 2560, 1440, [0.5, 0.5], T + i * 0.1); wait(); j.best = Math.min(j.best, performance.now() - from); }
    for (const j of timed) said.push(`${j.title}：${j.best.toFixed(1)}ms（夜の街の ${(j.best / timed[0].best).toFixed(2)} 倍）`);
  }
  return said;
}, { list, VERTEX, T, KEY, sky, cost }).catch((e) => [`× ${e.message}`]);
await page.screenshot({ path: path.resolve(out), fullPage: true });
await browser.close();
console.log([...bad, ...said].join("\n") || "描いた");
