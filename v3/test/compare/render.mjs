// 頼む文の道具あり・なしを比べる（ADR 0035 判断4）。test/out/compare/answers/*.hlsl を、アプリと同じ #define の頭で GLSL にして描き、比べる絵 sheet-t時刻.png にまとめる
// 使い方：node test/compare/render.mjs [時刻=6]（Edge を裏で開く。発案者の画面には出ない）
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
const V3 = fileURLToPath(new URL("../../", import.meta.url)), OUT = V3 + "test/out/compare/";
const pw = await import(pathToFileURL(V3 + "node_modules/playwright-core/index.js").href);
const chromium = pw.chromium ?? pw.default.chromium;
const T = Number(process.argv[2] ?? 6);
const lf = (s) => s.replace(/\r/g, "");

const HEAD = `#version 300 es
precision highp float;
precision highp int;
#define float2 vec2
#define float3 vec3
#define float4 vec4
#define half float
#define half2 vec2
#define half3 vec3
#define half4 vec4
#define float2x2 mat2
#define float3x3 mat3
#define mul(a, b) ((b) * (a))
#define input input_
#define output output_
#define filter filter_
#define active active_
#define lerp mix
#define frac fract
#define ddx dFdx
#define ddy dFdy
#define saturate(x) clamp(x, 0.0, 1.0)
#define atan2(y, x) atan(y, x)
#define fmod(x, y) ((x) - (y) * trunc((x) / (y)))
uniform float time;
uniform float keyTime;
uniform float keyCount;
uniform float keyHeld;
uniform vec2 screenEdge;
in vec2 screenUv;
out vec4 outColor;
`;
const tools = lf(readFileSync(V3 + "studio/ask/material/tools.hlsl", "utf8")).split(/^\/\/@ /m).slice(1).map((s) => {
  const code = s.slice(s.indexOf("\n") + 1).trimEnd();
  return { code, name: code.match(/^\w+ (\w+)\(/)[1] };
});
// アプリの直し方（engine/shader.ts の mendWide・mendInts）を、答え全体に当てる簡単な版
const mendWide = (src) => src.replace(/^([ \t]*)float([23]) (\w+) = ([^;\n]+);/gm, (all, sp, n, name, x) => {
  let deep = 0;
  for (const c of x) if ((deep += c === "(" ? 1 : c === ")" ? -1 : 0) === 0 && c === ",") return all;
  return `${sp}float${n} ${name} = float${n}(${x});`;
});
const mendInts = (src) => src.split("\n").map((line) => {
  if (/^\s*#/.test(line)) return line;
  if (/\bfor\s*\(\s*int\b/.test(line))
    return line.replace(/\bfor\s*\(\s*int\s+(\w+)([^{]*)\)\s*\{/, (_, v, rest) => `for (int ${v}_n${rest.replace(new RegExp(`\\b${v}\\b`, "g"), `${v}_n`)}) { float ${v} = float(${v}_n);`);
  if (/\bint\b|\[/.test(line.replace(/\/\/.*/, ""))) return line;
  return line.replace(/\/\/.*|\/\*.*?\*\/|(?<![\w.#])\d+(?![\w.])/g, (s) => (s.startsWith("/") ? s : `${s}.0`));
}).join("\n");

function build(file, useTools) {
  let code = lf(readFileSync(file, "utf8")).replace(/^```\w*\n?|```\s*$/gm, "");
  const own = new Set([...code.matchAll(/^\s*\w+\s+(\w+)\s*\([^;{]*\)\s*\{/gm)].map((m) => m[1]));
  const lib = useTools ? tools.filter((t) => !own.has(t.name)).map((t) => t.code).join("\n") : "";
  // 主役：float4 を返し、最初の引数が float2 uv の、最後の関数
  const heads = [...code.matchAll(/float4\s+(\w+)\s*\(\s*float2\s+\w+/g)];
  if (!heads.length) return { error: "主役の関数が見つからない" };
  const h = heads.at(-1), name = h[1];
  let i = code.indexOf("(", h.index), deep = 0, j = i;
  for (; j < code.length; j++) { if (code[j] === "(") deep++; if (code[j] === ")" && --deep === 0) break; }
  const params = code.slice(i + 1, j).split("\n").slice(0).map((l) => l.trim()).filter(Boolean);
  const args = ["screenUv"];
  for (const p of params.slice(1)) {
    const m = p.match(/^(float3|float)\s+(\w+)/);
    if (!m) continue;
    if (m[1] === "float3") {
      const hex = p.match(/#([0-9a-fA-F]{6})/);
      const c = hex ? [0, 2, 4].map((k) => (parseInt(hex[1].slice(k, k + 2), 16) / 255).toFixed(4)) : ["0.5", "0.5", "0.5"];
      args.push(`vec3(${c.join(",")})`);
    } else {
      const v = p.match(/=\s*(-?[\d.]+)/);
      args.push(v ? (v[1].includes(".") ? v[1] : v[1] + ".0") : "0.5");
    }
  }
  const main = `\nvoid main() { vec4 c = ${name}(${args.join(", ")}); c = max(c, 0.0); outColor = vec4(min(c.rgb, 1.0), 1.0); }`;
  const tries = [code, mendWide(code), mendInts(code), mendInts(mendWide(code))];
  return { tries: tries.map((c) => HEAD + lib + "\n" + c + main), title: code.split("\n").find((l) => l.trim().startsWith("//"))?.trim() ?? "" };
}

const topics = [["night", "夜の街"], ["sea", "海"], ["rain", "雨の窓"], ["esea", "電子の海"], ["deep", "深海"], ["memory", "記憶"]];
const jobs = [];
for (const [k, label] of topics) for (const w of ["with", "without"]) {
  const f = `${OUT}answers/${w}-${k}.hlsl`;
  jobs.push({ id: `${w}-${k}`, label: `${label}（道具${w === "with" ? "あり" : "なし"}）`, ...(existsSync(f) ? build(f, w === "with") : { error: "答えなし" }) });
}

const W = 640, H = 360;
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#222;color:#eee;font:14px sans-serif}
.g{display:grid;grid-template-columns:repeat(2,${W}px);gap:8px;padding:8px}.c canvas{display:block}.c div{height:36px;overflow:hidden}</style><div class=g id=g></div>`;
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: W * 2 + 24, height: 600 } });
await page.setContent(html);
const results = await page.evaluate(async ({ jobs, W, H, T }) => {
  const gl = new OffscreenCanvas(W, H).getContext("webgl2", { preserveDrawingBuffer: true });
  const VS = `#version 300 es\nuniform vec2 screenEdge;out vec2 screenUv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.0-1.0;screenUv=p*screenEdge;gl_Position=vec4(p,0.0,1.0);}`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const vs = sh(gl.VERTEX_SHADER, VS);
  const out = [];
  for (const j of jobs) {
    const box = document.createElement("div"); box.className = "c";
    const cap = document.createElement("div"), cv = document.createElement("canvas");
    cv.width = W; cv.height = H; box.append(cap, cv); document.getElementById("g").append(box);
    let note = j.error ?? "", prog = null;
    if (!j.error) for (const [n, src] of j.tries.entries()) {
      const fs = sh(gl.FRAGMENT_SHADER, src);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) { if (n === 0) note = gl.getShaderInfoLog(fs).split("\n").slice(0, 3).join(" / "); continue; }
      const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) { prog = p; note = n ? `（自動の直し ${n} で通った）` : ""; break; }
    }
    cap.textContent = `${j.label} ${j.title ?? ""} ${prog ? note : "✕ " + note}`;
    if (prog) {
      gl.useProgram(prog);
      const u = (k) => gl.getUniformLocation(prog, k);
      gl.uniform1f(u("time"), T); gl.uniform1f(u("keyTime"), 99); gl.uniform1f(u("keyCount"), 3); gl.uniform1f(u("keyHeld"), 0);
      gl.uniform2f(u("screenEdge"), W / H, 1);
      gl.viewport(0, 0, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish();
      cv.getContext("2d").drawImage(gl.canvas, 0, 0);
    }
    out.push({ id: j.id, ok: !!prog, note: cap.textContent });
  }
  return out;
}, { jobs: jobs.map(({ id, label, tries, error, title }) => ({ id, label, tries, error, title })), W, H, T });
await page.screenshot({ path: `${OUT}sheet-t${T}.png`, fullPage: true });
await browser.close();
for (const r of results) console.log(r.ok ? "○" : "✕", r.note.slice(0, 200));
