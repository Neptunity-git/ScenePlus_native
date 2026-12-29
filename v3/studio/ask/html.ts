// HTML をまるごとエフェクトにする（ADR 0012 判断3・0036）：貼られた文字から HTML を取り出す・生成AI に頼む文を作る。
import { howOf, type Effect } from "../../engine/effect";
import { asCode, fences } from "./answer";
import { oneLine } from "../../engine/page";
import askText from "./html/ask.md?raw";

const lf = (s: string) => s.replace(/\r\n?/g, "\n");
/** HTML らしいか。ふつうの文章や、箱のコードは除く */
export const looksHtml = (s: string) => /<(?:!doctype\s+html|html|head|body|script|style|canvas|svg|div|main|section|h1|p)\b[^>]*>/i.test(s) && !/^\s*(?:\/\/\s*)?箱\s*[:：]/m.test(s);

const inText = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** ページの名前。無ければ "" */
export const titleOf = (html: string) => { const t = oneLine(inText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")); return t.length <= 40 ? t : `${t.slice(0, 40)}…`; };

/** 貼られたもの（AI の答えまるごとか、HTML そのもの）から、HTML を取り出す。無ければ null */
export function readHtml(text: string): { name: string; text: string } | null {
  const whole = lf(text).replace(/^\uFEFF/, "");
  // そのままの HTML の中にも ``` が出てくることがあるので、HTML から始まるものは、囲みを探さない
  if (/^\s*</.test(whole)) return looksHtml(whole) ? { name: titleOf(whole), text: whole.trim() + "\n" } : null;
  const [longest] = fences(whole).filter(looksHtml).sort((a, b) => b.length - a.length);
  // 囲みが閉じていない（途中で切れた）ものや、囲みの無いもの
  const loose = longest ?? /<!doctype[\s\S]*<\/html>/i.exec(whole)?.[0];
  return loose ? { name: titleOf(loose), text: loose.trim() + "\n" } : null;
}
/** 途中で切れているか。AI の答えが長いと、よく起きる */
export const isCut = (html: string) => (/<html\b/i.test(html) && !/<\/html>/i.test(html)) || (html.match(/<script\b/gi)?.length ?? 0) > (html.match(/<\/script>/gi)?.length ?? 0);

const END_ONCE = (sec: number) => `最後に叩いてから ${sec}秒たつと、アプリが薄くして消す。それまでに、だいたい終わる演出にする。もっと長く見せたいときや、終わりを自分で決めたいときは、終わったところで \`close()\` を呼ぶ（呼ぶとすぐ消える）`;
function endText(e?: Effect): string {
  if (!e) return END_ONCE(3);
  const how = howOf(e, e.show);
  if (how.mode === "hold") return "押している間だけ出て、離すと、アプリが0.4秒かけて薄くして消す。押している間は、ずっと動き続けるようにする";
  if (how.mode === "toggle") return "もう一度叩くまで出続け、叩くと、アプリが0.4秒かけて薄くして消す。出ている間は、ずっと動き続けるようにする";
  return how.mode === "self" ? "終わったところで `close()` を呼ぶ。呼ぶまで出続けるので、必ず呼ぶ" : END_ONCE(how.seconds);
}
const BASE = (e?: Effect) => lf(askText).replace("{{END}}", () => endText(e));
export const askNewHtml = (want: string) => asCode(`${BASE()}\n## お願い\n${want.trim() ? `次のものの、HTML のコードを書いてください：${want.trim()}` : "作りたいものは、次に伝えます。"}\n`);
/** wrong：ページで起きたまちがい */
export function askChangeHtml(want: string, now: Effect, wrong: string[] = []): string {
  const wish = want.trim() || (wrong.length ? "うまく動かないところを直してください。見た目は、なるべく変えないでください。" : "変えたいところは、次に伝えます。");
  return asCode(`${BASE(now)}\n## いまの HTML\n\`\`\`html\n${now.html!.text.trim()}\n\`\`\`\n${wrong.length ? `\nうまく動かないところ：\n${wrong.map((w) => `- ${w}`).join("\n")}\n` : ""}\n## お願い\nいまの HTML を、次のように変えてください。変えないところも省略せず、全部を書いてください：${wish}\n`);
}

/** 使っている道具の住所。ここが変わったら、取り込み直す（取り込むのは app/src/tools.rs）。/ で終わるものは、置き場所の始まりだけを書いたもの */
export const toolsIn = (html: string) => [...new Set((html.match(/https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|esm\.sh|fonts\.googleapis\.com|fonts\.gstatic\.com)\/[^\s"'`<>()\\]+/g) ?? []).filter((u) => !u.endsWith("/")))];
/** 画面に出す、道具の短い名前（three.module.js など） */
export const shortUrl = (url: string) => { try { const u = new URL(url), name = u.searchParams.get("family")?.split(":")[0] ?? u.pathname.split("/").filter(Boolean).at(-1); return name ? `${name}（${u.hostname}）` : u.hostname; } catch { return url.slice(0, 60); } };
