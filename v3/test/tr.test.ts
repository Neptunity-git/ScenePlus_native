// 画面の言葉（ADR 0056）：プロフェッショナルビューで、画面の文が全部、専門の言葉になるか
import { globSync, readFileSync } from "node:fs";
import { parseSync } from "rolldown/utils";
import { afterEach, expect, test } from "vitest";
import { PARTS, partOf, starter } from "../engine/parts";
import { speak, toPro, tr, WRITTEN } from "../studio/common/tr";
import { named, namedAll } from "../studio/editor/kinds";
import { matches } from "../studio/editor/Tile";

afterEach(() => speak("beginner"));
const JA = /[ぁ-んァ-ヶ一-龠]/, files = globSync("studio/**/*.{ts,tsx}").map((f) => ({ f: f.replaceAll("\\", "/"), text: readFileSync(f, "utf8") }));
type Any = { type?: string; [k: string]: unknown };
/** tr に渡している文と、tr を通していない、画面の文 */
const said = new Set<string>(), bare: string[] = [];
for (const { f, text } of files.filter((x) => x.f.endsWith(".tsx"))) {
  const cooked = (t: Any) => (t.quasis as { value: { cooked: string } }[]).reduce((all, q, i) => all + (i ? `{${i - 1}}` : "") + q.value.cooked, "");
  const walk = (x: unknown): void => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach(walk);
    const n = x as Any, name = (n.callee as Any | undefined)?.name ?? (n.tag as Any | undefined)?.name;
    if (name === "tr" && n.type === "CallExpression") { const [a] = n.arguments as Any[]; if (a!.type === "Literal") said.add(a!.value as string); }
    if (name === "tr" && n.type === "TaggedTemplateExpression") said.add(cooked(n.quasi as Any));
    if ((n.type === "JSXText" && JA.test(n.value as string)) || (n.type === "JSXAttribute" && JA.test(String((n.value as Any | null)?.value ?? "")))) bare.push(`${f} ${String(n.value && typeof n.value === "object" ? (n.value as Any).value : n.value).trim()}`);
    for (const k in n) walk(n[k]);
  };
  walk(parseSync(f, text).program);
}

test("画面の文は、どれも tr を通している", () => {
  expect(said.size).toBeGreaterThan(400);
  expect(bare).toEqual([]);
});
test("プロフェッショナルビューの文に、初心者ビューだけの言葉が残っていない", () => {
  const left = [...said].map(toPro).filter((s) => /箱|叩|引っぱ|つまみ|素材|道具箱|作ってもら|放り込|キーに割り当てる/.test(s.replaceAll("変えて遊べる値", "").replaceAll("青い箱の印", "")));
  expect(left).toEqual([]);
});
test("表の文は、どれも、画面のどこかで使っている", () => {
  const all = files.filter((x) => !x.f.endsWith("common/tr.ts")).map((x) => x.text).join("\n") + ["effect", "graph"].map((f) => readFileSync(`engine/${f}.ts`, "utf8")).join("\n");
  expect(WRITTEN.filter((s) => !s.split(/\{\d+\}/).every((part) => all.includes(JSON.stringify(part).slice(1, -1))))).toEqual([]);
});
test("差し込みは、減りも増えもしない。人の付けた名前は、変えない", () => {
  const holes = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();
  for (const s of [...WRITTEN, ...said]) expect(holes(toPro(s)), s).toBe(holes(s));
  const name = "箱の線を叩く素材";
  expect(tr`「${name}」の名前を変える`).toBe(`「${name}」の名前を変える`);
  speak("pro");
  expect([tr("キーに割り当てる"), tr("AI に作ってもらう"), tr`箱「${name}」が、うまく動いていません`]).toEqual(["キーバインドを設定", "AI で生成", `ノード「${name}」にエラーがあります`]);
});
test("箱の名前も専門の名前になり、もとの名前でもさがせる", () => {
  const names = PARTS.map((p) => named(p, "pro").name);
  expect(new Set(names).size).toBe(PARTS.length);
  for (const n of names) expect(n, "コードで書ける名前").toMatch(/^[\p{L}\p{N}ー_]+$/u);
  const glow = partOf("box:glow")!;
  expect([named(glow, "beginner"), named(glow, "pro").name, named(glow, "pro").code]).toEqual([glow, "グロー", glow.code]);
  expect(matches(named(glow, "pro"), "光らせる") && matches(named(glow, "pro"), "グロー")).toBe(true);
  expect(named({ ...glow, id: "my-1", base: "box:glow", name: "光らせる" }, "pro").name, "自分の箱の名前は変えない").toBe("光らせる");
  const g = starter();
  expect(namedAll(g, "beginner")).toBe(g);
  expect(namedAll(g, "pro").nodes.map((n) => n.name)).toEqual(["LFO", "HSVカラー", "リップル", "画面"]);
  const mine = { ...g, nodes: g.nodes.map((n) => (n.id === 1 ? { ...n, name: "心臓" } : { ...n, name: "波紋", base: "box:ripple" })) };
  expect(namedAll(mine, "pro").nodes.map((n) => n.name)).toEqual(["心臓", "リップル", "リップル2", "リップル3"]);
});
