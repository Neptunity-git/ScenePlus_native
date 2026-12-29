// 連番画像とコマ割り画像の決まりごと（ADR 0032）
import { expect, test } from "vitest";
import type { How } from "../engine/effect";
import { gridOf, lengthOf, LONGEST, planOf, SHEET, Thinner } from "../engine/film";
import { guideText } from "../studio/export/filmGuide";

const how = (part: Partial<How>): How => ({ mode: "once", seconds: 3, outSeconds: 1, usesEnd: false, usesClose: false, ...part });

test("叩き方：1回叩いてすぐ離す。押している間のものは選んだ秒だけ押し、もう一度叩くまでのものは選んだ秒で叩く", () => {
  expect(planOf(how({}))).toEqual({ release: 0.1, again: null });
  expect(planOf(how({ mode: "hold", seconds: 2 }))).toEqual({ release: 2, again: null });
  expect(planOf(how({ mode: "toggle", seconds: 4 }))).toEqual({ release: 0.1, again: 4 });
  expect(planOf(how({ mode: "self" }))).toEqual({ release: 0.1, again: null });
});

test("だいたいの長さ：終わりの演出の秒も足す。長すぎるものと、自分で終わるものは、切る秒", () => {
  expect(lengthOf(how({}))).toBeCloseTo(3.4);
  expect(lengthOf(how({ usesEnd: true, outSeconds: 1.5 }))).toBeCloseTo(4.9);
  expect(lengthOf(how({ seconds: 30 }))).toBe(LONGEST);
  expect(lengthOf(how({ mode: "self" }))).toBe(LONGEST);
});

test("コマ割り画像に入れるコマは、等しい間隔のまま、多くても決まった数まで", () => {
  for (const frames of [1, 5, 64, 65, 100, 300]) {
    const dropped: number[] = [], t = new Thinner<number>(SHEET.most, (v) => dropped.push(v));
    for (let n = 0; n < frames; n++) if (t.wants(n)) t.put(n, n);
    const kept = t.list.map((x) => x.n);
    expect(kept.length).toBeLessThanOrEqual(SHEET.most);
    expect(kept[0]).toBe(0);
    const gaps = new Set(kept.slice(1).map((n, i) => n - kept[i]!));
    expect(gaps.size).toBeLessThanOrEqual(1);
    if (frames > SHEET.most) expect(kept.length).toBeGreaterThan(SHEET.most / 2);
    expect(dropped.length + kept.length).toBe(new Set([...dropped, ...kept]).size); // 捨てたものは、二度と出てこない
  }
});

test("格子には空いたマスを残さない。最初と最後のコマは必ず入る", () => {
  expect(gridOf(64)).toMatchObject({ cols: 8, rows: 8 });
  for (const count of [1, 2, 3, 5, 33, 40, 63, 64]) {
    const { cols, rows, picks } = gridOf(count);
    expect(picks.length).toBe(cols * rows);
    expect(picks[0]).toBe(0);
    expect(picks.at(-1)).toBe(count - 1);
    expect(new Set(picks).size).toBe(picks.length);
    expect(picks.every((p, i) => i === 0 || p > picks[i - 1]!)).toBe(true);
  }
  expect(gridOf(0).picks).toEqual([]);
});

test("使い方の文：ファイルの名前と、Unity に入れる格子の形が合っている。メモ帳のための改行", () => {
  const text = guideText({ name: "落雷", how: how({ mode: "hold", seconds: 2 }), frames: 102, cut: false, sheet: { cols: 7, rows: 7, count: 49 } });
  expect(text).toContain("落雷_0001.png 〜 落雷_0102.png");
  expect(text).toContain("落雷_コマ割り_7x7.png");
  expect(text).toContain("X=7、Y=7");
  expect(text).toContain("2秒押した分");
  expect(text).toContain("3.4秒");
  expect(text.split("\r\n").length).toBe(text.split("\n").length);
  const short = guideText({ name: "a", how: how({}), frames: 300, cut: true, sheet: null });
  expect(short).toContain(`${LONGEST}秒で切りました`);
  expect(short).not.toContain("Unity");
});
