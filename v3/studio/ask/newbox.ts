// 新しい箱1つを、生成AI に作ってもらう（ADR 0038）：短い頼む文を作り、返ってきた答えを、箱1つにする。
// 道具を呼んでもらうところと、書き方の違いを直すところは、素材を頼むとき（material.ts）と同じものを使う。
import { boxOf, mainType, TYPE_NAME, type Kind, type PortType } from "../../engine/graph";
import type { Part } from "../../engine/parts";
import { asCode, fence, fences, type Wrong } from "./answer";
import color from "./box/color.md?raw";
import image from "./box/image.md?raw";
import number from "./box/number.md?raw";
import rules from "./box/rules.md?raw";
import { stale, wantsWindows, WINDOWS_TEXT, withGround } from "./draft";
import { finishCode, HANDY_TEXT, withoutTools, wrongText } from "./material";
import { catOf } from "../editor/shelf";

const lf = (s: string) => s.replace(/\r/g, "");
const KINDS: Record<PortType, string> = { image: lf(image).replace("{{TOOLS}}", () => HANDY_TEXT), number: lf(number), color: lf(color) };
/** about：お願いと、いまのコード。ウィンドウの場所の説明は、要るときだけ入れる */
const ruleOf = (type: PortType, about: string) => lf(rules).replace("{{KIND}}", () => KINDS[type]).replace(/\{\{ウィンドウ\}\}\n([\s\S]*?)\{\{\/ウィンドウ\}\}\n/, (_, s: string) => (wantsWindows(about) ? s.replace("{{WINDOWS}}", () => WINDOWS_TEXT) : "")).trimEnd();

/** 新しい箱を頼む文。type：出してほしいもの */
export const askNewBox = (want: string, type: PortType) => asCode(`${ruleOf(type, want)}\n\n## お願い\n${want.trim() ? `次の箱の、HLSL のコードを書いてください：${want.trim()}` : "作りたい箱は、次に伝えます。"}\n`);
/** 答えの箱がうまく動かないとき、直してもらう文。新しい会話に貼っても通じるように、書き方から入れる */
export const askFixBox = (want: string, type: PortType, code: string, troubles: Wrong[]) =>
  asCode(`${ruleOf(type, want + code)}\n\n## 前の答え\n${fence(withoutTools(code))}\n\n${wrongText(code, troubles)}\n## お願い\n「前の答え」の、うまく動かないところを直して、手伝いの関数も含めた全部のコードを、もう一度書いてください。動いているところは、なるべく変えないでください。${want.trim() ? `\nもとのお願い：${want.trim()}` : ""}\n`);

/** problem：箱として読めないところ / notes：動くが、気になるところ。どちらがあっても、置いて自分で直せる */
export type NewBox = { name: string; kind: Kind; code: string; knobs: number; problem: string | null; notes: string[] };
/** 答えから、箱1つを取り出す。無ければ null。type：頼んだもの */
export function readNewBox(text: string, type: PortType): NewBox | null {
  // 箱を組み合わせた作品の答え
  if (/^(?:\/\/\s*)?箱\s*[:：]/m.test(text)) return null;
  const [first] = fences(text).sort((a, b) => b.length - a.length), raw = (first ?? lf(text)).trim(), kind: Kind = /\bfunction\s+draw\s*\(/.test(raw) ? "js" : "hlsl";
  // 1行目の説明が無いと、足した道具の説明が、箱の説明に見えてしまう
  const said = /^\s*\/\//.test(raw) ? raw : `// AIの箱\n${raw}`, code = kind === "js" ? withGround(said) : finishCode(said), box = boxOf({ kind, code });
  if (!box.fn) return null;
  const [, title = "", about = ""] = box.about.match(/^(?:名前\s*[：:]\s*)?(.+?)\s*(?:[：:]\s*(.*))?$/) ?? [], named = title.length <= 16;
  const made = { kind, code: named && about ? code.replace(/^.*/, () => `// ${about}`) : code }, given = mainType(made), why = stale(made);
  const notes = [...(!box.problem && given !== type ? [`頼んだのは${TYPE_NAME[type]}ですが、${TYPE_NAME[given]}を出す箱です`] : []), ...(why ? [`この箱${why}`] : [])];
  return { name: named ? title : "AIの箱", ...made, knobs: box.inputs.filter((a) => a.type !== "image").length, problem: box.problem, notes };
}
/** 道具箱の箱と同じように、作品に置ける形 */
export const partOfNew = ({ name, kind, code }: Pick<NewBox, "name" | "kind" | "code">): Part => ({ id: "", name, cat: catOf({ kind, code }), kind, code, also: "" });
