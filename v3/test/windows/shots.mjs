// 積もる箱（parts/pile.hlsl）と素材を、ウィンドウを動かしながら描いて、時刻ごとの絵を1枚に並べる。見た目と動きを、画面を出さずに目で見るためのもの
// 24〜25秒に、手前のウィンドウを左右に振り、28秒に、奥のウィンドウを上へはね上げる
// 31〜32.2秒に、手前のウィンドウを、ゆっくり右へ動かす（2560 の画面で 600 点。乗ったまま付いてくるはず）
// 21〜22秒に、マウスが、奥のウィンドウの上を左から右へなぞる。END=秒 を付けると、その時刻に、消え始める
// STOP=秒 を付けると、その時刻から先は積もらなくして、雪の全部の量を出す（崩れても、増えたり減ったりしないことを確かめる）
// 使い方：node test/windows/shots.mjs 出す絵.png [素材=snow] [幅=960] [bg=dark|light] 秒,秒,…
import { edge } from "../edge.mjs";
import { runnerImport } from "vite";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../.."), [out, stuff = "snow", width = "960", bg = "dark", at = "2,8,20"] = process.argv.slice(2);
const load = async (file) => (await runnerImport(path.join(root, file), { root, configFile: path.join(root, "vite.config.ts"), logLevel: "warn" })).module;
const { memoryShader, screenShader, COPY, NEAR, VERTEX } = await load("engine/shader.ts"), { boxOf, single, liveWires } = await load("engine/graph.ts"), { Drift } = await load("engine/windows.ts");
const code = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r/g, "").trimEnd();
const { PILES } = await load("engine/samples/index.ts"), fed = PILES.find((e) => e.id === `sample:${stuff}`).nodes.find((n) => n.id === 3).values; // 素材ごとに決めた、積もる箱の値
const g = single("素材", code(`engine/samples/${stuff}.hlsl`), "", "hlsl"), pile = { ...g.nodes[0], id: 3, code: code("engine/parts/pile.hlsl") };
g.nodes.push(pile);
g.wires.push({ from: 3, out: "out", to: 1, slot: "trace" });
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), values = {};
for (const n of g.nodes.slice(0, 1).concat(pile)) for (const a of boxOf(n).inputs) if (a.type !== "image") values[`p${n.id}_${a.name}`] = a.type === "color" ? rgb(a.def) : a.def;
Object.assign(values, Object.fromEntries(Object.entries(fed).map(([k, v]) => [`p3_${k}`, v])));
/** t 秒のウィンドウ。0：手前の小さいもの、1：奥の大きいもの、2：タスクバー */
const scene = (now) => {
  const t = Math.floor(now / 0.0156) * 0.0156; // 本物と同じように、場所は 1/60 秒より少し細かい、ずれた間隔で届く
  const ease = (a, b) => { const k = Math.min(Math.max((t - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
  const x = 0.30 * ease(12, 12.8) - 0.12 * ease(15, 17) + 0.23 * ease(31, 32.2) + (t > 24 && t < 25 ? 0.05 * Math.sin((t - 24) * Math.PI * 6) : 0), y = 0.10 * ease(13.2, 13.5) , up = -0.12 * ease(18, 18.3) + 0.22 * ease(25.5, 27) - 0.22 * ease(28, 28.18);
  return [[0.14 + x, 0.52 + y, 0.40 + x, 0.80 + y], [0.30, 0.30 + up, 0.80, 0.86 + up], [0, 0.956, 1, 1.01]];
};
const W = Number(width), H = Math.round(W * 9 / 16), times = at.split(",").map(Number), steps = Math.ceil(Math.max(...times) * 60);
const drift = new Drift();
const list = Array.from({ length: steps + 1 }, (_, i) => { const r = scene(i / 60); const d = drift.step(r, 16 / 9, 1); return { r, d: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.four ? { four: [...v.four] } : v])), hand: i > 21 * 60 && i < 22 * 60 ? [-0.9 + 1.8 * (i / 60 - 21), 0.70] : null }; });
const browser = await edge(), page = await browser.newPage({ viewport: { width: W * Math.min(times.length, 2) + 10, height: 800 } });
page.on("console", (m) => console.log(m.text()));
await page.setContent("<style>body{margin:0;background:#444;font-size:0}canvas{margin:1px}</style>");
await page.evaluate(({ srcs, VERTEX, W, H, list, times, values, bg, stop, end }) => {
  const paper = document.createElement("canvas"), gl = paper.getContext("webgl2", { preserveDrawingBuffer: true });
  [paper.width, paper.height] = [W, H];
  gl.getExtension("EXT_color_buffer_float");
  const make = (src) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, src]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); return p; };
  const [sim, copy, screen, near] = srcs.map(make), size = [640, 360];
  const sheet = (fine, size = [640, 360]) => { const tex = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, fine ? gl.NEAREST : gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texStorage2D(gl.TEXTURE_2D, 1, fine ? gl.RGBA32F : gl.RGBA16F, ...size); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, f }; };
  let [a, b] = [sheet(true), sheet(true)]; const c = sheet(false), maps = [sheet(false, [64, 36]), sheet(false, [64, 36])];
  const draw = (p, to, [w, h], tex, more, map) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, tex);
    if (map) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, map); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(gl.getUniformLocation(p, "nearMap"), 1); }
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i), u = gl.getUniformLocation(p, name), v = { screenEdge: [16 / 9, 1], opacity: 1, ...values, ...more }[name]; if (v === undefined) continue; if (typeof v === "number") gl.uniform1f(u, v); else if (v.four) gl.uniform4fv(u, v.four); else if (v.length === 2) gl.uniform2fv(u, v); else if (v.length === 3) gl.uniform3fv(u, v); else if (v.length === 4) gl.uniform4fv(u, v); else gl.uniform1fv(u, v); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const shots = new Set(times.map((t) => Math.round(t * 60)));
  let was = null;
  for (let i = 1; i < list.length; i++) {
    const s = list[i], more = { time: i / 60, keyTime: i / 60, endTime: end ? Math.max(i / 60 - end, 0) : 0, ...(stop && i > stop * 60 ? { p3_fast: 0 } : {}), ...s.d, touchHow: [s.hand ? 1 : 0, 0, 0, 0], touchLine: s.hand ? [...(was ?? s.hand), ...s.hand] : [0, 0, 0, 0] };
    was = s.hand;
    draw(near, maps[0].f, [64, 36], a.tex, { grow: 0 }); draw(near, maps[1].f, [64, 36], maps[0].tex, { grow: 1 });
    draw(sim, b.f, size, a.tex, more, maps[1].tex); [a, b] = [b, a];
    if (!shots.has(i)) continue;
    if (stop) { gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); const d = new Float32Array(640 * 360 * 4); gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.FLOAT, d); let still = 0, fall = 0, dust = 0; for (let k = 0; k < d.length; k += 4) { fall += d[k]; still += d[k + 3] - d[k]; dust += d[k + 2]; } console.log(`${(i / 60).toFixed(1)}秒：積もった ${still.toFixed(0)}・落ちている ${fall.toFixed(0)}・合わせて ${(still + fall).toFixed(0)}・粉 ${dust.toFixed(0)}`); }
    draw(copy, c.f, size, a.tex, {});
    draw(screen, null, [W, H], c.tex, more);
    const o = document.createElement("canvas"), x = o.getContext("2d"); [o.width, o.height] = [W, H];
    const back = x.createLinearGradient(0, 0, W, H); for (const [k, v] of bg === "light" ? [[0, "#fafafa"], [1, "#e8ecf2"]] : [[0, "#1d3557"], [1, "#5b7ea8"]]) back.addColorStop(k, v); x.fillStyle = back; x.fillRect(0, 0, W, H);
    [...s.r].reverse().forEach(([l, t, r, b], k) => { x.fillStyle = k === 0 ? (bg === "light" ? "#dfe5ee" : "#1b2430") : k === 1 ? "#ffffff" : bg === "light" ? "#fdfdfd" : "#262b33"; x.strokeStyle = "#8895a7"; x.beginPath(); x.roundRect(l * W, t * H, (r - l) * W, (b - t) * H, k ? 6 : 0); x.fill(); x.stroke(); });
    x.drawImage(paper, 0, 0);
    document.body.append(o);
  }
}, { srcs: [memoryShader(g, pile), COPY, screenShader(g, liveWires(g).find((w) => w.from === 1)), NEAR], VERTEX, W, H, list, times, values, bg, stop: Number(process.env.STOP ?? 0), end: Number(process.env.END ?? 0) });
await page.screenshot({ path: out, fullPage: true });
await browser.close();
