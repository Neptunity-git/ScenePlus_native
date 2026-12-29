// ───── 前のコマを覚える箱（触った跡など）。絵を2枚持ち、前のコマを読みながら、もう1枚に次のコマを描く ─────
gl.getExtension("EXT_color_buffer_float");
gl.getExtension("EXT_color_buffer_half_float");
const 写す = シェーダーを作る("shader-copy"), 探す = シェーダーを作る("shader-near"), 毎秒 = 60;   // 画面の速さが違っても、同じ速さで消えるように、いつも 1/60 秒ずつ進める
for (const 箱 of 箱の一覧) if (箱.覚える) 箱.次 = シェーダーを作る(`shader-${箱.番号}`);

const 描ける絵 = (幅, 高さ, 形, 引き伸ばし方) => {
  const texture = テクスチャを作る(), frame = gl.createFramebuffer();
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, 引き伸ばし方);
  gl.texStorage2D(gl.TEXTURE_2D, 1, 形, 幅, 高さ);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const 描ける = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return 描ける ? { texture, frame, 幅, 高さ } : null;
};
const 用意する = (箱, 幅, 高さ) => {
  for (const 絵 of 箱.絵たち ?? []) { gl.deleteTexture(絵.texture); gl.deleteFramebuffer(絵.frame); }
  // 細かい数（32ビット）で覚える。それに描けないスマホでは、粗い数（16ビット）で覚える
  const 覚える絵 = () => 描ける絵(幅, 高さ, gl.RGBA32F, gl.NEAREST) ?? 描ける絵(幅, 高さ, gl.RGBA16F, gl.NEAREST);
  箱.絵たち = [覚える絵(), 覚える絵(), 描ける絵(幅, 高さ, gl.RGBA16F, gl.LINEAR)];   // いまの絵・次に描く絵・ほかの箱に見せる写し
  箱.地図 = null;
  if (箱.絵たち.includes(null)) throw new Error("このブラウザでは、触った跡を覚えられません");
  消しておく(箱);
};
const 消しておく = (箱) => {
  for (const { frame } of 箱.絵たち ?? []) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
};

let 進んだ = 0, 前の指 = null, 刻んだ = null, 刻み = [];
document.documentElement.addEventListener("pointerleave", () => { 前の指 = null; });   // 1コマの間に離して触り直しても、前の場所とつながない
const 忘れる = (箱) => { 進んだ = 0; 前の指 = null; 消しておく(箱); };
/** 前のコマからの時間を、1/60 秒ずつに分ける。指は、速く動かしても途切れないように、前の場所からの線にする */
const 刻む = (今) => {
  if (刻んだ === 今) return 刻み;
  const まで = Math.floor(今.time * 毎秒 + 0.001), から = Math.max(Math.min(進んだ, まで), まで - 4);
  刻んだ = 今;
  進んだ = まで;
  if (から === まで) return (刻み = []);
  const 指 = [(今.mouse.x / 今.w * 2 - 1) * 今.w / 720, (1 - 今.mouse.y / 今.h * 2) * 今.h / 720], 前 = 前の指 ?? 指;
  前の指 = 今.touch ? 指 : null;
  const touchHow = [[0, 0, 0, 0], [1, 0, 0, 0], [1, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 1]][今.touch];   // なぞった・左・右・ホイールクリック
  const 途中 = (k) => 指.map((v, n) => 間の数(前[n], v, k)), 回数 = まで - から;
  return (刻み = Array.from({ length: 回数 }, (_, i) => {
    const time = (から + i + 1) / 毎秒;
    return { time, keyTime: Math.min(Math.max(今.keyTime - (今.time - time), 0), 99), touchLine: [...途中(i / 回数), ...途中((i + 1) / 回数)], touchHow, ...ウィンドウの動き(今.w / 720, 今.h / 720, (i + 1) / 回数, から + i === 0) };
  }));
};
/** どこに何かあるかの、粗い地図。何も無い所の計算を飛ばすのに使う。10×10 点を1つにまとめてから、となりまで広げる */
const 地図を作る = (箱, 元) => {
  const 地図 = (箱.地図 ??= [0, 1].map(() => 描ける絵(Math.ceil(元.幅 / 10), Math.ceil(元.高さ / 10), gl.RGBA16F, gl.LINEAR)));
  地図.forEach((g, grow) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.frame);
    塗る(探す, g.幅, g.高さ, { was: grow ? 地図[0].texture : 元.texture, grow });
  });
  return 地図[1].texture;
};
const 進める = (箱, 今, 渡す) => {
  const 幅 = Math.round(今.w / 2), 高さ = Math.round(今.h / 2), 前の絵 = 箱.絵たち?.[0], 刻み = 刻む(今);
  if (!前の絵 || Math.abs(前の絵.幅 - 幅) > 4 || Math.abs(前の絵.高さ - 高さ) > 4) 用意する(箱, 幅, 高さ);
  const 絵 = 箱.絵たち;
  for (const 回 of 刻み) {
    if (箱.次.uniforms.some(([name]) => name === "nearMap")) 渡す.nearMap = 地図を作る(箱, 絵[0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, 絵[1].frame);
    塗る(箱.次, 絵[1].幅, 絵[1].高さ, { ...渡す, ...回, [`was${箱.番号}`]: 絵[0].texture });
    [絵[0], 絵[1]] = [絵[1], 絵[0]];
  }
  if (刻み.length) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, 絵[2].frame);
    塗る(写す, 絵[2].幅, 絵[2].高さ, { was: 絵[0].texture });
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  渡す[`tex${箱.番号}`] = 絵[2].texture;
};
