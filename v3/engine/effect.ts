// エフェクト1つの形と、出し方（ADR 0012 判断1）。
import { readsCamera } from "./camera";
import { boxOf, keeps, onScreen, shapeOf, stripComments, valueOf, type Graph } from "./graph";
import type { Sky } from "./sky";

/** 出し方。once：数秒で消える / hold：押している間 / toggle：もう一度叩くまで / self：コードが close() で自分で終わる */
export type Mode = "once" | "hold" | "toggle" | "self";
export const MODES: Record<Mode, string> = { once: "叩くと出て、数秒で消える", hold: "押している間だけ出る", toggle: "もう一度叩くまで出る", self: "エフェクトが自分で終わる" };
/** 使う人が選んだ出し方。書いていないものは、コードを見て決める */
export type Show = { mode?: Mode | null; seconds?: number | null; out?: number | null };
/** HTML をまるごとエフェクトにしたとき（ADR 0012 判断3）。clear：ページの背景を透明にする */
export type Html = { text: string; clear: boolean };
export type Effect = Graph & { /** あれば、箱は無く、この HTML がそのまま動く */ html?: Html | null; id: string; name: string; show?: Show; /** 一覧の絵にする時刻（秒） */ shot?: number; /** ワールドの背景として見回すとき。書き出す前に見せる間だけ付ける（しまわない） */ sky?: Sky };

export type How = { mode: Mode; seconds: number; outSeconds: number; usesEnd: boolean; usesClose: boolean };
/** 違いは、変えられる値だけか。そうなら、動かしたまま変えられる */
export const onlyValuesDiffer = (a: Effect, b: Effect) =>
  (["mode", "seconds", "out"] as const).every((k) => (a.show?.[k] ?? null) === (b.show?.[k] ?? null)) && JSON.stringify(a.sky) === JSON.stringify(b.sky) && a.html?.text === b.html?.text && a.html?.clear === b.html?.clear && shapeOf(a) === shapeOf(b);

/** ページが、自分で閉じるか。dialog.close() や audio.close() は、ページを閉じるものではない */
const closesItself = (html: string) => /(?<![.\w$])close\s*\(|(?:window|self|globalThis)\.close\s*\(/.test(html.replace(/<!--[\s\S]*?-->/g, ""));

/** 出し方を決める。選んでいなければ、close を使うなら self、使わないなら once。画面につながっていない箱は見ない。
 * 秒は、選んでいなければ 3。触って遊ぶものは、なぞった跡が元に戻るところまで見えるように 8 */
export function howOf(g: Graph & { html?: Html | null }, show: Show = {}): How {
  if (g.html) {
    const usesClose = closesItself(g.html.text);
    return { mode: show.mode ?? (usesClose ? "self" : "once"), seconds: show.seconds ?? 3, outSeconds: 0, usesEnd: false, usesClose };
  }
  const all = onScreen(g), given = (name: string) => all.some((n) => n.kind === "js" && boxOf(n).args.some((a) => a.role === "given" && a.name === name));
  const usesClose = given("close"), usesEnd = given("endTime") || all.some((n) => n.kind === "hlsl" && /\bendTime\b/.test(stripComments(n.code)));
  return { mode: show.mode ?? (usesClose ? "self" : "once"), seconds: show.seconds ?? (all.some(keeps) ? 8 : 3), outSeconds: show.out ?? 1, usesEnd, usesClose };
}

/** 触って遊べる：触った所を覚える箱が、画面につながっている（ADR 0049）。カメラの前の動きだけを覚える箱は、触っても変わらないので違う */
export const touchable = (g: Graph & { html?: Html | null }) => !g.html && onScreen(g).some((n) => keeps(n) && (!readsCamera(n.code) || /\btouch\w*\s*\(/.test(stripComments(n.code))));

/** エフェクトが受け取れる、マウスの操作 */
export const CATCHES = { left: "左クリック", right: "右クリック", middle: "ホイールクリック", wheel: "ホイール" };
export type Catch = keyof typeof CATCHES;
/** その操作を使っている印になる言葉と、強さの値の名前 */
const USES: Record<Catch, [RegExp, string]> = { left: [/\btouch\s*\(/, "push"], right: [/\btouchRight\s*\(/, "undo"], middle: [/\btouchMiddle\s*\(/, "burst"], wheel: [/\bmouseWheel\b/, "scroll"] };
/** 出ている間、エフェクトが受け取って、下のアプリには届かせない操作（ADR 0049 判断2・ADR 0050）。箱のコードが使っていて、強さの値が 0 でないもの。
 * 強さの値の無い、自分で書いた箱は、使っていれば受け取るとみる。label は、強さの値の名前 */
export const catchesOf = (g: Graph & { html?: Html | null }): { by: Catch; label: string | null }[] => g.html ? [] : (Object.keys(USES) as Catch[]).flatMap((by) => {
  const [word, name] = USES[by];
  for (const n of onScreen(g)) {
    if (!word.test(stripComments(n.code)) || (by !== "wheel" && !keeps(n))) continue;
    const power = boxOf(n).inputs.find((a) => a.name === name);
    if (!power || g.wires.some((w) => w.to === n.id && w.slot === name) || Number(valueOf(n, power)) > 0) return [{ by, label: power?.label ?? null }];
  }
  return [];
});

/** 一覧の小さな絵にする時刻（秒）。触って遊ぶものは、お手本の指（touch.ts）が、なぞり終わったころ */
export const shotOf = (e: Effect) => e.shot ?? (touchable(e) ? 3 : 0.5);

/** 真ん中の 1280×720 が、どの画面でも必ず入る大きさ（ADR 0011 判断2） */
export function logicalSize(width: number, height: number) {
  const scale = Math.min(width / 1280, height / 720);
  return { scale, w: width / scale, h: height / scale };
}
