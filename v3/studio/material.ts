// 素材1つを、生成AI に作ってもらう（ADR 0034 判断5・8）：短い頼む文を作り、返ってきた答えを、箱1つのコードにする。
// 難しい計算は、こちらで用意した関数（道具）を呼んでもらい、使った分の中身だけを、貼ったときに足す。できたコードは、箱1つで完結する。
import { boxOf, mainType, RANGE, stripComments, valueOf, type Graph, type Node } from "../engine/graph";
import { fence, fences, type Wrong } from "./answer";
import { loneOf } from "./edit";
import craft from "./material/craft.md?raw";
import example from "./material/example.hlsl?raw";
import remix from "./material/remix.md?raw";
import rules from "./material/rules.md?raw";
import toolText from "./material/tools.hlsl?raw";
import tweak from "./material/tweak.md?raw";

const lf = (s: string) => s.replace(/\r/g, "");
/** 道具の関数。1つが「//@ 説明」の行から、次の「//@」の前まで */
export const TOOLS = lf(toolText).split(/^\/\/@ /m).slice(1).map((s) => {
  const cut = s.indexOf("\n"), code = s.slice(cut + 1).trimEnd();
  return { say: s.slice(0, cut), code, name: code.match(/^\w+ (\w+)\(/)![1]! };
});
const CRAFT = lf(craft).replace("{{TOOLS}}", () => TOOLS.map((t) => `- ${t.say}`).join("\n")).replace("{{EXAMPLE}}", () => lf(example).trim());
const FRESH = lf(rules) + CRAFT;
/** いまあるものを変えてもらうときは、手本と手順の代わりに、その素材そのものを渡す */
const BASED = lf(rules) + CRAFT.split("\n## 質を上げる手順")[0];

/** 短い頼む文で頼める箱：絵の入口が無く、絵を1枚出す HLSL の箱 */
export const isMaterial = (n: Node) => n.kind === "hlsl" && mainType(n) === "image" && !boxOf(n).inputs.some((a) => a.type === "image");
/** 箱が1つだけのもので、それが素材なら、その箱 */
export function materialOf(g: Graph): Node | null {
  const n = loneOf(g);
  return n && isMaterial(n) ? n : null;
}

/** コードから、こちらで足した道具を抜く（頼む文を短くするため） */
const withoutTools = (code: string) => TOOLS.reduce((s, t) => s.replace(t.code + "\n", () => ""), lf(code));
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
  const wish = want.trim() || "作りたい素材は、次に伝えます。";
  return base ? `${BASED}${lf(remix)}\n## 土台の素材\n${fence(withoutTools(titled(base, bake(base))))}\n\n## お願い\n土台の素材を、次のように作り変えてください：${wish}\n` : `${FRESH}\n## お願い\n${wish}\n`;
};
const wrongText = (code: string, troubles: Wrong[]) => {
  const lines = code.split("\n");
  // 行の番号は、抜いた道具の分だけずれるので、その行の中身で伝える
  return `うまく動かないところ：\n${troubles.map((t) => `- ${t.line && lines[t.line - 1]?.trim() ? `「${lines[t.line - 1]!.trim()}」の行：` : ""}${t.text}${t.raw && t.raw !== t.text ? `（${t.raw}）` : ""}`).join("\n")}\n`;
};
/** いまの素材の、一部だけを変えてもらう文。troubles があれば、それも直してもらう */
export function askChangeText(want: string, now: Node, troubles: Wrong[] = []): string {
  const wish = want.trim() || (troubles.length ? "うまく動かないところを直してください。見た目は、なるべく変えないでください。" : "変えたいところは、次に伝えます。"), code = bake(now);
  return `${BASED}${lf(tweak)}\n## いまの素材\n${fence(withoutTools(code))}\n${troubles.length ? "\n" + wrongText(code, troubles) : ""}\n## お願い\nいまの素材を、次のように変えてください：${wish}\n`;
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
/** AI がよくする書き方の違いを、そろえる。最後の引数のうしろの「)」がコメントの前にあると、主役の関数が見つからない。float3(0.5) は、Unity では動かない */
const tidy = (code: string) => code.replace(/(\n[ \t]*float3?\s+\w+)[ \t]*\)([ \t]*\/\/[^\n]*)\n\s*\{/g, "$1$2\n) {")
  .replace(/\bfloat([234])\(\s*(-?\d+(?:\.\d*)?)\s*\)/g, (_, n: string, x: string) => `float${n}(${Array(Number(n)).fill(x).join(", ")})`);
/** AI の答えのコードを、そのまま箱に入れられる形にする */
export const finishCode = (code: string) => withTools(tidy(code));

export type Material = { name: string; code: string; knobs: number; problem: string | null };
/** 答えから、名前とコードを取り出す。素材1つ分のコードが無ければ null */
export function readMaterial(text: string): Material | null {
  // 箱を組み合わせた作品の答え
  if (/^(?:\/\/\s*)?箱\s*[:：]/m.test(text)) return null;
  // 囲みが無くても、いくつかに分かれていても、いちばん長いコードを使う
  const [first] = fences(text).sort((a, b) => b.length - a.length), code = finishCode((first ?? lf(text)).trim()), n = { kind: "hlsl" as const, code }, box = boxOf(n);
  if (!box.fn || !/\buv\b/.test(code) || box.outputs[0]?.type !== "image") return null;
  const title = box.about.split(/[：:]/)[0]!.trim(); // 長ければ、名前ではなく説明の文
  return { name: title && title.length <= 16 ? title : "AI の素材", code, knobs: box.inputs.length, problem: box.problem };
}
