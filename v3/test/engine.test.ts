import { expect, test } from "vitest";
import { howOf, logicalSize, touchable } from "../engine/effect";
import { boxOf, liveWires, single } from "../engine/graph";
import { PILES, SAMPLES, SCREENS, stuffOf, TOUCHES } from "../engine/samples";
import { Turn } from "../engine/turn";

test("素材は、どれも引数を読み取れて、変えられる値がある", () => {
  expect(new Set(SAMPLES.map((s) => s.id)).size).toBe(SAMPLES.length);
  for (const s of SAMPLES.filter((s) => !SCREENS.includes(s))) {
    const stuff = stuffOf(s), plays = [...TOUCHES, ...PILES].includes(s);
    expect([boxOf(stuff).problem, stuff.kind, s.nodes.length, s.show], `${s.name}：箱1つで、消え方は同じ。触って遊ぶものと積もるものは、前のコマを覚える箱がついていて、もう一度叩くまで出る`).toEqual([null, "hlsl", plays ? 3 : 2, plays ? { mode: "toggle" } : { mode: "once", seconds: 4 }]);
    expect([touchable(s), liveWires(s).length]).toEqual([plays, s.wires.length]);
    const values = boxOf(stuff).inputs.filter((a) => a.type !== "image");
    expect(values.length, s.name).toBeGreaterThan(2);
    for (const a of values) {
      expect(a.label, `${s.name} の ${a.name}`).not.toBe(a.name);
      if (a.type === "number") expect(a.def as number >= a.min && (a.def as number) <= a.max, `${s.name} の ${a.label}`).toBe(true);
    }
  }
});
test("引数の書き方", () => {
  const { args } = boxOf({ kind: "js", code: `function draw(ctx, w,\n  many,  // 光の数 40..400 = 200：1つの花の、光の数\n  word, // 文字 = "あ：い"：出す文字\n  color, // 色 = #FF9D3C\n  plain) {}` });
  expect(args.filter((a) => a.role === "given").map((a) => a.name)).toEqual(["ctx", "w"]);
  expect(args[2]).toMatchObject({ label: "光の数", min: 40, max: 400, def: 200, tip: "1つの花の、光の数" });
  expect(args[3]).toMatchObject({ type: "text", def: "あ：い", tip: "出す文字" });
  expect(args[4]).toMatchObject({ type: "color", def: "#ff9d3c" });
  expect(args[5]).toMatchObject({ label: "plain", def: 0.5 });
  expect(boxOf({ kind: "js", code: "const a = 1" }).problem).toContain("draw");
});
test("真ん中の 1280×720 は、どの画面でも入る", () => {
  for (const [a, b] of [[1920, 1080], [390, 844], [1920, 1200], [3440, 1440]] as const) {
    const { w, h } = logicalSize(a, b);
    expect(w).toBeGreaterThanOrEqual(1280 - 1e-9);
    expect(h).toBeGreaterThanOrEqual(720 - 1e-9);
    expect(w / h).toBeCloseTo(a / b);
  }
});

const turn = (code: string, show = {}) => new Turn(howOf(single("", `function draw(${code}) {}`), show));
test("数秒で消える。叩き直すと、数え直す", () => {
  const t = turn("ctx");
  expect(t.press(0)).toBe("start");
  expect(t.tick(2999)).toMatchObject({ opacity: 1, endTime: 0 });
  expect(t.press(2999)).toBe("again");
  expect(t.tick(5000)).toMatchObject({ opacity: 1, keyTime: 2.001, time: 5 });
  t.tick(5999);
  expect(t.tick(6199)!.opacity).toBeCloseTo(0.5);
  expect(t.tick(6400)).toBeNull();
  expect(t.press(7000), "消えてから叩くと、最初から").toBe("start");
});
test("押している間・もう一度叩くまで", () => {
  const hold = turn("ctx, endTime", { mode: "hold", out: 1.3 });
  hold.press(0);
  expect(hold.tick(60000)).toMatchObject({ endTime: 0 });
  hold.release(60000);
  expect(hold.tick(61300), "終わりの演出の間は、薄くしない").toMatchObject({ endTime: 1.3, opacity: 1 });
  expect(hold.tick(61701)).toBeNull();
  const toggle = turn("ctx", { mode: "toggle" });
  toggle.press(0);
  toggle.release(10);
  expect(toggle.tick(60000)!.opacity).toBe(1);
  expect(toggle.press(60000)).toBe("end");
  expect(toggle.tick(60200), "消すために叩いても、出だしの動きを、もう一度始めない").toMatchObject({ keyTime: 60.2 });
  expect(toggle.press(60300), "終わりかけに叩くと、また出る").toBe("again");
  expect(toggle.tick(70000)).toMatchObject({ opacity: 1, keyTime: 9.7 });
  toggle.press(70000);
  expect(toggle.tick(70401)).toBeNull();
});
test("自分で終わる・急いで消す", () => {
  expect(howOf(single("", "function draw(ctx, close) {}")).mode).toBe("self");
  const t = turn("ctx, endTime", { mode: "toggle" });
  t.press(0);
  t.hurry(1000);
  expect(t.tick(1100)!.opacity).toBeCloseTo(0.5);
  t.press(1100);
  expect(t.tick(5000), "急いで消している途中でも、叩けば戻る").toMatchObject({ opacity: 1, endTime: 0 });
  t.stop();
  expect(t.tick(5100)).toBeNull();
});
