// ───── 描くところ。JavaScript の箱を順に動かし、その絵と数をシェーダー（GPU で動くプログラム）に渡す ─────
const canvas = document.querySelector("#screen"), gl = canvas.getContext("webgl2", { antialias: false });
if (!gl) throw new Error("このブラウザでは、シェーダー（WebGL2）が使えません");
const 出た = {};   // JavaScript の箱が、最後に return で返した数と色

const 三つの数 = ({ loud, low, high }) => [loud, low, high];
const 間の数 = (a, b, t) => a + (b - a) * t;
const 色の文字 = (c) => "#" + [0, 1, 2].map((i) => Math.round(Math.min(Math.max(c[i], 0), 1) * 255).toString(16).padStart(2, "0")).join("");
const ペン = document.createElement("canvas").getContext("2d");
const 色の数 = (text) => {   // "#ff8800" や "red" を、[赤, 緑, 青] にする。読めなければ null
  const 読む = (初め) => { ペン.fillStyle = 初め; ペン.fillStyle = text; return ペン.fillStyle; };
  const c = 読む("#000000");
  if (c !== 読む("#ffffff")) return null;
  return c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : c.match(/[\d.]+/g).slice(0, 3).map((x) => x / 255);
};

const シェーダーを作る = (id) => {
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, `VERTEX`], [gl.FRAGMENT_SHADER, document.getElementById(id).textContent]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`${id} のシェーダーが、うまく動きません。${gl.getShaderInfoLog(shader)}`);
  }
  gl.linkProgram(program);
  const names = Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) }, (_, i) => gl.getActiveUniform(program, i).name);
  return { program, uniforms: names.map((name) => [name, gl.getUniformLocation(program, name)]) };
};
const テクスチャを作る = () => {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return texture;
};
gl.bindVertexArray(gl.createVertexArray());
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
const 画面 = シェーダーを作る("shader-screen");
for (const 箱 of 箱の一覧) {
  if (箱.線の数) 箱.読む = シェーダーを作る(`shader-${箱.番号}`);
  if (箱.絵) { 箱.texture = テクスチャを作る(); 箱.ctx = document.createElement("canvas").getContext("2d"); }
}

// シェーダーで計算した数と色を、JavaScript に読み戻すための、小さな描き先
const 小さな紙 = gl.createFramebuffer(), 読んだ数 = new Float32Array(64 * 4);
if (箱の一覧.some((箱) => 箱.線の数)) {
  gl.getExtension("EXT_color_buffer_float");
  const 点 = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, 点);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 64, 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, 小さな紙);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, 点, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

/** シェーダーで塗る。シェーダーの中の uniform に、名前が同じ値を入れる */
const 塗る = ({ program, uniforms }, 幅, 高さ, 渡す) => {
  gl.viewport(0, 0, 幅, 高さ);
  gl.useProgram(program);
  let unit = 0;
  for (const [name, place] of uniforms) {
    let v = 渡す[name] ?? 出た[name] ?? 値[name];
    if (typeof v === "string") v = 色の数(v) ?? [1, 1, 1];
    if (typeof v === "number") gl.uniform1f(place, v);
    else if (v instanceof Float32Array) gl.uniform4fv(place, v);
    else if (Array.isArray(v)) v.length === 2 ? gl.uniform2fv(place, v) : v.length === 4 ? gl.uniform4fv(place, v) : gl.uniform3fv(place, v);
    else if (v) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(place, unit++); }
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);
};

const 最初から = () => {
  for (const 箱 of 箱の一覧) {
    if (箱.覚える) { 忘れる(箱); continue; }
    箱.draw = 箱.作る();
    for (const [name, 初め] of Object.entries(箱.返す)) 出た[name] = typeof 初め === "string" ? 色の数(初め) : 初め;
  }
};
const 描く = (今, 濃さ) => {
  const { width, height } = canvas, { time, endTime, keyCount, keyHeld } = 今;
  const 渡す = { time, endTime, keyCount, keyHeld, keyTime: Math.min(今.keyTime, 99), mouse: [今.mouse.x / 今.w, 1 - 今.mouse.y / 今.h], keyPlace: [今.keyPlace.x / 今.w, 1 - 今.keyPlace.y / 今.h], mouseWheel: 今.mouseWheel, soundPc: 三つの数(今.soundPc), soundMic: 三つの数(今.soundMic), cameraMove: [今.cameraMove.x / 今.w, 1 - 今.cameraMove.y / 今.h, 今.cameraMove.power], screenEdge: [今.w / 720, 今.h / 720], opacity: 濃さ, ...画像, ...ウィンドウのふち(今.w / 720, 今.h / 720) };
  for (const 箱 of 箱の一覧) if (箱.絵) 渡す[`tex${箱.番号}`] = 箱.texture;
  for (const 箱 of 箱の一覧) {
    if (箱.覚える) { 進める(箱, 今, 渡す); continue; }   // 前のコマを覚える箱があるときだけ、「進める」が下に書いてある
    const { 線の数, 読む, ctx, texture, draw, 呼ぶ, 返す } = 箱;
    if (線の数) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, 小さな紙);
      塗る(読む, 64, 1, 渡す);
      gl.readPixels(0, 0, 線の数, 1, gl.RGBA, gl.FLOAT, 読んだ数);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (ctx) {
      if (ctx.canvas.width !== width || ctx.canvas.height !== height) Object.assign(ctx.canvas, { width, height });
      ctx.reset();
      ctx.scale(今.倍率, 今.倍率);
    }
    const 返った = 呼ぶ(draw, ctx, 今, Array.from({ length: 線の数 }, (_, k) => 読んだ数.slice(k * 4, k * 4 + 3)));
    if (ctx) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
    }
    // 返した数と色を覚える。途中で return したコマや、数になっていないものは、前のまま
    if (typeof 返った !== "object" || 返った === null) continue;
    for (const [name, 初め] of Object.entries(返す)) {
      const v = 返った[name.slice(name.indexOf("_") + 1)], 読めた = typeof 初め === "string" ? (typeof v === "string" ? 色の数(v) : null) : typeof v === "boolean" ? Number(v) : Number.isFinite(v) ? v : null;
      if (読めた !== null) 出た[name] = 読めた;
    }
  }
  塗る(画面, width, height, 渡す);
};
