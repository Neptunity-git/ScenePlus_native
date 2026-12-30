// シェーダーで描く道具（WebGL2）。使う人のコードと同じ Worker の中でだけ使う。
import type { Seen } from "./camera";
import type { Desktop } from "./desktop";
import { mendable, mendCode, MENDS, troublesOf, VERTEX, type Mended, type Trouble } from "./shader";

export type Program = { prog: WebGLProgram; uniforms: Map<string, WebGLUniformLocation> };
/** uniform に入れるもの：数・色や場所・数の並び・4つ組の並び（four）・絵 */
export type Given = number | number[] | Float32Array | { four: Float32Array } | WebGLTexture | undefined;
/** 使う人の画像。wide は横÷縦。読み終わる（ready）までは、透明な1点 */
export type Photo = { tex: WebGLTexture; wide: number; ready: Promise<void>; used: number };
/** 描き込める絵 */
export type Sheet = { tex: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number };

/** 覚えておくシェーダーの数。超えたら、使っていないものから片付ける */
const KEEP = 120;
/** 覚えておく画像の数。超えたら、しばらく（ミリ秒）使っていないものから片付ける */
const KEEP_PHOTOS = 12, UNUSED = 3000;

export class Gl {
  private gl: WebGL2RenderingContext;
  private vertex: WebGLShader;
  private known = new Map<string, Program | Trouble[]>();
  private photos = new Map<string, Photo>();
  /** カメラの、いまの絵と、1つ前の絵 */
  private seen: { last: Seen | null; now: WebGLTexture; old: WebGLTexture; wide: number; any: boolean } | null = null;
  /** 画面の絵。width と height は、いま用意してある大きさ */
  private desk: { last: Desktop | null; tex: WebGLTexture; width: number; height: number } | null = null;
  private small: { frame: WebGLFramebuffer; data: Float32Array } | null = null;

  constructor(readonly canvas: OffscreenCanvas) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("この PC では、シェーダー（WebGL2）が使えません");
    this.gl = gl;
    this.vertex = this.shader(gl.VERTEX_SHADER, VERTEX);
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }
  private shader(type: number, src: string): WebGLShader {
    const s = this.gl.createShader(type)!;
    this.gl.shaderSource(s, src);
    this.gl.compileShader(s);
    return s;
  }
  /** シェーダーを作る。書き間違いがあれば、うまく動かないところの一覧を返す */
  compile(src: string): Program | Trouble[] {
    const old = this.known.get(src);
    if (old) {
      this.known.delete(src); // 最近使った順に並べる
      this.known.set(src, old);
      return old;
    }
    let made = this.build(src);
    // HLSL では動くのに GLSL では動かない書き方だけなら、直してもう1回。それでもだめなら、直しても残ったまちがいを見せる（直せるほうは、本当の原因ではない）
    if (Array.isArray(made) && mendable(made)) {
      for (const mend of MENDS) {
        const next = mend(src), again: Program | Trouble[] = next === src ? made : this.build(next);
        if (Array.isArray(again) && again.length >= (made as Trouble[]).length) continue;
        made = again;
        if (!Array.isArray(again)) break;
      }
    }
    this.known.set(src, made);
    return made;
  }
  /** 箱1つのコードを、上の直しが無くても動く書き方にする。書き出した HTML や Unity には、上の直しが無いため。
   * srcOf は、コードを、1 番の箱として組み立てる文にする。全部は直せなければ、いちばん直ったものと、残ったまちがいを返す */
  mended(code: string, srcOf: (code: string) => string): Mended {
    const first = this.build(srcOf(code));
    if (!Array.isArray(first)) {
      this.gl.deleteProgram(first.prog);
      return { code, troubles: [] };
    }
    let best: Mended = { code, troubles: first };
    if (!mendable(first)) return best;
    for (const mend of MENDS) {
      // 直したあとに、別の関数のまちがいが見つかることがある。増えなくなるまで、直す所を広げる
      const bad = new Set<number>();
      for (let made = first, size = -1; bad.size > size; ) {
        size = bad.size;
        for (const t of made) if (t.box === 1 && t.line) bad.add(t.line);
        const next = mendCode(code, mend, bad);
        if (next === code || bad.size === size) break;
        const again = this.build(srcOf(next));
        if (!Array.isArray(again)) {
          this.gl.deleteProgram(again.prog);
          return { code: next, troubles: [] };
        }
        if (again.length < best.troubles.length) best = { code: next, troubles: again };
        made = again;
      }
    }
    return best;
  }
  private build(src: string): Program | Trouble[] {
    const { gl } = this, prog = gl.createProgram(), fragment = this.shader(gl.FRAGMENT_SHADER, src);
    gl.attachShader(prog, this.vertex);
    gl.attachShader(prog, fragment);
    gl.linkProgram(prog);
    let made: Program | Trouble[];
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const uniforms = new Map<string, WebGLUniformLocation>(), count: number = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const { name } = gl.getActiveUniform(prog, i)!, at = gl.getUniformLocation(prog, name);
        if (at) uniforms.set(name, at);
      }
      made = { prog, uniforms };
    } else {
      made = troublesOf(gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(prog) || "原因が分からないエラー");
      gl.deleteProgram(prog);
    }
    gl.deleteShader(fragment);
    return made;
  }
  /** 使っていないシェーダーを片付ける */
  sweep(using: ReadonlySet<unknown>) {
    for (const [src, p] of this.known) {
      if (this.known.size <= KEEP) return;
      if (using.has(p)) continue;
      if (!Array.isArray(p)) this.gl.deleteProgram(p.prog);
      this.known.delete(src);
    }
  }

  texture(): WebGLTexture {
    const { gl } = this, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  upload(t: WebGLTexture, source: OffscreenCanvas) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }
  /** 数の並びを、横1列の点（1点に4つ）として渡す。t が無ければ作る */
  uploadRow(t: WebGLTexture | null, data: Float32Array): WebGLTexture {
    const { gl } = this, row = t ?? this.texture();
    gl.bindTexture(gl.TEXTURE_2D, row);
    if (!t) for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    // 絵のための「不透明さを色に掛ける」設定は、数の並びにも効いてしまうので、その間だけ切る
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, data.length / 4, 1, 0, gl.RGBA, gl.FLOAT, data);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return row;
  }
  /** 使う人の画像（data: の文字）。初めて見たものは読み始め、終わるまでは透明にしておく */
  photo(url: string): Photo {
    const { gl } = this, now = performance.now(), old = this.photos.get(url);
    if (old) {
      old.used = now;
      return old;
    }
    for (const [key, p] of this.photos) {
      if (this.photos.size < KEEP_PHOTOS) break;
      if (now - p.used < UNUSED) continue;
      gl.deleteTexture(p.tex);
      this.photos.delete(key);
    }
    const made: Photo = { tex: this.texture(), wide: 1, ready: Promise.resolve(), used: now };
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    // ImageBitmap には、上下の向きと不透明さの設定（pixelStorei）が効かないので、読むときに済ませる
    const read = async () => {
      const [, type, data] = /^data:([^;,]+);base64,(.*)$/.exec(url)!, b = await createImageBitmap(new Blob([Uint8Array.from(atob(data!), (c) => c.charCodeAt(0))], { type }), { imageOrientation: "flipY", premultiplyAlpha: "premultiply" });
      if (this.photos.get(url) !== made) return b.close();
      gl.bindTexture(gl.TEXTURE_2D, made.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
      gl.generateMipmap(gl.TEXTURE_2D);
      made.wide = b.width / b.height;
      b.close();
    };
    this.photos.set(url, made);
    made.ready = read().catch(() => {}); // 壊れた画像は、透明のまま
    return made;
  }
  /** カメラの絵。新しいコマなら、いまの絵を1つ前に回して、読み込む */
  camera(seen: Seen): { now: WebGLTexture; old: WebGLTexture; wide: number } {
    const { gl } = this, put = (t: WebGLTexture, frame: ImageBitmap | null) => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (frame) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    };
    const c = (this.seen ??= { last: null, now: this.texture(), old: this.texture(), wide: 16 / 9, any: true });
    if (c.last === seen) return c;
    c.last = seen;
    const { frame } = seen;
    if (frame) {
      [c.now, c.old] = [c.old, c.now];
      put(c.now, frame);
      if (!c.any) put(c.old, frame); // 映り始めは、比べるものが無い。全体が動いたことにしない
      c.wide = frame.width / frame.height;
    } else if (c.any) for (const t of [c.now, c.old]) put(t, null);
    c.any = !!frame;
    return c;
  }
  /** 画面の絵。新しいものなら読み込む。上下は、届いたときに WebGL の向きになっている */
  desktop(d: Desktop): WebGLTexture {
    const { gl } = this, k = (this.desk ??= { last: null, tex: this.texture(), width: 0, height: 0 });
    if (k.last === d) return k.tex;
    k.last = d;
    gl.bindTexture(gl.TEXTURE_2D, k.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const { width, height } = d, bytes = d.data ? new Uint8Array(d.data) : new Uint8Array(4);
    if (k.width === width && k.height === height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    [k.width, k.height] = [width, height];
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return k.tex;
  }
  drop(t: WebGLTexture) {
    this.gl.deleteTexture(t);
  }

  /** 描き込める絵を作る。fine なら、覚えておくための細かい数（32ビット）。違えば、なめらかに引き伸ばして読める数（16ビット） */
  sheet(width: number, height: number, fine: boolean): Sheet {
    const { gl } = this, tex = this.texture(), frame = gl.createFramebuffer();
    gl.getExtension("EXT_color_buffer_float");
    if (fine) for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fine ? gl.RGBA32F : gl.RGBA16F, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, frame, width, height };
  }
  /** 何も描いていない絵に戻す */
  wipe(s: Sheet) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.frame);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  dropSheet(s: Sheet) {
    this.gl.deleteFramebuffer(s.frame);
    this.gl.deleteTexture(s.tex);
  }
  /** 画面ではなく、絵に描く */
  drawOn(s: Sheet, program: Program, give: (name: string) => Given) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.frame);
    this.draw(program, s.width, s.height, give);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** 左下の width×height に描く */
  draw(program: Program, width: number, height: number, give: (name: string) => Given) {
    const { gl } = this;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program.prog);
    let unit = 0;
    // 先に全部そろえる。give の中でテクスチャを作ることがあり、途中で作ると、割り当てたものが入れ替わる
    for (const [at, v] of [...program.uniforms].map(([name, at]) => [at, give(name)] as const)) {
      if (v === undefined) continue;
      if (typeof v === "number") gl.uniform1f(at, v);
      else if (v instanceof Float32Array) gl.uniform1fv(at, v);
      else if (v && "four" in v) gl.uniform4fv(at, v.four);
      else if (Array.isArray(v)) v.length === 2 ? gl.uniform2fv(at, v) : v.length === 4 ? gl.uniform4fv(at, v) : gl.uniform3fv(at, v);
      else {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v);
        gl.uniform1i(at, unit++);
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }
  /** 頼んだ分を GPU が描き終えるまで待つ。1点だけ読み戻すと、そこまでが済む */
  settle() {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
  /** シェーダーの中で計算した数や色を、count 個ぶん読み戻す */
  read(program: Program, count: number, give: (name: string) => Given): Float32Array {
    const { gl } = this;
    if (!this.small) {
      gl.getExtension("EXT_color_buffer_float");
      const t = gl.createTexture(), frame = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 64, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      this.small = { frame, data: new Float32Array(64 * 4) };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small.frame);
    this.draw(program, 64, 1, give);
    gl.readPixels(0, 0, Math.min(count, 64), 1, gl.RGBA, gl.FLOAT, this.small.data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.small.data;
  }
}
