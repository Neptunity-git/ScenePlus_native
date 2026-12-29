// ワールドの背景への書き出し（ADR 0035）。Unity で本当に通るかは、書き出したものを Unity で開いて確かめる
import { expect, test } from "vitest";
import { onlyValuesDiffer } from "../engine/effect";
import { liveWires, single } from "../engine/graph";
import { CLEARS, COVERS, SAMPLES, TOUCHES } from "../engine/samples";
import { screenShader, skyShader } from "../engine/shader";
import { looksAround, roundOf, skyOf } from "../engine/sky";
import { toUnity } from "../engine/unity";
import { readMaterial, TOOLS } from "../studio/ask/material";
import { ALL, JS } from "./cases";

const make = (code: string) => ({ id: "x", name: "景色", ...single("景色", readMaterial(code)!.code, "", "hlsl") });
const CITY = make("// 街：夜\nfloat4 town(\n  float2 uv,\n  float tall // 見る高さ 0.0..4.0 = 2.0\n) {\n  return float4(city(uv, float3(0.0, 0.0, 0.1), float3(1.0, 0.7, 0.4), float3(0.6, 0.8, 1.0), tall, time * 0.5 + 12.0), 1.0);\n}");
const NEON = make("// 輪：夜\nfloat4 ring(\n  float2 uv,\n  float tall // 見る高さ 0.0..4.0 = 3.0\n) {\n  float3 one = float3(0.4, 0.4, 0.4), at = float3(0.0, 0.1, 5.0);\n  float4 g = cityAt(uv, tall, time);\n  float3 q = holo(uv, g, at, 0.8, tall);\n  return float4(cityLit(uv, g, one, one, one, tall, time) + neon(length(q.xy) - 0.5, 0.01) * q.z + cityGlow(uv, g, at, 0.5, tall), 1.0);\n}");
const SEA = make("// 海：昼\nfloat4 blue(\n  float2 uv,\n  float edge, // 水平線の高さ -0.5..0.5 = 0.2\n  float glow // 水平線の光 0.0..1.0 = 0.9\n) {\n  float4 w = sea(uv, edge, 1.5, 0.5, time);\n  return float4(water(float3(w.xy, glow), w, float3(0.0, 0.2, 0.3)), 1.0);\n}");
const ok = (r: ReturnType<typeof toUnity>) => {
  if ("problem" in r) throw new Error(r.problem);
  return r.shader;
};

const LAND = make("// 山：昼\nfloat4 hill(\n  float2 uv,\n  float low // 高さ -0.5..0.5 = -0.3\n) {\n  float2 sun = float2(-1.0, 1.0);\n  float3 one = float3(0.4, 0.4, 0.4);\n  return float4(ground(one, land(uv, low, 0.3, 1.0, 1.0, 0.3, sun, time * 0.2), one, one, one, one, 1.0), 1.0);\n}");
test("向きの道具の中身が、背景用に差し替わる（道具の文を変えたら、sky.ts の表も変える）", () => {
  for (const name of ["skyDir", "skySun", "skySpot", "skyEye", "cityAt", "cityLit", "citySpot", "holo", "cityGlow", "wall", "beam"]) {
    const g = single("x", TOOLS.find((t) => t.name === name)!.code, "", "hlsl");
    expect(roundOf(g).nodes[0]!.code, name).not.toBe(g.nodes[0]!.code);
  }
  expect([looksAround(CITY), looksAround(SEA), looksAround(LAND), looksAround(SAMPLES[0]!)]).toEqual([true, true, true, false]);
  const s = ok(toUnity(CITY, skyOf(CITY)));
  expect(s).toContain("return SP_Dir(p);");
  expect(s).toContain("skyDir(p, 0.2 * tall)");
  expect(s).toContain("_SPRide");
  expect(ok(toUnity(CITY)), "平らな板のほうは、そのまま").not.toMatch(/SP_Dir|_SPRide/);
});
test("前の city で作った街も、差し替わる", () => {
  const now = "float3 o = skyEye(0.5 + 0.8 * tall, t * 0.15), r = skyDir(p + float2(0.25, 0.0), 0.2 * tall);";
  const old = { ...CITY, nodes: CITY.nodes.map((n) => ({ ...n, code: n.code.replaceAll(now, "float3 o = float3(0.0, 0.5 + 0.8 * tall, t * 0.15), r = normalize(float3(p.x + 0.25, p.y - 0.20 * tall, 1.7));").replaceAll("\n", "\r\n") })) };
  expect(old.nodes[0]!.code).not.toContain(now);
  expect(looksAround(old)).toBe(true);
  expect(ok(toUnity(old, skyOf(old)))).toContain("t * 0.15 * SP_Ride), r = SP_Dir(p);");
});
test("地平線の高さは、つまみか、道具の呼び方から読む", () => {
  expect(skyOf(CITY).level).toBeCloseTo(0.4);
  expect(skyOf(NEON).level, "cityAt の見る高さから").toBeCloseTo(0.6);
  expect(skyOf(SEA).level).toBeCloseTo(0.2);
  expect(skyOf(LAND).level).toBeCloseTo(-0.3);
  expect(skyOf(SAMPLES[0]!)).toEqual({ level: 0, size: 2, every: 0 });
  expect(SAMPLES.filter((e) => skyOf(e).every).map((e) => e.name), "叩いた瞬間だけ見えるもの").toEqual(["稲妻", "紙吹雪"]);
});
test("HLSL の箱だけのものは、どれも背景にできる。JavaScript の箱と、前のコマを覚える箱は断る", () => {
  for (const e of [...COVERS, ...CLEARS, CITY, NEON, SEA, LAND]) {
    const s = ok(toUnity(e, skyOf(e)));
    expect(s, e.name).toContain(`Shader "ScenePlus/${e.name}（背景）"`);
    expect(s, e.name).toContain('"PreviewType"="Skybox"');
    expect(s.split("{").length, e.name).toBe(s.split("}").length);
    expect(s.split("(").length, e.name).toBe(s.split(")").length);
  }
  for (const e of [...JS, ...TOUCHES]) expect(toUnity(e, skyOf(e))).toMatchObject({ js: true });
  for (const e of ALL) expect(() => skyOf(e), e.name).not.toThrow();
});
test("見回す絵は、ふつうの絵とは別のシェーダーになる。間隔を変えたら、作り直す", () => {
  const w = liveWires(CITY)[0]!, sky = skyOf(CITY);
  expect(skyShader(CITY, w, sky)).toContain("SP_Dir(p)");
  expect(screenShader(CITY, w)).not.toContain("SP_");
  expect(skyShader(CITY, w, { ...sky, every: 4 })).toContain("mod(time, 4.00)");
  expect(onlyValuesDiffer({ ...CITY, sky }, { ...CITY, sky: { ...sky, every: 4 } })).toBe(false);
});
