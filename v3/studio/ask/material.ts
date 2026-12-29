// 素材1つを、生成AI に作ってもらう（ADR 0034 判断5・8）：短い頼む文を作り、返ってきた答えを、箱1つのコードにする。
// 難しい計算は、こちらで用意した関数（道具）を呼んでもらい、使った分の中身だけを、貼ったときに足す。できたコードは、箱1つで完結する。
import { boxOf, keeps, mainType, RANGE, stripComments, takesPhoto, valueOf, type Graph, type Node } from "../../engine/graph";
import { asCode, fence, fences, type Wrong } from "./answer";
import { loneOf } from "../editor/edit";
import craft from "./material/craft.md?raw";
import example from "./material/example.hlsl?raw";
import remix from "./material/remix.md?raw";
import rules from "./material/rules.md?raw";
import sceneText from "./material/scenes.md?raw";
import toolText from "./material/tools.hlsl?raw";
import tweak from "./material/tweak.md?raw";

const lf = (s: string) => s.replace(/\r/g, "");
/** 道具の関数。1つが「//@ 説明」の行から、次の「//@」の前まで */
export const TOOLS = lf(toolText).split(/^\/\/@ /m).slice(1).map((s) => {
  const cut = s.indexOf("\n"), code = s.slice(cut + 1).trimEnd();
  return { say: s.slice(0, cut), code, name: code.match(/^\w+ (\w+)\(/)![1]!, form: formOf(code.match(/^(\w+) \w+\(([^)]*)\)/)!) };
});
/** 関数の、返すものと受け取るものの種類。「float3(float2,float)」 */
function formOf([, type, args]: RegExpMatchArray): string {
  return `${type}(${args!.split(",").map((a) => a.trim().replace(/\s+\w+$/, "")).join(",")})`;
}
const tell = (list: typeof TOOLS) => list.map((t) => `- ${t.say}\n`).join("");
type Scene = { name: string; words: string[]; not: string[]; needs: string[]; instead: string[]; tools: typeof TOOLS; usual: boolean; rule: string };
/** 場面を描く道具の組（scenes.md）。お願いの言葉に合う組だけを、頼む文に入れる（ADR 0040） */
export const SCENES: Scene[] = lf(sceneText).split(/^# /m).slice(1).map((s) => {
  const words = (key: string) => s.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1]!.split(" ") ?? [];
  return { name: s.slice(0, s.indexOf("\n")), words: words("言葉"), not: words("除く"), needs: words("ともに"), instead: words("代わり"), usual: words("迷ったら").length > 0, tools: words("道具").map((n) => TOOLS.find((t) => t.name === n)!), rule: s.trimEnd().split("\n").at(-1)! };
});
/** お願いの言葉か、いまのコードに合う組。いっしょに要る組（ともに）も足す。代わりになる組（代わり）は、その組も合うときと、いっしょに要る組がもう使われているときだけ、入れ替える。お願いがまだ無いときは、いろいろなお題に使える組（迷ったら: 渡す）にする */
export function scenesFor(want: string, code = ""): Scene[] {
  // 素材が自分で作った、同じ名前の関数（beam など）は、道具に数えない
  const own = code ? boxOf({ kind: "hlsl", code }).functions : [], used = (s: Scene) => s.tools.some((t) => !own.includes(t.name) && calls(code, t.name)), has = (list: Scene[], names: string[]) => names.every((n) => list.some((s) => s.name === n));
  const hit = SCENES.filter((s) => {
    if (!want.trim() && s.usual) return true;
    const w = s.not.reduce((t, x) => t.replaceAll(x, "　"), want.toLowerCase());
    return s.words.some((x) => w.includes(x)) || used(s);
  }).filter((s, _, hit) => used(s) || has(hit, s.instead) || (s.needs.length > 0 && has(hit, s.needs)));
  return SCENES.filter((s) => (hit.includes(s) || hit.some((h) => h.needs.includes(s.name))) && !hit.some((h) => h.instead.includes(s.name)));
}
/** 輪郭のある形を、立体に見せる道具（ADR 0048）。素材は画面いっぱいに敷くので、教えない */
export const SHAPING = ["taper", "fuse", "plump", "gel", "jello"];
const BASIC = tell(TOOLS.filter((t) => !t.say.startsWith("（中で使う）") && !SHAPING.includes(t.name) && !SCENES.some((s) => s.tools.includes(t))));
/** 形や絵の箱で呼んでもらう道具。ほかの絵と重ねて使うので、場面をまるごと描くもの（city・sea など）は教えない。それは素材で頼む */
const HANDY = ["dice", "noise", "cloud", "flow", "cells", "turn", "stroke", "neon", "rainbow", "film", "tilt", "light", "blend3", ...SHAPING];
export const HANDY_TEXT = tell(TOOLS.filter((t) => HANDY.includes(t.name))).trimEnd();
/** 街の番号（どんな街並みになるか）。AI に選ばせると、いつも同じ番号になるので、お願いの言葉から決めて渡す */
const townOf = (want: string) => [...want].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 499, 7);
const craftOf = (scenes: Scene[], want: string) => lf(rules) + lf(craft).replace("{{TOOLS}}\n", () => BASIC).replace("{{EXAMPLE}}", () => lf(example).trim())
  .replace("{{SCENES}}", () => (scenes.length ? `\n### 場面を描く道具（写真のような質になる。お願いに合うなら、必ずこれで描く）\n${scenes.some((s) => s.name.endsWith("夜の街")) ? `今回の街の番号は ${townOf(want)}.0。\n` : ""}${scenes.map((s) => `【${s.name}】${s.rule}\n${tell(s.tools)}`).join("")}` : ""));
/** 一から作ってもらうとき。どの組に合うか分からないお題（「記憶」など）でも、AI が場面を選べるように、お願いが無いときと同じ組を渡す */
export const freshScenes = (want: string) => { const s = scenesFor(want); return s.length ? s : scenesFor(""); };
const fresh = (want: string) => craftOf(freshScenes(want), want);
/** いまあるものを変えてもらうときは、手本と手順の代わりに、その素材そのものを渡す */
const based = (want: string, code: string) => craftOf(scenesFor(want, code), want).split("\n## 質を上げる手順")[0]!;
/** 頼む文に入る組の名前。画面で伝える */
export const scenesTold = (want: string, from?: Node) => (from ? scenesFor(want, withoutTools(from.code)) : freshScenes(want)).map((s) => s.name);

/** 短い頼む文で頼める箱：絵の入口が無く、絵を1枚出す HLSL の箱 */
export const isMaterial = (n: Node) => n.kind === "hlsl" && mainType(n) === "image" && !keeps(n) && !takesPhoto(n) && !boxOf(n).inputs.some((a) => a.type === "image");
/** 箱が1つだけのもので、それが素材なら、その箱 */
export function materialOf(g: Graph): Node | null {
  const n = loneOf(g);
  return n && isMaterial(n) ? n : null;
}

/** コードから、こちらで足した道具を抜く（頼む文を短くするため）。2026-12-27 までの city（1つの長い関数）も抜く。いまの city は同じ街を描くので、答えには、いまのものが足される */
export function withoutTools(code: string): string {
  const rest = TOOLS.reduce((s, t) => s.replace(t.code + "\n", () => ""), lf(code));
  return drop(rest, functionsOf(rest).filter((f) => f.name === "city" && rest.slice(f.from, f.to).includes(OLD_CITY)));
}
const OLD_CITY = "float3 o = skyEye(0.5 + 0.8 * tall, t * 0.15), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);";
/** つまみで変えた値を、コードの中の初めの値にする。AI は、コードしか見ないため */
export function bake(n: Node): string {
  return boxOf(n).inputs.reduce((code, a) => {
    const v = valueOf(n, a);
    if (v === a.def) return code;
    const next = code.replace(new RegExp(`(\\b${a.name}\\s*,?\\s*//[^\\n：:]*?(?:${RANGE}\\s*)?[=＝]\\s*)(?:#[0-9a-fA-F]{6}|-?\\d+(?:\\.\\d+)?)`), (_, head: string) => head + v);
    return boxOf({ kind: n.kind, code: next }).inputs.find((x) => x.name === a.name)?.def === v ? next : code;
  }, n.code);
}

/** 1行目を「// 名前：説明」の形にそろえる。違うと、AI がそれをまねて、答えに名前を書かない */
const titled = (n: Node, code: string) => (/[：:]/.test(boxOf(n).about) ? code : code.replace(/^\s*\/\/[ \t]*/, () => `// ${n.name}：`));
/** 新しく作ってもらう文。base があれば、それを土台に作り変えてもらう */
export const askNewText = (want: string, base?: Node) => {
  const wish = want.trim() || "作りたい素材は、次に伝えます。", made = want.trim() ? "次の素材の、HLSL のコードを書いてください：" : "";
  return asCode(base ? `${based(want, withoutTools(base.code))}${lf(remix)}\n## 土台の素材\n${fence(withoutTools(titled(base, bake(base))))}\n\n## お願い\n土台の素材を、次のように作り変えてください：${wish}\n` : `${fresh(want)}\n## お願い\n${made}${wish}\n`);
};
export const wrongText = (code: string, troubles: Wrong[]) => {
  const lines = code.split("\n");
  // 行の番号は、抜いた道具の分だけずれるので、その行の中身で伝える
  return `うまく動かないところ：\n${troubles.map((t) => `- ${t.line && lines[t.line - 1]?.trim() ? `「${lines[t.line - 1]!.trim()}」の行：` : ""}${t.text}${t.raw && t.raw !== t.text ? `（${t.raw}）` : ""}`).join("\n")}\n`;
};
/** いまの素材の、一部だけを変えてもらう文。troubles があれば、それも直してもらう */
export function askChangeText(want: string, now: Node, troubles: Wrong[] = []): string {
  const wish = want.trim() || (troubles.length ? "うまく動かないところを直してください。見た目は、なるべく変えないでください。" : "変えたいところは、次に伝えます。"), code = bake(now);
  return asCode(`${based(want.trim() || (troubles.length ? wish : ""), withoutTools(code))}${lf(tweak)}\n## いまの素材\n${fence(withoutTools(code))}\n${troubles.length ? "\n" + wrongText(code, troubles) : ""}\n## お願い\nいまの素材を、次のように変えてください：${wish}\n`);
}

const calls = (code: string, name: string) => new RegExp(`\\b${name}\\s*\\(`).test(stripComments(code));
/** 呼んでいるのに中身が無い道具を、コードに足す。道具が使う道具も足す。1行目の説明は、1行目のまま残す */
export function withTools(code: string): string {
  const own = boxOf({ kind: "hlsl", code }).functions, use = new Set<string>();
  const add = (text: string) => {
    for (const t of TOOLS) {
      if (use.has(t.name) || own.includes(t.name) || !calls(text, t.name)) continue;
      use.add(t.name);
      add(t.code.slice(t.code.indexOf("{")));
    }
  };
  add(code);
  if (!use.size) return code;
  const lines = code.split("\n"), head = lines[0]!.startsWith("//") ? lines.splice(0, 1) : ["// 素材"];
  return [...head, ...TOOLS.filter((t) => use.has(t.name)).map((t) => t.code), ...lines].join("\n");
}
type Fn = { name: string; form: string; from: number; to: number };
/** コードの中の関数。from は、すぐ上の説明のコメントから（1行目の、素材の説明は入れない） */
function functionsOf(code: string): Fn[] {
  const plain = code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, " ")), list: Fn[] = [];
  for (const m of plain.matchAll(/^[ \t]*(float[234]?)\s+(\w+)\s*\(([^)]*)\)\s*\{/gm)) {
    let to = m.index + m[0].length, from = m.index;
    for (let deep = 1; to < plain.length && deep; to++) deep += plain[to] === "{" ? 1 : plain[to] === "}" ? -1 : 0;
    for (let above; (above = code.slice(0, from).match(/\n([ \t]*\/\/[^\n]*\n)$/)); ) from -= above[1]!.length;
    list.push({ name: m[2]!, form: formOf([m[0], m[1]!, m[3]!] as unknown as RegExpMatchArray), from, to: to + (code[to] === "\n" ? 1 : 0) });
  }
  return list;
}
const drop = (code: string, all: Fn[]) => [...all].sort((a, b) => b.from - a.from).reduce((s, f) => s.slice(0, f.from) + s.slice(f.to), code);
/** AI が、用意してある道具を自分で書き直していたら、こちらのものに戻す。書き直したものは、たいてい簡単な作りで、見た目が大きく落ちる（2026-12-22 の「雨の窓」）。
 * dropsRain のように、名前に何かを足したものは、3つ以上そろっているときだけ戻す（わざと作った変わり種を、消さないように）。keep：土台のコード。そこにある関数は、その素材のものなので残す */
export function realTools(code: string, keep = ""): string {
  const kept = new Set(functionsOf(keep).map((f) => f.name)), main = boxOf({ kind: "hlsl", code }).fn, own = functionsOf(code).filter((f) => f.name !== main && !kept.has(f.name));
  const same = own.filter((f) => TOOLS.some((t) => t.name === f.name && t.form === f.form));
  const like = own.flatMap((f) => { const t = TOOLS.find((t) => t.form === f.form && !kept.has(t.name) && !own.some((x) => x.name === t.name) && new RegExp(`^${t.name}(?:[A-Z_]\\w*|\\d+)$`).test(f.name) && !calls(code, t.name)); return t ? [{ f, t }] : []; });
  const swap = like.length >= 3 ? like : [];
  if (!same.length && !swap.length) return code;
  let next = drop(code, [...same, ...swap.map((x) => x.f)]);
  for (const { f, t } of swap) next = next.replace(new RegExp(`\\b${f.name}\\b(?=\\s*\\()`, "g"), t.name);
  // 書き直した道具だけが使っていた関数は、もう要らない
  for (let idle; (idle = functionsOf(next).filter((f) => f.name !== main && !kept.has(f.name) && next.match(new RegExp(`\\b${f.name}\\b`, "g"))!.length === 1)).length; ) next = drop(next, idle);
  return next;
}
/** AI がよくする書き方の違いを、そろえる。最後の引数のうしろの「)」がコメントの前にあると、主役の関数が見つからない。float3(0.5) は、Unity では動かない */
const tidy = (code: string) => code
  // 1行目の「名前」という字まで、そのまま写してくる（「// 名前：雨の窓辺 — 雨粒の向こうの街」）
  .replace(/^\s*\/\/[ \t]*(?:素材の)?名前[ \t]*[：:][ \t]*([^\n]*)/, (_, s: string) => `// ${/[：:]/.test(s) ? s : s.replace(/\s*(?:[—―–]+|\s-\s)\s*/, "：")}`)
  .replace(/(\n[ \t]*float3?\s+\w+)[ \t]*\)([ \t]*\/\/[^\n]*)\n\s*\{/g, "$1$2\n) {")
  .replace(/\bfloat([234])\(\s*(-?\d+(?:\.\d*)?)\s*\)/g, (_, n: string, x: string) => `float${n}(${Array(Number(n)).fill(x).join(", ")})`);
/** AI の答えのコードを、そのまま箱に入れられる形にする。keep：土台か、いまのコード */
export const finishCode = (code: string, keep = "") => withTools(realTools(tidy(code), withoutTools(keep)));

export type Material = { name: string; code: string; knobs: number; problem: string | null };
/** 答えから、名前とコードを取り出す。素材1つ分のコードが無ければ null */
export function readMaterial(text: string, keep = ""): Material | null {
  // 箱を組み合わせた作品の答え
  if (/^(?:\/\/\s*)?箱\s*[:：]/m.test(text)) return null;
  // 囲みが無くても、いくつかに分かれていても、いちばん長いコードを使う
  const [first] = fences(text).sort((a, b) => b.length - a.length), code = finishCode((first ?? lf(text)).trim(), keep), n = { kind: "hlsl" as const, code }, box = boxOf(n);
  if (!box.fn || !/\buv\b/.test(code) || box.outputs[0]?.type !== "image") return null;
  const title = box.about.split(/[：:]/)[0]!.trim(); // 長ければ、名前ではなく説明の文
  return { name: title && title.length <= 16 ? title : "AI の素材", code, knobs: box.inputs.length, problem: box.problem };
}
