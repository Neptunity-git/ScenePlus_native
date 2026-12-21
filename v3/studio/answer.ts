// 生成AI とのやりとりの、文字の扱い（draft.ts と material.ts の両方で使う）
export const fence = (s: string) => "```\n" + s.trimEnd() + "\n```";
/** 答えの中の、囲まれたコード。閉じていなくても読む */
export const fences = (text: string) => [...text.replace(/\r/g, "").matchAll(/```[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => m[1]!);
/** うまく動かないところ1つ */
export type Wrong = { line: number; text: string; raw: string };
