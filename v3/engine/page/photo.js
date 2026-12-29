// ───── 入れた画像。このファイルの下のほうにある <img> から読んで、シェーダーに渡す ─────
const 画像 = {};
for (const 番号 of [PHOTOS]) {
  const 元 = document.getElementById(`photo-${番号}`);
  try { await 元.decode(); } catch { throw new Error("画像を読めませんでした"); }
  画像[`photo${番号}`] = テクスチャを作る();
  画像[`wide${番号}`] = 元.naturalWidth / 元.naturalHeight;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, 元);
  gl.generateMipmap(gl.TEXTURE_2D);   // 小さく出しても、ちらつかないように、縮めた写しを作っておく
}
