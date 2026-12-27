// 人に配る2つのファイルを作る：インストーラーと、入れずに使う ZIP
// 使い方：npm run web → npm run pack → release/out/ にできる
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "release/out"), target = process.env.CARGO_TARGET_DIR ?? path.join(root, "app/target");
const { version } = JSON.parse(fs.readFileSync(path.join(root, "app/tauri.conf.json"), "utf8"));
const readme = fs.readFileSync(path.join(root, "release/readme.txt"), "utf8").replace(/\r/g, "");
if (!readme.includes(version)) throw new Error(`release/readme.txt の版が ${version} でない`);
if (!fs.existsSync(path.join(root, "dist/bridge.js"))) throw new Error("先に npm run web");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
execFileSync(process.execPath, [path.join(root, "release/notices.mjs")], { stdio: "inherit" });
// 印（BOM）と CRLF：インストーラーと、古いメモ帳が、字を読みちがえないように
fs.writeFileSync(path.join(out, "readme.txt"), "﻿" + readme.replace(/\n/g, "\r\n"));
execSync("npx tauri build --config release/tauri.release.json --ci", { cwd: root, stdio: "inherit" });

const nsis = path.join(target, "release/bundle/nsis"), made = fs.readdirSync(nsis).filter((f) => f.includes(version) && f.endsWith("-setup.exe"));
if (made.length !== 1) throw new Error(`インストーラーが1つに決まらない：${made}`);
const names = { setup: `ScenePlus-v3-${version}-setup.exe`, zip: `ScenePlus-v3-${version}.zip` };
fs.copyFileSync(path.join(nsis, made[0]), path.join(out, names.setup));
const box = path.join(out, "ScenePlus+ v3");
fs.mkdirSync(box);
fs.copyFileSync(path.join(target, "release/sceneplus.exe"), path.join(box, "ScenePlus+ v3.exe"));
fs.copyFileSync(path.join(out, "readme.txt"), path.join(box, "はじめに読む.txt"));
fs.copyFileSync(path.join(out, "LICENSES.txt"), path.join(box, "LICENSES.txt"));
const quote = (s) => `'${s.replace(/'/g, "''")}'`;
execFileSync("powershell.exe", ["-NoProfile", "-Command", `Compress-Archive -LiteralPath ${quote(box)} -DestinationPath ${quote(path.join(out, names.zip))}`], { stdio: "inherit" });
fs.rmSync(box, { recursive: true });
const notes = (s) => fs.readFileSync(path.join(root, "release/notes.md"), "utf8").replace(/\r/g, "").replace("{{SETUP}}", names.setup).replace("{{ZIP}}", names.zip).replace("{{SUMS}}", s);
const sums = Object.values(names).map((n) => `${createHash("sha256").update(fs.readFileSync(path.join(out, n))).digest("hex")}  ${n}`).join("\n");
fs.writeFileSync(path.join(out, "SHA256.txt"), sums + "\n");
fs.writeFileSync(path.join(out, "notes.md"), notes(sums)); // GitHub に出すときの文
console.log(sums + "\n" + Object.values(names).map((n) => `${n}　${(fs.statSync(path.join(out, n)).size / 1e6).toFixed(1)}MB`).join("\n"));
