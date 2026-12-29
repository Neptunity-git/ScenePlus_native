// コードを打つのを助ける：カッコを組で入れる・改行したら字下げをそろえる。文字を見て決めるだけで、画面には触らない。

/** del：カーソルの前後を何文字ずつ消すか / insert：入れる文字 / move：入れたあと、カーソルを何文字動かすか */
export type Stroke = { del: [number, number]; insert: string; move: number };

const PAIR: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"' };
const count = (s: string, c: string) => s.split(c).length - 1;
/** 打ったキーを、ふつうと違う入れ方にするなら、その入れ方を返す。選んだ文字があるときは、ふつうのまま */
export function stroke(key: string, text: string, at: number): Stroke | null {
  const prev = text[at - 1] ?? "", next = text[at] ?? "", line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at), inComment = line.includes("//");
  if (key === "Tab") return { del: [0, 0], insert: "  ", move: 0 };
  if (key === "Enter") {
    const indent = line.match(/^[ \t]*/)![0], opened = !inComment && /[([{]\s*$/.test(line), closing = opened && /[)\]}]/.test(next);
    if (!indent && !opened) return null;
    return { del: [0, 0], insert: "\n" + indent + (opened ? "  " : "") + (closing ? "\n" + indent : ""), move: closing ? -indent.length - 1 : 0 };
  }
  if (inComment) return null;
  if (key === "Backspace") return prev && PAIR[prev] === next ? { del: [1, 1], insert: "", move: 0 } : null;
  // もう閉じてあるカッコの上で同じものを打ったら、通り過ぎるだけ
  if (next === key && (key === '"' || Object.values(PAIR).includes(key))) {
    const open = Object.keys(PAIR).find((k) => PAIR[k] === key)!;
    if (key === '"' ? count(line, '"') % 2 === 1 : count(text, open) <= count(text, key)) return { del: [0, 0], insert: "", move: 1 };
  }
  if (!PAIR[key] || !/^[\s)\]},;]?$/.test(next)) return null;
  if (key === '"' && (/[\w"]/.test(prev) || count(line, '"') % 2 === 1)) return null;
  return { del: [0, 0], insert: key + PAIR[key], move: -1 };
}
