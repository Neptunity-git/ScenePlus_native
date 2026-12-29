// 鍵（API キー）らしい文字を見つけて、抜く（ADR 0014 判断4）。見分けは完全ではない：有名なサービスの鍵の形と、名前で探す。

import { isPhoto } from "./graph";

/** 抜いたあとに置く目印。後ろに、鍵の名前が付く */
export const KEY_MARK = "ここに自分の鍵を入れる:";
/** text：鍵 / name：鍵の名前 / service：どのサービスのものか。分からなければ "" */
export type Secret = { text: string; name: string; service: string };

const SHAPES: [service: string, RegExp][] = [
  ["Anthropic", /sk-ant-[\w-]{16,}/g], ["OpenRouter", /sk-or-[\w-]{16,}/g], ["OpenAI", /sk-(?!ant-|or-)[\w-]{16,}/g], ["Google", /AIza[\w-]{30,}/g], ["GitHub", /(?:gh[pousr]_|github_pat_)\w{20,}/g],
  ["Hugging Face", /hf_\w{20,}/g], ["Groq", /gsk_\w{20,}/g], ["Replicate", /r8_\w{20,}/g], ["", /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g],
];
const NAME = /(?:api|app|access|secret|auth|client|private)[_-]?(?:key|id|token|secret)|token|secret|passw|鍵|キー|パスワード/i;
const isName = (s: string) => NAME.test(s) || /(?:[_-]key|[a-z]Key|_KEY)$/.test(s) || /^(?:key|bearer)$/i.test(s);
/** 名前の後ろに書かれた文字（const API_KEY = "…"、"x-api-key": "…"）と、住所や Bearer の後ろに書かれた文字 */
const PLACES = [/([\p{ID_Start}_$][\p{ID_Continue}$-]*)["'`]?\s*[:=]\s*["'`]([^"'`\s]{12,})["'`]/gu, /[?&]([\w-]+)=([\w.-]{12,})/g, /(Bearer)\s+([\w.-]{16,})/g];
/** でたらめな文字の並びに見えるか（英字と数字が混ざっている）。住所や、抜いたあとの目印は除く */
const looksRandom = (s: string) => /\d/.test(s) && /[a-z]/i.test(s) && !/:\/\/|\$\{|^ここに|your|x{4}/i.test(s);

export function findSecrets(text: string): Secret[] {
  const found = new Map<string, Secret>();
  const note = (key: string, name: string, service: string) => {
    const k = found.get(key) ?? { text: key, name: "", service: "" };
    found.set(key, { ...k, name: k.name || name, service: k.service || service });
  };
  for (const re of PLACES) for (const [, name, key] of text.matchAll(re)) if (isName(name!) && looksRandom(key!)) note(key!, /^bearer$/i.test(name!) ? "" : name!, "");
  for (const [service, re] of SHAPES) for (const [key] of text.matchAll(re)) note([...found.keys()].find((k) => k.includes(key)) ?? key, "", service);
  const names = new Set<string>();
  return [...found.values()].map((k) => {
    const base = k.name || (k.service ? `${k.service}の鍵` : "鍵");
    let name = base, i = 1;
    while (names.has(name)) name = `${base}${++i}`;
    names.add(name);
    return { ...k, name };
  });
}

/** データの中の文字を、どこにあっても同じように変える */
const eachText = <T>(v: T, f: (s: string) => string): T => JSON.parse(JSON.stringify(v), (_, x: unknown) => (typeof x === "string" && !isPhoto(x) ? f(x) : x)) as T; // 画像の長い文字の中に、たまたま鍵の形があっても、壊さない
export function allText(v: unknown): string {
  const list: string[] = [];
  eachText(v, (s) => { list.push(s); return s; });
  return list.join("\n");
}
export function removeSecrets<T>(v: T, secrets: Secret[]): T {
  const long = [...secrets].sort((a, b) => b.text.length - a.text.length); // 長いものから。短い鍵が、長い鍵の一部のことがある
  return eachText(v, (s) => long.reduce((t, k) => t.replaceAll(k.text, () => KEY_MARK + k.name), s));
}
/** まだ入っていない鍵の名前 */
export const missingKeys = (text: string) => [...new Set([...text.matchAll(new RegExp(`${KEY_MARK}([\\p{ID_Continue}$ -]+)`, "gu"))].map((m) => m[1]!.trim()))];
