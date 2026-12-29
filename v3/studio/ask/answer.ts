// 生成AI とのやりとりの、文字の扱い（draft.ts と material.ts の両方で使う）
/** 頼む文の初めと終わりに、コードの注文だと書く。「夜の街」のような絵の言葉で終わる文は、絵の注文だと受け取られ、コードの代わりに画像が返ってくることがある（ADR 0046）。生成AI に渡す文は、必ずこれを通す */
export const asCode = (body: string) => `${CODE_FIRST}\n\n${body.trimEnd()}\n\n${CODE_LAST}\n`;
export const CODE_FIRST = "プログラムを書くお願いです。画像は作らず、コードを文字で答えてください。";
export const CODE_LAST = "## 答えの形\n画像では、アプリに貼れません。このあと「夜の街」のような短い言葉だけを送ったときも、画像は作らず、コードで答えてください。";
export const fence = (s: string) => "```\n" + s.trimEnd() + "\n```";
/** 答えの中の、囲まれたコード。閉じていなくても読む */
export const fences = (text: string) => [...text.replace(/\r/g, "").matchAll(/```[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => m[1]!);
/** うまく動かないところ1つ */
export type Wrong = { line: number; text: string; raw: string };
