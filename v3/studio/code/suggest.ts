// コードの補完：カーソルの所に書けるものを並べる（ADR 0020）。文字を見て決めるだけで、画面には触らない。
import { boxOf, GIVEN, mainType, nodeOf, PHOTO, stripComments, type Arg, type Box, type Graph, type Kind, type Out } from "../../engine/graph";
import { partOf } from "../../engine/parts";
import { boxLines, emptyImage, HALF, keyOf, keyText, KINDS, kindOf, named, readText, refText, RESERVED, tokensOf, type Names, type Token } from "./code";
import { CTX, GIVEN_TIPS, HLSL_FUNCTIONS, HLSL_GIVEN, HLSL_SNIPPETS, HLSL_TYPES, JS_SNIPPETS, LIST, MATH, type Word } from "./words";

export type Suggestion = {
  label: string;
  /** 入れる文字 */
  insert: string;
  /** 入れたあと、カーソルを終わりから何文字戻すか */
  back?: number;
  /** 言葉の色（style.css の .t-◯◯） */
  type?: string;
  /** 名前の横に出す、短い説明 */
  detail?: string;
  tip?: string;
  /** ほかの呼び名。これを打っても見つかる */
  also?: string;
  /** 入れたあと、続けて次の候補を出す */
  again?: boolean;
};
/** from から、カーソルまでを置き換える。firm：初めから1つ目を選んでおく（選んでいない間は、Enter はふつうの改行になる） */
export type Found = { from: number; list: Suggestion[]; firm: boolean };
/** asked：Ctrl+スペースで呼ばれた */
export type Suggest = (text: string, at: number, asked: boolean) => Found | null;

/** 道具箱の箱を先に、見本を後に */
const ALL = [...KINDS].sort(([, a], [, b]) => Number(!partOf(a.base)) - Number(!partOf(b.base)));
/** 出す候補の数。箱と素材の全部より多くしておく */
const MOST = 100;
/** カタカナとひらがな、大文字と小文字を、同じものとして比べる */
const plain = (s: string) => s.toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
/** 打ちかけの言葉に合うものを、よく合う順に並べる */
export function match(word: string, list: Suggestion[]): Suggestion[] {
  const w = plain(word), inOrder = (s: string) => { let i = 0; for (const c of s) if (c === w[i]) i++; return i === w.length; };
  const score = (s: Suggestion) => {
    const label = plain(s.label);
    if (label.startsWith(w)) return 0;
    const also = plain(s.also ?? "").split(" ");
    if (also.some((x) => x.startsWith(w))) return 1;
    if (label.includes(w)) return 2;
    return /^[\w$]{2,}$/.test(w) && label[0] === w[0] && inOrder(label) ? 3 : 9;
  };
  return list.map((s) => ({ s, n: score(s) })).filter((x) => x.n < 9).sort((a, b) => a.n - b.n).slice(0, MOST).map((x) => x.s);
}

/** カーソルの前の言葉を見る。tokens は、打ちかけの言葉を除いたもの */
function before(text: string, at: number): { word: string; from: number; tokens: Token[] } | null {
  const lines = text.slice(0, at).split("\n"), tokens = lines.flatMap((l, i) => tokensOf(l, i + 1)), last = tokens.at(-1);
  const here = last?.line === lines.length ? last : undefined;
  if (here && ["comment", "string", "number"].includes(here.type)) return null; // 説明・文字・数を書いている途中
  const word = here?.type === "word" ? here.text : "";
  return { word, from: at - word.length, tokens: (word ? tokens.slice(0, -1) : tokens).filter((t) => t.type !== "space" && t.type !== "comment") };
}
/** 見つけたものを、打ちかけの言葉で絞る。もう全部打ってあるなら、出さない */
function found(text: string, word: string, from: number, all: Suggestion[], firm: boolean): Found | null {
  const list = match(word, all), full = HALF[text[from - 1] ?? ""];
  if (!list.length || (word && list[0]!.insert === word)) return null;
  // すぐ前の記号が全角なら、半角に直して入れる（日本語の名前を打つと、「箱。」のようになりやすい）
  return full ? { from: from - 1, list: list.map((s) => ({ ...s, insert: full + s.insert })), firm } : { from, list, firm };
}

// ───── つなぎ方のコード ─────
const COLORS: [string, string][] = [["#ff4d4d", "赤"], ["#ff9d3c", "だいだい"], ["#ffe14d", "黄"], ["#39ff14", "緑"], ["#14fac8", "青緑"], ["#4d8dff", "青"], ["#b44dff", "むらさき"], ["#ff4dff", "桃"], ["#ffffff", "白"]];
const CLOSE: Record<string, number> = { "(": 1, "{": 1, "[": 1, ")": -1, "}": -1, "]": -1 };

export function suggestWiring(text: string, at: number, g: Graph, names: Names, asked = false): Found | null {
  const now = before(text, at);
  if (!now) return null;
  const { word, from, tokens } = now, after = text.slice(at), next = after.trimStart()[0] ?? "";
  const start = tokens.findLastIndex((t) => t.text === "const" || t.text === "let" || t.text === "画面");
  const words = tokens.slice(Math.max(start, 0)).map((t) => HALF[t.text] ?? t.text), line = tokens[start]?.line ?? Infinity;
  const give = (all: Suggestion[], firm = true) => found(text, word, from, all, firm || asked || word !== "");

  const { items, screen } = readText(text), above = items.filter((x) => x.line < line);
  const shapeOf = (name: string, kind: string): Box | null => {
    const old = nodeOf(g, names.get(name) ?? -1), n = old && kindOf(old) === kind ? old : KINDS.get(kind);
    return n ? boxOf(n) : null;
  };
  /** 上にある箱の、その形の出口。近いものから順 */
  const refs = (type: string): Suggestion[] => above.toReversed().flatMap((x) => {
    const outs = shapeOf(x.name, x.kind)?.outputs ?? [];
    return outs.filter((o) => o.type === type).map((o) => ({ label: refText(x.name, outs, o), insert: refText(x.name, outs, o), type, detail: `箱.${x.kind}`, tip: o.tip, also: `${keyOf(outs, o)} ${o.name}` }));
  });
  const outsOf = (name: string, type: string): Suggestion[] => {
    const item = items.find((x) => x.name === name), outs = (item && shapeOf(item.name, item.kind)?.outputs) ?? [];
    return outs.filter((o) => o.type === type && !keyText(outs, o).startsWith('"')).map((o: Out) => ({ label: keyOf(outs, o), insert: keyOf(outs, o), type, tip: o.tip, also: o.name }));
  };
  /** 箱の種類。head を前に付けて入れる。変えられる値は、全部書いて入れる（ADR 0020 判断1） */
  const kinds = (head: (kind: string) => string, label = (kind: string) => kind): Suggestion[] => ALL.map(([kind, o]) => {
    const { inputs, about } = boxOf(o), images = refs("image"), part = partOf(o.base), tail = next === ";" ? "" : ";";
    const args = inputs.map((a) => {
      const key = keyText(inputs, a), image = a.type === "image" ? images.shift() : undefined; // 絵の入口には、近くの箱をつないでおく
      return a.type === "image" ? (image ? `${key}: ${image.insert}` : emptyImage(key)) : `${key}: ${JSON.stringify(a.def)}`;
    });
    const all = next === "(" ? kind : boxLines(kind, args).join("\n").replace(/^箱\./, "").replace(/;$/, tail);
    return { label: label(kind), insert: head(kind) + all, type: mainType(o), detail: part ? (o.kind === "js" ? "JavaScript" : "") : "素材", tip: about, also: `${kind} ${o.base.replace(/^\w+:/, "")} ${part?.also ?? ""}` };
  });
  /** 行の終わりなら、次の値を続けて書けるように , を付ける */
  const comma = (list: Suggestion[]) => (!/^[^\S\n]*(\n|$|\/\/)/.test(after) ? list : list.map((s) => (s.back ? { ...s, insert: s.insert + ",", back: s.back + 1 } : { ...s, insert: s.insert + "," })));
  const values = (a: Arg): Suggestion[] => {
    const first = JSON.stringify(a.def), linked = a.port ? refs(a.type) : [];
    if (a.type === "image") return linked;
    const same: Suggestion = { label: first, insert: first, type: a.type === "number" ? "value" : "string", detail: "初めの値", tip: a.type === "number" ? `${a.min}〜${a.max} の間の数。${a.tip}` : a.tip };
    if (a.type === "number") {
      const mix = `lerp(${a.min}, ${a.max}, )`;
      return [same, ...linked, ...(linked.length ? [{ label: "lerp", insert: mix, back: 1, type: "kind", detail: "動く幅を決めてつなぐ", tip: "つないだ数が 0 のときの値と、1 のときの値を決める", again: true }] : [])];
    }
    return [same, ...linked, ...(a.type === "color" ? COLORS.map(([c, name]) => ({ label: JSON.stringify(c), insert: JSON.stringify(c), type: "string", detail: name, also: name })) : [])];
  };

  // 文の初め：箱を1つ足す行か、画面の行
  let depth = 0;
  for (const t of words) depth += CLOSE[t] ?? 0;
  const end = words.at(-1);
  if (start < 0 || (depth <= 0 && (end === ";" || end === ")"))) {
    if (!word && !asked) return null;
    const used = new Set([...items.map((x) => x.name), ...RESERVED]);
    const free = (kind: string) => { let name = kind, k = 1; while (used.has(name)) name = kind + ++k; return name; };
    const show: Suggestion[] = screen ? [] : [{ label: "画面", insert: "画面();", back: 2, type: "kind", tip: "画面に出す箱を決める", also: "gamen screen", again: true }];
    return give([...show, ...kinds((kind) => `const ${free(kind)} = 箱.`).map((s) => ({ ...s, detail: s.detail || "箱を足す", also: `${s.also} 箱 const` }))]);
  }
  if (words[0] === "画面") return words.length === 2 ? give(refs("image")) : words.length === 4 && end === "." ? give(outsOf(words[2]!, "image")) : null;
  if (words[2] !== "=") return null; // 名前を付けているところ
  if (words.length === 3) return give(kinds(() => "箱.", (kind) => `箱.${kind}`));
  if (words.length === 5 && end === ".") return give(kinds(() => ""));
  if (words[7] !== "{") return null;

  const box = shapeOf(words[1]!, words[5]!);
  if (!box) return null;
  const parts: string[][] = [[]];
  depth = 0;
  for (const t of words.slice(8)) {
    depth += CLOSE[t] ?? 0;
    if (t === "," && !depth) parts.push([]);
    else parts.at(-1)!.push(t);
  }
  if (depth < 0) return null;
  const strip = (s: string) => s.replace(/^["']|["']$/g, ""), part = parts.at(-1)!, argOf = (key: string | undefined) => (key === undefined ? undefined : named(box.inputs, strip(key)));
  if (!part.length) {
    // 値の名前。まだ書いていないものだけ
    const rest = tokensOf(after.split("}")[0]!.replace(/\/\/.*/g, "")).filter((t) => t.type !== "space").map((t) => t.text);
    const written = new Set([...parts.map((p) => argOf(p[0])), ...rest.flatMap((t, i) => (HALF[rest[i + 1]!] ?? rest[i + 1]) === ":" ? [argOf(t)] : [])]);
    return give(box.inputs.filter((a) => !written.has(a)).map((a) => ({ label: keyOf(box.inputs, a), insert: keyText(box.inputs, a) + (next === ":" ? "" : ": "), type: a.type === "text" ? "string" : a.type, tip: a.tip, detail: a.type === "number" ? `${a.min}〜${a.max}` : "", also: a.name, again: next !== ":" })), false);
  }
  const a = part[1] === ":" ? argOf(part[0]) : undefined, value = part.slice(2);
  if (!a) return null;
  if (!value.length) return give(comma(values(a)));
  if (end === ".") return give(outsOf(value.at(-2) ?? "", a.type));
  if (value[0] === "lerp" && end === "," && value.filter((t) => t === ",").length === 2) return give(refs("number"));
  return null;
}

// ───── 箱の中身のコード ─────
const SWIZZLE: Record<string, [string, string][]> = {
  float2: [["x", "横"], ["y", "縦"], ["xy", "横と縦"], ["yx", "横と縦を入れ替える"]],
  float3: [["r", "赤"], ["g", "緑"], ["b", "青"], ["rgb", "色ぜんぶ"], ["x", "1つ目"], ["y", "2つ目"], ["z", "3つ目"], ["xy", "1つ目と2つ目"]],
  float4: [["rgb", "色"], ["a", "不透明さ。0 で透明"], ["r", "赤"], ["g", "緑"], ["b", "青"], ["rgba", "色と不透明さ"], ["xy", "1つ目と2つ目"]],
};
const ofWords = (list: Word[], type: string, next: string): Suggestion[] => list.map(({ label, args, tip }) => {
  if (!args || next === "(") return { label, insert: label, type, tip, detail: args };
  return args === "()" ? { label, insert: label + "()", type, tip, detail: args } : { label, insert: label + "()", back: 1, type, tip, detail: args };
});

/** x と y を持つ、本体が渡すもの */
const PLACE = /^(mouse|keyPlace)$/;
export function suggestInside(kind: Kind, text: string, at: number, asked = false): Found | null {
  const now = before(text, at);
  if (!now) return null;
  const { word, from, tokens } = now, js = kind === "js", prev = tokens.at(-1), code = stripComments(text), head = stripComments(text.slice(0, from));
  const next = text.slice(at)[0] ?? "", box = boxOf({ kind, code: text }), indent = text.slice(text.lastIndexOf("\n", at - 1) + 1).match(/^[ \t]*/)![0];
  const give = (all: Suggestion[]) => found(text, word, from, all, true);

  if (prev?.text === ".") {
    const of = tokens.at(-2)?.text ?? "";
    if (js) return give(of === "ctx" ? ofWords(CTX, "own", next) : of === "Math" ? ofWords(MATH, "own", next) : PLACE.test(of) ? [["x", "横の場所"], ["y", "縦の場所"]].map(([label, tip]) => ({ label: label!, insert: label!, tip })) : /^[\w$]+$/.test(of) ? ofWords(LIST, "own", next) : []);
    const type = PLACE.test(of) ? "float2" : code.match(new RegExp(`\\b(float[234])\\s+${of.replace(/\W/g, "") || "-"}\\b`))?.[1];
    return give((SWIZZLE[type ?? ""] ?? []).map(([label, tip]) => ({ label, insert: label, tip })));
  }
  if (!word && !asked) return null;
  if (prev?.type === "word" && /^(float[234]?|int|bool|void|const|let|var|function|sampler2D)$/.test(prev.text)) return null; // 新しい名前を付けているところ

  const taken = new Set(code.match(/[A-Za-z_$][\w$]*/g)), fresh = (name: string) => { let s = name, k = 1; while (taken.has(s)) s = name + ++k; return s; };
  if ((js ? /\bfunction\s+draw\s*\([^)]*$/ : /(?:^|\n)[ \t]*(?:void|float4|float3|float)\s+\w+\s*\([^)]*$/).test(head)) {
    // 箱の口や、変えられる値を足すところ。説明の書き方ごと入れる（ADR 0010 判断3）
    const port = (label: string, name: string, note: string, type: string, tip: string, lead = ""): Suggestion => ({ label, insert: `${lead}${fresh(name)}  // ${note}`, type, tip: `${tip}。前の行の終わりに , が要る`, also: `${lead}${name}` });
    if (js) return give([
      ...[...GIVEN, PHOTO].filter((n) => !box.args.some((a) => a.name === n)).map((n) => ({ label: n, insert: n, type: "given", detail: "使えるようにする", tip: GIVEN_TIPS[n]! })),
      port("数を足す", "amount", "量 0..1 = 0.5：ここに説明", "number", "スライダーが1つ増える"), port("色を足す", "color", "色 = #14fac8：ここに説明", "color", "色の欄が1つ増える"), port("文字を足す", "text", '文字 = "やっほー"：ここに説明', "string", "文字の欄が1つ増える"),
    ]);
    return give([
      port("数を足す", "amount", "量 0..1 = 0.5：ここに説明", "number", "スライダーが1つ増える", "float "), port("色を足す", "tint", "色 = #14fac8：ここに説明", "color", "色の欄が1つ増える", "float3 "), port("絵を足す", "picture", "絵：ここに説明", "image", "絵をつなぐ口が1つ増える", "sampler2D "),
      ...(box.args.some((a) => a.name === PHOTO) ? [] : [port("自分の画像を足す", PHOTO, "画像：出したい画像", "image", "画像を選ぶ欄が1つ増える。上下のはしが ±1、左右のはしが ±myImageWide", "sampler2D ")]),
      port("出口を足す", "result", "答え：ここに説明", "number", "数の出口が1つ増える", "out float "), { label: "uv", insert: "float2 uv", type: "given", tip: "いま塗っている点の場所。真ん中が 0, 0、上下が -1〜1", also: "float2" },
    ]);
  }
  const args = box.args.map((a): Suggestion => ({ label: a.name, insert: a.name, type: a.role === "in" || a.role === "out" ? (a.type === "text" ? "string" : a.type) : "given", detail: a.label === a.name ? "" : a.label, tip: a.role === "uv" ? "いま塗っている点の場所。真ん中が 0, 0、上下が -1〜1" : ((a.role === "given" || (js && a.role === "photo")) && GIVEN_TIPS[a.name]) || a.tip }));
  const known = new Set(args.map((a) => a.label)), add = (names: Iterable<string | undefined>, detail: string, after = "") => [...names].flatMap((n) => {
    if (!n || n === word || known.has(n)) return [];
    known.add(n);
    return [{ label: n, insert: n + (next === "(" ? "" : after), back: after && next !== "(" ? 1 : 0, detail }];
  });
  const mine = [
    ...add([...head.matchAll(js ? /\b(?:const|let|var|of)\s+([\w$]+)|[,(]\s*([\w$]+)\s*(?=,|\)\s*(?:=>|\{))/g : /\b(?:float[234]?|int|bool)\s+(\w+)\s*(?=[=;,])/g)].map((m) => m[1] ?? m[2]).reverse(), "このコードの中の名前"),
    ...add([...code.matchAll(js ? /\bfunction\s+([\w$]+)/g : /(?:^|\n)[ \t]*(?:float[234]?|int|bool|void)\s+(\w+)\s*\(/g)].map((m) => m[1]).filter((n) => n !== box.fn), "このコードの中の関数", "()"),
  ];
  const ready = (js ? [] : HLSL_GIVEN).map((n): Suggestion => ({ label: n, insert: n, type: "given", tip: GIVEN_TIPS[n]! }));
  const blocks = (js ? JS_SNIPPETS : HLSL_SNIPPETS).map(({ label, code: c, tip }): Suggestion => {
    const all = c.replace(/\n/g, "\n" + indent), cut = all.indexOf("$");
    return { label, insert: all.replace("$", ""), back: all.length - cut - 1, type: "word", tip, again: c.endsWith(".$") };
  });
  return give([...args, ...mine, ...ready, ...(js ? [] : [...ofWords(HLSL_FUNCTIONS, "own", next), ...ofWords(HLSL_TYPES, "word", next)]), ...blocks]);
}
