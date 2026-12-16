// エフェクト1つの形と、draw の引数の読み取り（ADR 0011 判断1・ADR 0012 判断1）。

/** 出し方。once：数秒で消える / hold：押している間 / toggle：もう一度叩くまで / self：コードが close() で自分で終わる */
export type Mode = "once" | "hold" | "toggle" | "self";
/** 使う人が選んだ出し方。書いていないものは、コードを見て決める */
export type Show = { mode?: Mode | null; seconds?: number | null; out?: number | null };
export type Value = number | string;
export type Effect = { id: string; name: string; code: string; show?: Show; values?: Record<string, Value>; /** 一覧の絵にする時刻（秒） */ shot?: number };

/** 本体が渡すもの。これ以外の引数は、変えられる値になる */
export const GIVEN = ["ctx", "w", "h", "time", "dt", "keyTime", "keyCount", "keyHeld", "mouse", "endTime", "close"] as const;
export type Given = (typeof GIVEN)[number];
export type Arg = { name: string; given: boolean; label: string; tip: string; type: "number" | "color" | "text"; min: number; max: number; def: Value };

const stripComments = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** `color,  // 色 = #ff9d3c：花の外がわの色` や `many, // 光の数 40..400 = 200` を読む */
function readArg(name: string, note: string): Arg {
  const arg: Arg = { name, given: (GIVEN as readonly string[]).includes(name), label: name, tip: "", type: "number", min: 0, max: 1, def: 0.5 };
  if (arg.given) return arg;
  // 文字の初めの値（"…"）の中の ： は、説明の始まりと見ない
  const tip = note.match(/^((?:"[^"]*"|「[^」]*」|[^"「：:])*)[：:]\s*(.+)$/);
  if (tip) [note, arg.tip] = [tip[1]!.trim(), tip[2]!.trim()];
  const m = note.match(/^(.+?)\s+(?:(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)\s*)?=\s*(.+?)\s*$/);
  arg.label = (m ? m[1]! : note) || name;
  if (!m) return arg;
  if (m[2] !== undefined) [arg.min, arg.max] = [Number(m[2]), Number(m[3])];
  const def = m[4]!;
  if (/^#[0-9a-f]{6}$/i.test(def)) return { ...arg, type: "color", def: def.toLowerCase() };
  if (/^["'「]/.test(def)) return { ...arg, type: "text", def: def.slice(1, -1) };
  return { ...arg, def: Number.isFinite(parseFloat(def)) ? parseFloat(def) : 0 };
}

/** draw の引数を、書いてある順に返す。draw が無ければ null */
export function readArgs(code: string): Arg[] | null {
  const m = [...code.matchAll(/\bfunction\s+draw\s*\(([\s\S]*?)\)\s*\{/g)].at(-1);
  if (!m) return null;
  return m[1]!.split("\n").flatMap((line) => {
    const cut = line.indexOf("//");
    const names = stripComments(cut < 0 ? line : line.slice(0, cut)).split(",").map((s) => s.trim()).filter(Boolean);
    const note = cut < 0 ? "" : line.slice(cut + 2).trim();
    return names.map((name, i) => readArg(name, i === names.length - 1 ? note : ""));
  });
}

export type How = { mode: Mode; seconds: number; outSeconds: number; usesEnd: boolean; usesClose: boolean };
/** 違いは、変えられる値だけか。そうなら、動かしたまま変えられる */
export const onlyValuesDiffer = (a: Effect, b: Effect) =>
  a.code === b.code && (["mode", "seconds", "out"] as const).every((k) => (a.show?.[k] ?? null) === (b.show?.[k] ?? null));

/** 出し方を決める。選んでいなければ、close を使うなら self、使わないなら once */
export function howOf(args: Arg[], show: Show = {}): How {
  const uses = (name: Given) => args.some((a) => a.given && a.name === name);
  const usesClose = uses("close");
  return { mode: show.mode ?? (usesClose ? "self" : "once"), seconds: show.seconds ?? 3, outSeconds: show.out ?? 1, usesEnd: uses("endTime"), usesClose };
}

/** 真ん中の 1280×720 が、どの画面でも必ず入る大きさ（ADR 0011 判断2） */
export function logicalSize(width: number, height: number) {
  const scale = Math.min(width / 1280, height / 720);
  return { scale, w: width / scale, h: height / scale };
}
