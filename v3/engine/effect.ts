// エフェクト1つの形と、出し方（ADR 0012 判断1）。
import { boxOf, onScreen, shapeOf, stripComments, type Graph } from "./graph";
import type { Sky } from "./sky";

/** 出し方。once：数秒で消える / hold：押している間 / toggle：もう一度叩くまで / self：コードが close() で自分で終わる */
export type Mode = "once" | "hold" | "toggle" | "self";
export const MODES: Record<Mode, string> = { once: "叩くと出て、数秒で消える", hold: "押している間だけ出る", toggle: "もう一度叩くまで出る", self: "エフェクトが自分で終わる" };
/** 使う人が選んだ出し方。書いていないものは、コードを見て決める */
export type Show = { mode?: Mode | null; seconds?: number | null; out?: number | null };
export type Effect = Graph & { id: string; name: string; show?: Show; /** 一覧の絵にする時刻（秒） */ shot?: number; /** ワールドの背景として見回すとき。書き出す前に見せる間だけ付ける（しまわない） */ sky?: Sky };

export type How = { mode: Mode; seconds: number; outSeconds: number; usesEnd: boolean; usesClose: boolean };
/** 違いは、変えられる値だけか。そうなら、動かしたまま変えられる */
export const onlyValuesDiffer = (a: Effect, b: Effect) =>
  (["mode", "seconds", "out"] as const).every((k) => (a.show?.[k] ?? null) === (b.show?.[k] ?? null)) && JSON.stringify(a.sky) === JSON.stringify(b.sky) && shapeOf(a) === shapeOf(b);

/** 出し方を決める。選んでいなければ、close を使うなら self、使わないなら once。画面につながっていない箱は見ない */
export function howOf(g: Graph, show: Show = {}): How {
  const all = onScreen(g), given = (name: string) => all.some((n) => n.kind === "js" && boxOf(n).args.some((a) => a.role === "given" && a.name === name));
  const usesClose = given("close"), usesEnd = given("endTime") || all.some((n) => n.kind === "hlsl" && /\bendTime\b/.test(stripComments(n.code)));
  return { mode: show.mode ?? (usesClose ? "self" : "once"), seconds: show.seconds ?? 3, outSeconds: show.out ?? 1, usesEnd, usesClose };
}

/** 真ん中の 1280×720 が、どの画面でも必ず入る大きさ（ADR 0011 判断2） */
export function logicalSize(width: number, height: number) {
  const scale = Math.min(width / 1280, height / 720);
  return { scale, w: width / scale, h: height / scale };
}
