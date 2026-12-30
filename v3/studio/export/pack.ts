// 人に渡すファイル（ADR 0014・0031）：エフェクトか、箱1つ。書き出した HTML のいちばん下に箱のデータも入れて、アプリで開くと戻るようにする。
// もらったファイルは信じない：データの形を1つずつ確かめ、読めたものだけから組み立て直す。中のコードは、ここでは動かさない。
import { howOf, MODES, type Effect, type Html, type Mode } from "../../engine/effect";
import { boxOf, nodeOf, soloOf, toOf, valueOf, type Kind, type Node, type Value } from "../../engine/graph";
import { HOW, oneLine, toHtml, VALUES, valueName } from "../../engine/page";
import { allText, findSecrets, missingKeys, removeSecrets, type Secret } from "../../engine/secrets";
import { firstCodeOf } from "../../engine/parts";
import type { Mine, MyBox } from "../backend";
import { looksHtml, titleOf } from "../ask/html";
import { connect, setTo, setValue } from "../editor/edit";
import { showBox, type BoxLook } from "../editor/shelf";
import { tr } from "../common/tr";

const HEAD = `<!-- ───── ここから下は、ScenePlus+ で箱に戻すためのデータ。消しても、このページは動く ───── -->\n<script type="application/json" id="sceneplus">\n`;
const TAIL = `\n</script>\n`;
const VERSION = 1;
/** これより大きいファイルは開かない（文字の数） */
const MAX_SIZE = 20_000_000, MAX_NODES = 500;

const tableOf = (name: string) => new RegExp(`(\\nconst ${name} = \\{\\n)([\\s\\S]*?)(\\n\\};)`);
const ROW = /^\s*([\p{ID_Continue}$]+)\s*:\s*("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,/]+)/u;
/** 指紋を取る前の形。2つの表は、書き換えてよいところなので、値を伏せる */
const cover = (html: string) => [VALUES, HOW].reduce((s, name) => s.replace(tableOf(name), (_, a: string, rows: string, b: string) => a + rows.split("\n").map((r) => ROW.exec(r)?.[1] ?? r.trim()).join("\n") + b), html);
/** 中身の指紋（SHA-256）。外で手を入れたかを見分ける */
async function markOf(html: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cover(html)));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Packed = { html: string; secrets: Secret[] } | { problem: string };
/** own：箱1つを渡すとき（1 番の箱）の、箱の値。見本では別の値で動かすことがあるので、分けて入れる */
async function seal(e: Effect, own: MyBox["values"] | undefined, notSecret: ReadonlySet<string>): Promise<Packed> {
  const secrets = findSecrets(allText({ name: e.name, nodes: e.nodes, own })).filter((k) => !notSecret.has(k.text)), clean = removeSecrets({ ...e, own }, secrets), box = own && nodeOf(clean, 1)!;
  const made = toHtml(clean, box && { name: clean.name, about: boxOf(box).about, code: box.code });
  if ("problem" in made) return made;
  const { name, show, shot, nodes, wires } = clean;
  const data = { what: box ? "box" : "effect", version: VERSION, mark: await markOf(made.html), name, show, shot, nodes, wires, own: clean.own };
  const html = made.html.replace(/<\/body>\n<\/html>\n$/, (end) => `\n${HEAD}${JSON.stringify(data).replace(/</g, "\\u003c")}${TAIL}${end}`);
  const left = secrets.find((k) => html.includes(k.text)); // 抜き残しがあれば、渡さない
  return left ? { problem: tr`「${left.name}」の鍵を、抜ききれませんでした` } : { html, secrets };
}
/** 人に渡す HTML を作る。secrets：抜いた鍵。notSecret は、鍵ではないと使う人が言ったもの */
export const pack = (e: Effect, notSecret: ReadonlySet<string> = new Set()) => seal(e, undefined, notSecret);
/** HTML をまるごとエフェクトにしたものは、鍵だけを抜いて、そのまま渡す */
export function packHtml(e: Effect, notSecret: ReadonlySet<string> = new Set()): Packed {
  const { text } = e.html!, secrets = findSecrets(text).filter((k) => !notSecret.has(k.text));
  return { html: removeSecrets({ text }, secrets).text, secrets };
}
/** 道具箱の箱1つを、見本と一緒に HTML にする */
export const packBox = (b: MyBox, notSecret: ReadonlySet<string> = new Set()) => seal(showBox(b), b.values, notSecret);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isValue = (v: unknown): v is Value => isNumber(v) || typeof v === "string";
const KINDS: Kind[] = ["hlsl", "js", "screen"];
const only = <T>(v: unknown, ok: (x: unknown) => x is T) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter((e): e is [string, T] => ok(e[1])));
function readNode(v: unknown): Node | null {
  if (!isObject(v) || !Number.isInteger(v.id) || (v.id as number) < 1 || (v.id as number) > 1e6 || !KINDS.includes(v.kind as Kind) || typeof v.name !== "string" || typeof v.code !== "string") return null;
  return {
    id: v.id as number, name: oneLine(v.name).slice(0, 100) || "箱", base: typeof v.base === "string" ? v.base : "", kind: v.kind as Kind, code: v.code.replace(/\r\n?/g, "\n"),
    values: only(v.values, isValue), to: only(v.to, isNumber), x: isNumber(v.x) ? v.x : 0, y: isNumber(v.y) ? v.y : 0,
    ...(typeof v.memo === "string" && { memo: v.memo }),
  };
}
type Read = Omit<Mine, "version" | "id">;
function readData(data: Record<string, unknown>): Read | null {
  const nodes = Array.isArray(data.nodes) && data.nodes.length <= MAX_NODES ? data.nodes.map(readNode) : [null];
  if (!nodes.every((n) => n !== null) || new Set(nodes.map((n) => n.id)).size !== nodes.length || nodes.filter((n) => n.kind === "screen").length !== 1 || !Array.isArray(data.wires)) return null;
  const show = isObject(data.show) ? data.show : {}, sec = (v: unknown) => (isNumber(v) && v > 0 && v <= 3600 ? v : null);
  let e: Read = { name: oneLine(String(data.name ?? "")).slice(0, 100) || "もらったエフェクト", shot: isNumber(data.shot) && data.shot >= 0 && data.shot <= 10 ? data.shot : 0.5,
    show: { mode: Object.keys(MODES).includes(show.mode as string) ? (show.mode as Mode) : null, seconds: sec(show.seconds), out: sec(show.out) }, nodes, wires: [] };
  // 1本ずつつなぎ直す。輪になるものと、重すぎるものは、ここで断られる
  for (const w of data.wires.slice(0, MAX_NODES * 10)) {
    if (!isObject(w) || typeof w.out !== "string" || typeof w.slot !== "string" || !nodeOf(e, w.from as number) || !nodeOf(e, w.to as number)) return null;
    const next = connect(e, { from: w.from as number, out: w.out, to: w.to as number, slot: w.slot });
    if (typeof next === "string") return null;
    e = next;
  }
  return e;
}

/** 表の中の値を読む。読めなければ undefined */
function readValue(s: string): number | string | undefined {
  if (/^["']/.test(s)) {
    try { return JSON.parse(s[0] === "'" ? JSON.stringify(s.slice(1, -1)) : s) as string; } catch { return undefined; }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
const rowsOf = (html: string, name: string) => (tableOf(name).exec(html)?.[2] ?? "").split("\n").flatMap((r) => {
  const m = ROW.exec(r);
  return m ? [{ name: m[1]!, value: readValue(m[2]!) }] : [];
});
/** 「変えて遊べる値」「出し方」で書き換えられたものを、箱に戻す。戻せないものがあれば lost */
function takeRows(e: Read, html: string): { e: Read; lost: boolean } {
  let lost = false;
  const solo = soloOf(e), places = new Map(e.nodes.filter((n) => !solo || n === solo).flatMap((n) => boxOf(n).inputs.filter((a) => a.type !== "image")
    .flatMap((a) => [false, true].map((q) => [valueName(n, a, !!solo, q), { id: n.id, a, q }] as const).slice(0, solo || a.type !== "number" ? 1 : 2))));
  for (const { name, value } of rowsOf(html, VALUES)) {
    const at = places.get(name), n = at && nodeOf(e, at.id)!;
    if (!at || !n) { lost = true; continue; }
    const { a, q } = at, now = q ? toOf(n, a) : valueOf(n, a);
    const v = a.type === "color" && typeof value === "string" ? value.replace(/^#([\da-f])([\da-f])([\da-f])$/i, "#$1$1$2$2$3$3").toLowerCase() : value;
    if (v === now) continue;
    if (v === undefined || typeof v !== typeof a.def || (a.type === "color" && !/^#[\da-f]{6}$/.test(String(v)))) lost = true;
    else e = q ? setTo(e, n.id, a.name, Number(v)) : setValue(e, n.id, a, v);
  }
  const how = howOf(e, e.show);
  for (const { name, value: v } of rowsOf(html, HOW)) {
    const now = name === "mode" ? how.mode : name === "seconds" ? how.seconds : name === "out" ? how.outSeconds : undefined;
    if (v === now || (name === "out" && how.usesClose)) continue;
    if (name === "mode" ? Object.keys(MODES).includes(String(v)) && (v !== "self" || how.usesClose) : now !== undefined && isNumber(v) && v > 0 && v <= 3600) e = { ...e, show: { ...e.show, [name]: v } };
    else lost = true;
  }
  return { e, lost };
}

/** 1 番の箱を取り出す。own は、ファイルに入っていた箱の値。「変えて遊べる値」で書き換えたものだけ、上から入れる。見本用の箱を変えたところは、使わない */
function takeBox(before: Read, after: Read, own: unknown): BoxLook | null {
  const a = nodeOf(before, 1), b = nodeOf(after, 1);
  if (!a || !b || a.kind === "screen" || boxOf(a).problem) return null;
  let g = { nodes: [{ ...a, values: only(own, isValue) }], wires: [] };
  for (const x of boxOf(a).inputs) if (valueOf(a, x) !== valueOf(b, x)) g = setValue(g, 1, x, valueOf(b, x));
  return { name: before.name, base: firstCodeOf(a) ? a.base : "", kind: a.kind, code: a.code, values: g.nodes[0]!.values };
}

/** touched：値のほかも、手で直してある（箱に戻すと、そこは消える） / keys：まだ入っていない鍵 */
type Got = { touched: boolean; keys: string[] };
/** effect：番号の付いていない、箱に戻したもの */
export type GotEffect = Got & { what: "effect"; effect: Read };
export type GotBox = Got & { what: "box"; box: BoxLook };
/** ふつうの HTML。まるごとエフェクトにする */
export type GotHtml = { what: "html"; name: string; html: Html; keys: string[] };
/** plain：箱に戻さずに、HTML のまま動かすときのもの */
export type Unpacked = (GotEffect & { plain: GotHtml }) | GotBox | GotHtml;
/** fileName は、ページに名前が無いときに使う */
export async function unpack(text: string, fileName = ""): Promise<Unpacked | { problem: string }> {
  if (text.length > MAX_SIZE) return { problem: tr("ファイルが大きすぎます") };
  const html = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), from = html.lastIndexOf(HEAD), to = html.indexOf(TAIL, from);
  // clear：書き出したページは、暗い背景の上に絵を重ねている。アプリの中では、うしろが見えるほうがよい
  const plain = (clear: boolean): GotHtml => ({ what: "html", name: titleOf(html) || fileName.replace(/\.html?$/i, "").slice(0, 40) || "もらった HTML", html: { text: html, clear }, keys: missingKeys(html) });
  if (from < 0 || to < 0) return looksHtml(html) ? plain(false) : { problem: tr("HTML のファイルではないようです。ScenePlus+ に入れられるのは、HTML のファイルだけです") };
  const broken = { problem: tr("箱のデータが壊れていて、読めませんでした") };
  let data: unknown;
  try { data = JSON.parse(html.slice(from + HEAD.length, to)); } catch { return broken; }
  if (!isObject(data)) return broken;
  if ((data.what !== "effect" && data.what !== "box") || !isNumber(data.version) || data.version > VERSION) return { problem: tr("新しい ScenePlus+ で作られたファイルのようです。アプリを新しくしてください") };
  const read = readData(data);
  if (!read) return broken;
  const body = html.slice(0, from - 1) + html.slice(to + TAIL.length), { e, lost } = takeRows(read, body), touched = lost || (await markOf(body)) !== data.mark;
  if (data.what === "effect") return { what: "effect", effect: e, touched, keys: missingKeys(allText(e.nodes)), plain: plain(true) };
  const box = takeBox(read, e, data.own);
  return box ? { what: "box", box, touched, keys: missingKeys(allText(box)) } : broken;
}

const sorted = (o: object) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
/** 同じ中身か。名前と置き場所は見ない */
const lookOf = (e: Pick<Effect, "nodes" | "wires" | "show" | "html">) => JSON.stringify([
  e.html?.text ?? null, e.html?.clear ?? null,
  e.nodes.map((n) => [n.id, n.kind, n.code, sorted(n.values), sorted(n.to)]).sort((a, b) => Number(a[0]) - Number(b[0])),
  e.wires.map((w) => `${w.from}.${w.out}>${w.to}.${w.slot}`).sort(), e.show?.mode ?? null, e.show?.seconds ?? null, e.show?.out ?? null,
]);
export const sameAs = <T extends Effect>(list: T[], e: Read): T | undefined => {
  const look = lookOf(e);
  return list.find((x) => lookOf(x) === look);
};
