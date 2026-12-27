// 一緒に配る部品（Rust の部品・React・字体）の使用条件を、1つの文書に集める。人に配るものには、必ず付ける
// 使い方：node release/notices.mjs → release/out/LICENSES.txt
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "release/out");
/** 使用条件の書いてあるファイル。無い部品は、名前と条件の名前だけを書く */
const textsIn = (dir) => fs.readdirSync(dir).filter((f) => /^(licen[sc]e|copying|notice|unlicense|copyright)/i.test(f) && fs.statSync(path.join(dir, f)).isFile()).map((f) => fs.readFileSync(path.join(dir, f), "utf8").replace(/\r/g, "").trim());
const meta = JSON.parse(execFileSync("cargo", ["metadata", "--manifest-path", path.join(root, "app/Cargo.toml"), "--format-version", "1", "--locked", "--filter-platform", "x86_64-pc-windows-msvc"], { maxBuffer: 1e9 }));
// 実際に組み込まれるものだけ：確かめるときと、作るときだけに使う部品は除く
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n])), used = new Set(), walk = (id) => {
  if (used.has(id)) return;
  used.add(id);
  for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) walk(d.pkg);
};
walk(meta.resolve.root);
const parts = meta.packages.filter((p) => used.has(p.id) && p.id !== meta.resolve.root).map((p) => ({ name: `${p.name} ${p.version}`, terms: p.license ?? "（下の文を見る）", from: p.repository ?? "", by: p.authors.join(", ") || `the ${p.name} authors`, texts: textsIn(path.dirname(p.manifest_path)) }));
for (const n of ["react", "react-dom", "scheduler", "@tauri-apps/api", "@fontsource/orbitron", "@fontsource/rajdhani"]) {
  const dir = path.join(root, "node_modules", n), p = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  parts.push({ name: `${n} ${p.version}`, terms: p.license, from: typeof p.repository === "string" ? p.repository : p.repository?.url ?? "", texts: textsIn(dir) });
}
// 使用条件のファイルが入っていない部品には、決まった文を、作った人の名前と一緒に付ける
const MIT = (by) => `MIT License

Copyright (c) ${by}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const BSD = (by) => `BSD 3-Clause License

Copyright (c) ${by}

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;
const mpl = parts.flatMap((p) => p.texts).find((t) => /^Mozilla Public License Version 2\.0/i.test(t));
for (const p of parts.filter((p) => !p.texts.length)) {
  const text = { "MIT": MIT(p.by), "BSD-3-Clause": BSD(p.by), "MPL-2.0": mpl }[p.terms];
  if (!text) throw new Error(`${p.name}（${p.terms}）の使用条件の文が無い。release/notices.mjs に足す`);
  p.texts.push(text);
}
parts.sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
// 同じ文は1つにまとめて、番号で指す
const texts = [];
const at = (t) => { let i = texts.indexOf(t); if (i < 0) i = texts.push(t) - 1; return i + 1; };
const list = parts.map((p) => `${p.name}\n    ${p.terms}${p.from ? `　${p.from.replace(/^git\+|\.git$/g, "")}` : ""}${p.texts.length ? `\n    文：${p.texts.map(at).join("・")}` : ""}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "LICENSES.txt"), "﻿" + [`ScenePlus+ v3 が使っている部品と、その使用条件（${parts.length}個）`, "This application includes the following components. MPL-2.0 components are used unmodified; their source code is available at the addresses below.", list.join("\n"), ...texts.map((t, i) => `${"=".repeat(20)} ${i + 1} ${"=".repeat(20)}\n\n${t}`)].join("\n\n").replace(/\n/g, "\r\n") + "\r\n");
console.log(`部品 ${parts.length}個・文 ${texts.length}つ`);
