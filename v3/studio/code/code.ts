// コードの見た目：箱のつなぎ方を、JavaScript の書き方（の一部）で読み書きする（ADR 0010 判断1・2）。
//   const 波紋 = 箱.波紋({ 色: 虹の色, 輪の数: 4 });
//   画面(波紋);
// 正（もと）のデータは、いつも箱とつながり。くり返しや計算は、箱の中のコードに書く。
import { boxOf, costOf, liveWires, MARK, MAX_COST, nodeOf, screenOf, toOf, TYPE_NAME, upstream, valueOf, type Arg, type Box, type Graph, type Kind, type Node, type Out, type PortType, type Value, type Wire } from "../../engine/graph";
import { PARTS, partOf } from "../../engine/parts";
import { SAMPLES, stuffOf } from "../../engine/samples";
import { reaches } from "../editor/edit";
import { freeSpot, NODE_W } from "../editor/layout";

export type Mistake = { line: number; text: string };
/** 名前から、箱の番号を引く表 */
export type Names = ReadonlyMap<string, number>;

const KEYWORDS = "return for if else while do break continue const let var function new true false null void in of typeof switch case default class extends super this import export try catch finally throw delete yield await enum with".split(" ");
/** 箱の名前に使えない言葉 */
export const RESERVED = new Set([...KEYWORDS, "箱", "画面", "lerp"]);
/** もとにした箱が分からない箱（前の版で作ったものなど）の種類 */
const OWN = "自作";
export const isWord = (s: string) => /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(s);
/** コードで書ける言葉にする（からの箱（HLSL） → からの箱_HLSL） */
export function toWord(s: string): string {
  const t = s.replace(/[^\p{ID_Continue}$]+/gu, "_").replace(/^_+|_+$/g, "") || "箱";
  return isWord(t) ? t : "_" + t;
}

/** AI とやりとりする書き方（draft.ts）の記号とまぎれる字だけを、箱の名前から除く */
export const plainName = (s: string) => s.replace(/[.．=＝「」`■●◆→⇒←>/\s]+/g, "_").replace(/^_+|_+$/g, "") || "箱";

type Origin = { base: string; name: string; kind: Kind; code: string };
/** 「箱.◯◯」の ◯◯ から、箱を引く。見本も、箱として使える */
export const KINDS = new Map<string, Origin>([...SAMPLES.map((s) => ({ ...stuffOf(s), base: s.id, name: s.name })), ...PARTS.map((p) => ({ ...p, base: p.id }))].map((o) => [toWord(o.name), o]));
export const kindOf = (n: Node) => toWord((partOf(n.base) ?? SAMPLES.find((s) => s.id === n.base))?.name ?? OWN);

type Named = { name: string; label: string };
/** コードに書く、口や値の名前。同じ名前が2つあるときは、箱のコードの中の名前を使う */
export const keyOf = (list: Named[], a: Named) => (list.some((x) => x !== a && x.label === a.label) ? a.name : a.label);
export const named = <T extends Named>(list: T[], key: string) => list.find((a) => keyOf(list, a) === key) ?? list.find((a) => a.label === key || a.name === key || toWord(a.label) === key);

// ───── データ → 文字 ─────
/** 口や値の名前の書き方。言葉として書けなければ、" " で囲む */
export const keyText = (list: Named[], a: Named) => { const key = keyOf(list, a); return isWord(key) ? key : JSON.stringify(key); };
/** 箱の出口の書き方。出口が1つなら、箱の名前だけ */
export function refText(name: string, outputs: Out[], o: Out): string {
  const key = keyOf(outputs, o);
  return name + (outputs.length < 2 ? "" : isWord(key) ? `.${key}` : `[${JSON.stringify(key)}]`);
}
/** つないでいない絵の入口 */
export const emptyImage = (key: string) => `// ${key}: ここに、絵を出す箱の名前`;
/** 「箱.波紋({ … });」の行。短ければ1行にする */
export function boxLines(kind: string, args: string[], note = ""): string[] {
  const head = `箱.${kind}(`;
  if (args.length < 3 && args.join().length < 30 && !args.some((a) => a.startsWith("//"))) return [`${head}${args.length ? `{ ${args.join(", ")} }` : ""});${note}`];
  return [`${head}{${note}`, ...args.map((a) => (a.startsWith("//") ? `  ${a}` : `  ${a},`)), "});"];
}
/** 変えられる値は、初めの値のままでも全部書く。何を変えられるかが、見て分かるように */
export function toCode(g: Graph): { text: string; names: Names } {
  const wires = liveWires(g), screen = screenOf(g), into = (id: number, slot: string) => wires.find((w) => w.to === id && w.slot === slot);
  const place = (w: Wire) => boxOf(nodeOf(g, w.to)!).inputs.findIndex((a) => a.name === w.slot);
  // 箱の並び順を守りながら、使われる箱を、使う箱より先に書く
  const ids = upstream(g.nodes.filter((n) => n !== screen).map((n) => n.id), [...wires].sort((a, b) => place(a) - place(b)));
  const words = new Map<number, string>(), used = new Set(RESERVED), out: string[] = [];
  for (const id of ids) {
    const word = toWord(nodeOf(g, id)!.name);
    let name = word, k = 1;
    while (used.has(name)) name = word + ++k;
    used.add(name);
    words.set(id, name);
  }
  const ref = (w: Wire) => {
    const { outputs } = boxOf(nodeOf(g, w.from)!);
    return refText(words.get(w.from)!, outputs, outputs.find((o) => o.name === w.out)!);
  };
  const memo = (n: Node | undefined) => void (n?.memo && out.push(...n.memo.split("\n").map((l) => `// ${l}`.trimEnd())));
  for (const id of ids) {
    const n = nodeOf(g, id)!, { inputs } = boxOf(n), args = inputs.flatMap((a) => {
      const w = into(id, a.name), key = keyText(inputs, a), v = valueOf(n, a);
      if (!w) return a.type === "image" ? [emptyImage(key)] : [`${key}: ${JSON.stringify(v)}`];
      return [`${key}: ${a.type !== "number" || (v === 0 && toOf(n, a) === 1) ? ref(w) : `lerp(${v}, ${toOf(n, a)}, ${ref(w)})`}`];
    });
    memo(n);
    const [first, ...rest] = boxLines(kindOf(n), args, KINDS.has(kindOf(n)) && KINDS.get(kindOf(n))!.code !== n.code ? "  // 中身を改造した箱" : "");
    out.push(`const ${words.get(id)} = ${first}`, ...rest, "");
  }
  const last = screen && into(screen.id, "picture");
  memo(screen);
  out.push(`画面(${last ? ref(last) : ""});`, "");
  return { text: out.join("\n"), names: new Map([...words].map(([id, name]) => [name, id])) };
}

// ───── 文字 → 文 ─────
const TOKEN = /(\/\/.*)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([\p{ID_Start}_$][\p{ID_Continue}$]*)|(\s+)|([\s\S])/gu;
type Type = "comment" | "string" | "number" | "word" | "space" | "mark";
export type Token = { text: string; type: Type; line: number };
const TYPES: Type[] = ["comment", "string", "number", "word", "space", "mark"];
export const tokensOf = (line: string, at = 1): Token[] => [...line.matchAll(TOKEN)].map((m) => ({ text: m[0], type: TYPES[m.slice(1).findIndex((x) => x !== undefined)]!, line: at }));

/** 全角で打ってしまった記号の、半角 */
export const HALF: Record<string, string> = { "（": "(", "）": ")", "｛": "{", "｝": "}", "，": ",", "、": ",", "：": ":", "；": ";", "＝": "=", "．": ".", "。": ".", "“": '"', "”": '"', "＂": '"', "［": "[", "］": "]", "－": "-" };
type Ref = { ref: string; out: string; from?: number; to?: number };
type Written = Ref | { value: Value };
type Item = { name: string; kind: string; line: number; last: number; memo: string; args: { key: string; line: number; value: Written }[] };
/** broken：途中で読めなくなった箱の名前 */
type Read = { items: Item[]; screen: { line: number; memo: string; ref: Ref | null } | null; mistakes: Mistake[]; broken: Set<string> };
class Stop extends Error { constructor(readonly line: number, text: string) { super(text); } }

export function readText(text: string): Read {
  const tokens = text.split("\n").flatMap((line, i) => tokensOf(line, i + 1).filter((t) => t.type !== "space").filter((t, k) => t.type !== "comment" || k === 0)); // 行の終わりのコメントは、読まない
  const read: Read = { items: [], screen: null, mistakes: [], broken: new Set() };
  let p = 0, memo: string[] = [];
  const peek = (): Token | undefined => {
    while (tokens[p]?.type === "comment") memo.push(tokens[p++]!.text.replace(/^\/\/\s?/, ""));
    return tokens[p];
  };
  const fail = (why: string, t: Token | undefined = tokens[p] ?? tokens.at(-1)): never => { throw new Stop(t?.line ?? 1, t && HALF[t.text] ? `「${t.text}」が全角です。半角の ${HALF[t.text]} にしてください` : why); };
  const take = (mark: string, why?: string): Token => {
    const t = peek(), before = tokens[p - 1];
    if (t?.text === mark) return tokens[p++]!;
    return t && HALF[t.text] ? fail("", t) : fail(why ?? `「${before?.text}」の後ろに ${mark} が抜けています`, before);
  };
  const word = (what: string): string => {
    const t = peek();
    if (t?.type !== "word") return fail(`ここには${what}が要ります`, t ?? tokens[p - 1]);
    p++;
    return t.text;
  };
  const number = (): number => {
    const minus = peek()?.text === "-";
    if (minus) p++;
    const t = peek();
    if (t?.type !== "number") return fail(/^[０-９]/.test(t?.text ?? "") ? "数字が全角です。半角にしてください" : "ここには数字が要ります", t ?? tokens[p - 1]);
    p++;
    return Number(t.text) * (minus ? -1 : 1);
  };
  const string = (): string => {
    const t = peek()!, q = t.text[0]!;
    if (t.text.length < 2 || !t.text.endsWith(q)) fail(`文字を閉じる ${q} が抜けています`, t);
    p++;
    try { return String(JSON.parse(q === '"' ? t.text : `"${t.text.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`)); } catch { return fail("この文字は読めません。\\ を使うときは \\\\ と書いてください", t); }
  };
  const ref = (): Ref => {
    const r: Ref = { ref: word("箱の名前"), out: "" }, next = peek()?.text;
    if (next === "[") {
      p++;
      if (peek()?.type !== "string") fail('[ ] の中には、"出口の名前" が要ります');
      r.out = string();
      take("]");
    } else if (next === "." || next === "．" || next === "。") {
      take(".");
      r.out = word("出口の名前");
    }
    return r;
  };
  const value = (): Written => {
    const t = peek();
    if (!t) return fail("値が抜けています", tokens[p - 1]);
    if (t.type === "string") return { value: string() };
    if (t.type === "number" || t.text === "-" || /^[０-９]/.test(t.text)) return { value: number() };
    if (t.text === "箱") fail("箱は、先に const で名前を付けてから使ってください", t);
    if (t.type !== "word") fail("ここには、値か、箱の名前が要ります", t);
    if (t.text !== "lerp") return ref();
    p++;
    take("(");
    const from = number();
    take(",");
    const to = number();
    take(",");
    const r = ref();
    take(")");
    return { ...r, from, to };
  };
  const box = (line: number, notes: string[]) => {
    const item: Item = { name: word("箱に付ける名前"), kind: "", line, last: line, memo: notes.join("\n"), args: [] };
    take("=");
    if (peek()?.text !== "箱") fail("= の後ろは「箱.◯◯({ … })」の形にしてください");
    p++;
    take(".");
    item.kind = word("箱の種類");
    take("(");
    if (peek()?.text !== ")") {
      take("{", "( の後ろに { が抜けています");
      while (peek() && peek()!.text !== "}") {
        const k = peek()!, key = k.type === "string" ? string() : word("値の名前");
        take(":");
        item.args.push({ key, line: k.line, value: value() });
        if (peek()?.text !== "}") take(",");
      }
      take("}");
    }
    item.last = take(")").line;
    read.items.push(item);
  };
  while (peek()) {
    const at = p, t = tokens[p++]!, notes = memo;
    memo = [];
    try {
      if (t.text === "const" || t.text === "let") box(t.line, notes);
      else if (t.text === "画面") {
        if (read.screen) fail("「画面( … )」は、1つだけにしてください", t);
        take("(");
        read.screen = { line: t.line, memo: notes.join("\n"), ref: peek()?.text === ")" ? null : ref() };
        take(")");
      } else fail(`「${t.text}」から始まる行は読めません。「const 名前 = 箱.◯◯({ … });」か「画面(名前);」の形にしてください`, t);
      memo = []; // ( ) の中のコメントは、箱の上のコメントではない
      if (peek()?.text === ";") p++;
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      read.mistakes.push({ line: e.line, text: e.message });
      if (t.text !== "画面" && tokens[at + 1]) read.broken.add(tokens[at + 1]!.text);
      p = Math.max(p, at + 1);
      while (tokens[p] && !["const", "let", "画面"].includes(tokens[p]!.text)) p++; // 次の文まで飛ばして、続きを読む
      memo = [];
    }
  }
  return read;
}

/** 打ち間違いのとき、いちばん近い名前を勧める */
function near(word: string, list: Iterable<string>): string {
  const far = (a: string, b: string) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length]!;
  };
  const all = [...new Set(list)], best = all.map((x) => ({ x, d: far(word, x) - (x.slice(0, 2) === word.slice(0, 2) ? 2 : 0) })).sort((a, b) => a.d - b.d)[0];
  if (best && best.d <= Math.floor(Math.max(word.length, best.x.length) / 2)) return `。もしかして「${best.x}」？`;
  return all.length && all.length < 9 ? `。使えるのは：${all.join("・")}` : "";
}

// ───── 文 → データ ─────
/** 1つの箱を、どう作るか。old：いまある箱を使う / fresh：新しく作る */
type Plan = { item: Item; old: Node | null; fresh: Origin | null; spot: { x: number; y: number } | null; box: Box; values: Record<string, Value>; to: Record<string, number>; wires: { from: string; out: string; slot: string }[] };

/**
 * 文字を読んで、箱とつながりにする。names は、前に読めたときの「名前 → 箱の番号」。同じ名前の箱は、同じ箱のまま（中身の改造や、置き場所が残る）。
 * まちがいが1つでもあれば、まちがいだけを返す
 */
export function readCode<G extends Graph>(text: string, g: G, names: Names): { next: G; names: Names } | { mistakes: Mistake[] } {
  const { items, screen, mistakes, broken } = readText(text), plans = new Map<string, Plan>();
  const wrong = (line: number, why: string) => void mistakes.push({ line, text: why });
  /** 文字から消えた箱。名前だけを変えたときは、ここから見つける */
  const gone = [...names].flatMap(([name, id]) => (items.some((x) => x.name === name) || broken.has(name) ? [] : nodeOf(g, id) ?? []));

  /** 入口 a に書かれたもの w を確かめて、plan に入れる。まちがいがあれば、その説明を返す */
  const put = (plan: Plan, a: Arg, w: Written): string => {
    const inside = (v: number) => v >= a.min && v <= a.max, range = `「${a.label}」は ${a.min}〜${a.max} の間にしてください`;
    if ("value" in w) {
      const v = w.value;
      if (a.type === "image") return `「${a.label}」には、絵を出す箱の名前を書いてください`;
      if (a.type === "number" && typeof v !== "number") return `「${a.label}」には、数字を書いてください`;
      if (a.type === "number" && !inside(v as number)) return range;
      if (a.type === "color" && !/^#[0-9a-f]{6}$/i.test(String(v))) return `「${a.label}」には、"#ff00ff" のような色を書いてください`;
      if (a.type === "text" && typeof v !== "string") return `「${a.label}」は、" " で囲んだ文字にしてください`;
      const now = a.type === "color" ? String(v).toLowerCase() : v;
      if (now !== a.def) plan.values[a.name] = now;
      return "";
    }
    if (broken.has(w.ref)) return ""; // 相手の箱のまちがいは、相手の行で知らせている
    const from = plans.get(w.ref);
    if (!from) return items.some((x) => x.name === w.ref) ? `「${w.ref}」は、まだ作られていません。この箱より上に移してください` : `「${w.ref}」という名前の箱がありません${near(w.ref, plans.keys())}`;
    const outs = from.box.outputs, out = w.out ? named(outs, w.out) : outs.find((o) => o.type === a.type) ?? outs[0];
    if (!out) return `「${w.ref}」に「${w.out}」という出口はありません${near(w.out, outs.map((o) => keyOf(outs, o)))}`;
    if (!a.port) return `「${a.label}」には、ほかの箱をつなげません。${a.type === "text" ? '"文字"' : "数字"}を書いてください`;
    if (out.type !== a.type) return `形が違います。「${a.label}」は ${MARK[a.type as PortType]} ${TYPE_NAME[a.type as PortType]}、「${w.ref}${w.out && "." + w.out}」は ${MARK[out.type]} ${TYPE_NAME[out.type]} です`;
    if (w.from !== undefined && a.type !== "number") return `lerp が使えるのは、${MARK.number} 数 だけです`;
    if (w.from !== undefined && !(inside(w.from) && inside(w.to!))) return range;
    if (a.type === "number") {
      // lerp が無いとき、0〜1 の値にはそのまま入れる。ほかは、いまの動く幅のまま
      const plain = a.min === 0 && a.max === 1, like: Node = plan.old ?? { id: 0, name: "", base: "", kind: "hlsl", code: "", values: {}, to: {}, x: 0, y: 0 };
      const v = w.from ?? (plain ? 0 : Number(valueOf(like, a))), to = w.to ?? (plain ? 1 : toOf(like, a));
      if (v !== a.def) plan.values[a.name] = v;
      // 書かなくても同じになる値は、しまわない
      if (plan.old?.to[a.name] !== undefined || to !== toOf({ ...like, values: plan.values, to: {} }, a)) plan.to[a.name] = to;
    } else if (plan.old?.values[a.name] !== undefined) plan.values[a.name] = plan.old.values[a.name]!; // 線を外したときに戻る値
    plan.wires.push({ from: w.ref, out: out.name, slot: a.name });
    return "";
  };

  for (const item of items) {
    if (RESERVED.has(item.name)) { wrong(item.line, `「${item.name}」は、名前に使えません`); continue; }
    if (plans.has(item.name)) { wrong(item.line, `「${item.name}」という名前が2つあります。片方を変えてください`); continue; }
    const same = nodeOf(g, names.get(item.name) ?? -1) ?? null;
    let old = same && kindOf(same) === item.kind ? same : null;
    if (!old) {
      const i = same ? -1 : gone.findIndex((n) => kindOf(n) === item.kind);
      if (i >= 0) old = gone.splice(i, 1)[0]!;
    }
    const fresh = old ? null : KINDS.get(item.kind) ?? null, from = old ?? fresh;
    if (!from) {
      wrong(item.line, `「${item.kind}」という箱はありません${near(item.kind, KINDS.keys()) || "。左の道具箱にある名前が使えます"}`);
      broken.add(item.name);
      continue;
    }
    const box = boxOf(from), known = (key: string) => box.inputs.some((a) => a.name === key);
    const rest = <T,>(all: Record<string, T> = {}) => Object.fromEntries(Object.entries(all).filter(([key]) => !known(key))); // 書きかけの箱のコードから消えている値は、残しておく
    const plan: Plan = { item, old, fresh, spot: same, box, values: rest(old?.values), to: rest(old?.to), wires: [] };
    const seen = new Set<string>();
    for (const { key, line, value } of item.args) {
      const a = named(box.inputs, key);
      const why = !a ? `「${item.kind}」に「${key}」という値はありません${near(key, box.inputs.map((x) => keyOf(box.inputs, x)))}` : seen.has(a.name) ? `「${key}」が2回書いてあります。片方を消してください` : put(plan, a, value);
      if (a) seen.add(a.name);
      if (why) wrong(line, why);
    }
    plans.set(item.name, plan);
  }
  const end: Node = screenOf(g) ?? { id: 0, name: "画面", base: "", kind: "screen", code: "", values: {}, to: {}, x: 0, y: 0 };
  const last: Plan = { item: { name: "", kind: "", line: 0, last: 0, memo: "", args: [] }, old: end, fresh: null, spot: null, box: boxOf(end), values: {}, to: {}, wires: [] };
  if (screen?.ref) {
    const why = put(last, last.box.inputs[0]!, screen.ref);
    if (why) wrong(screen.line, why.startsWith("形が違います") ? `画面に出せるのは、${MARK.image} 絵 だけです` : why);
  } else if (!screen && !mistakes.length) wrong(Math.max(text.trimEnd().split("\n").length, 1), "最後に「画面(箱の名前);」を書いてください");
  if (mistakes.length) return { mistakes: mistakes.sort((a, b) => a.line - b.line) };

  let free = Math.max(0, ...g.nodes.map((n) => n.id));
  const ids = new Map<string, number>(), added = new Set<number>();
  const nodes = [...plans].map(([name, { item, old, fresh, spot, values, to }]): Node => {
    const id = old?.id ?? ++free;
    ids.set(name, id);
    if (!old && !spot) added.add(id);
    const { memo: _, ...n }: Node = old ?? { id, name, base: fresh!.base, kind: fresh!.kind, code: fresh!.code, values, to, x: spot?.x ?? 0, y: spot?.y ?? 0 };
    return { ...n, name: names.get(name) === id ? n.name : name, values, to, ...(item.memo && { memo: item.memo }) };
  });
  const wires = [...[...plans].map(([name, p]) => [ids.get(name)!, p] as const), [end.id, last] as const].flatMap(([to, p]) => p.wires.map((w): Wire => ({ from: ids.get(w.from)!, out: w.out, to, slot: w.slot })));
  const { memo: _, ...bare } = end;
  let next: G = { ...g, nodes: [...nodes, { ...bare, ...(screen!.memo && { memo: screen!.memo }) }], wires };
  if (costOf(next) > MAX_COST) return { mistakes: [{ line: screen!.line, text: "「光らせる」のような重い箱が重なりすぎています。1つ減らしてください" }] };
  // 箱のコードが書きかけで、口が無くなっている線は、残しておく（書き直せば戻る）
  const live = liveWires(g);
  for (const w of g.wires) {
    if (!live.includes(w) && nodeOf(next, w.from) && nodeOf(next, w.to) && !next.wires.some((x) => x.to === w.to && x.slot === w.slot) && !reaches(next, w.to, w.from)) next = { ...next, wires: [...next.wires, w] };
  }
  // 増えた箱は、つなぐ先の左に置く。先のほうから順に決める
  for (const { id } of [...nodes].reverse()) {
    if (!added.has(id)) continue;
    const to = nodeOf(next, next.wires.find((w) => w.from === id)?.to ?? -1), others = next.nodes.filter((n) => !added.has(n.id));
    const spot = to ? { x: to.x - NODE_W - 44, y: to.y } : { x: Math.min(...others.map((n) => n.x)), y: Math.min(...others.map((n) => n.y)) };
    added.delete(id);
    const put = { ...nodeOf(next, id)!, ...spot }, around = { ...next, nodes: next.nodes.filter((n) => !added.has(n.id)) };
    next = { ...next, nodes: next.nodes.map((n) => (n.id === id ? freeSpot(around, put) : n)) };
  }
  return { next, names: ids };
}
