// 素材のつまみが、どれも本当に効くかを測る（ADR 0045）。つまみを1つずつ、いちばん小さい値と大きい値にして描き、絵の違いを数にする
// 使い方：node test/compare/knobs.mjs 素材1.hlsl 素材2.hlsl …　→ 違いが小さい（0.5 未満。255 が最大）つまみに「×」が付く
import { chromium } from "playwright-core";
import { runnerImport } from "vite";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const load = async (file) => (await runnerImport(path.join(root, file), { root, configFile: path.join(root, "vite.config.ts"), logLevel: "warn" })).module;
const { readMaterial } = await load("studio/ask/material.ts"), { screenShader, VERTEX } = await load("engine/shader.ts"), { boxOf, liveWires, single } = await load("engine/graph.ts");
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const list = process.argv.slice(2).flatMap((f) => {
  const m = readMaterial(fs.readFileSync(f, "utf8"));
  if (!m || m.problem) { console.log(`× ${f}：${m?.problem ?? "読めない"}`); return []; }
  const g = single(m.name, m.code, "", "hlsl"), n = g.nodes.find((x) => x.kind === "hlsl"), args = boxOf(n).inputs, key = (a) => `p${n.id}_${a.name}`;
  return { title: `${path.basename(path.dirname(f))}/${path.basename(f)}`, src: screenShader(g, liveWires(g)[0]), base: Object.fromEntries(args.map((a) => [key(a), a.type === "color" ? rgb(a.def) : Number(a.def)])),
    // 色は、反対の色と比べる
    knobs: args.map((a) => ({ label: a.label, key: key(a), ends: a.type === "color" ? [rgb(a.def), rgb(a.def).map((x) => 1 - x)] : [a.min, a.max] })) };
});
const browser = await chromium.launch({ channel: "msedge" }), page = await browser.newPage();
const said = await page.evaluate(({ list, VERTEX }) => {
  const W = 320, H = 180, gl = new OffscreenCanvas(W, H).getContext("webgl2"), said = [];
  for (const j of list) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, j.src]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { said.push(`× ${j.title}：組み立てられない`); continue; }
    gl.useProgram(p);
    const draw = (values, time, keyTime) => {
      const u = (k) => gl.getUniformLocation(p, k);
      for (const [k, v] of Object.entries({ time, keyTime, keyCount: 1, keyHeld: 0, endTime: 0, opacity: 1, ...values })) Array.isArray(v) ? gl.uniform3fv(u(k), v) : gl.uniform1f(u(k), v);
      gl.uniform2f(u("mouse"), 0.5, 0.5);
      gl.uniform2f(u("screenEdge"), W / H, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    // 叩いた直後・少しあと・ずっとあとの3つのうち、いちばん違うところ
    const far = (k) => Math.max(...[[6.37, 0.2], [6.37, 0.7], [9.13, 99]].map(([t, hit]) => { const [a, b] = k.ends.map((v) => draw({ ...j.base, [k.key]: v }, t, hit)); return a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length; }));
    said.push(`${j.title}：${j.knobs.map((k) => { const d = far(k); return `${d < 0.5 ? "×" : ""}${k.label} ${d.toFixed(1)}`; }).join("・")}`);
  }
  return said;
}, { list, VERTEX });
console.log(said.join("\n"));
await browser.close();
