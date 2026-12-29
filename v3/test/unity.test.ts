// Unity の .shader への書き出し（ADR 0033）。Unity で本当に通るかは、UNITY_OUT にフォルダを渡して書き出し、Unity で開いて確かめる
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { boxOf, keeps } from "../engine/graph";
import { starter } from "../engine/parts";
import { toUnity } from "../engine/unity";
import { castWide } from "../engine/shader";
import { CLEARS, COVERS, TOUCHES } from "../engine/samples";
import { ALL, JS } from "./cases";

const named = <T extends object>(name: string, g: T) => ({ ...g, id: name, name });
const ok = (r: ReturnType<typeof toUnity>) => {
  if ("problem" in r) throw new Error(r.problem);
  return r;
};

test("はじめの形：箱の関数がそのまま入り、値が Properties になる", () => {
  const { shader } = ok(toUnity(named("はじめの形", starter())));
  expect(shader).toContain('Shader "ScenePlus/はじめの形"');
  expect(shader).toContain("float4 box3_out");
  expect(shader).toContain("lerp(p2_place, q2_place, box1_saw(uv))");
  expect(shader).toMatch(/p2_place \(".*（線の数が 0 のとき）", Range\(/);
  expect(shader).toMatch(/q2_place \(".*（線の数が 1 のとき）", Range\(/);
  expect(shader).toContain("return SP_Out(SP_Finish(box3_out(uv)) * fade);");
  expect(shader).not.toMatch(/#line|#version|uniform vec3/);
  expect(shader).toContain("Blend One OneMinusSrcAlpha");
});

test("色の値は float4 で受け取り、画面の色に戻して箱に渡す", () => {
  const r = ALL.map((e) => toUnity(e)).find((x) => "shader" in x && /uniform float4 p\d+_\w+;/.test(x.shader));
  expect(r && "shader" in r).toBe(true);
  const shader = (r as { shader: string }).shader, name = shader.match(/uniform float4 (p\d+_\w+);/)![1]!;
  expect(shader).toContain(`SP_Color(${name})`);
  expect(shader).toMatch(new RegExp(`${name} \\(".*", Color\\) = \\([\\d.]+, [\\d.]+, [\\d.]+, 1\\)`));
});

test("JavaScript の箱か、前のコマを覚える箱が入っていれば断り、画像の書き出しをすすめる印を付ける", () => {
  for (const e of [...JS, ...TOUCHES]) expect(toUnity(e)).toMatchObject({ js: true });
  for (const e of [...COVERS, ...CLEARS]) expect(toUnity(e), e.name).toHaveProperty("shader");
});

test("中身が1つだけの float3(…) は、Unity でも通る形にする", () => {
  expect(castWide("float3 a = float3(0.5); float2 b = float2(1.0, 2.0);")).toBe("float3 a = ((float3)(0.5)); float2 b = float2(1.0, 2.0);");
  expect(castWide("c = float3(dot(a, b)) + vec2(vec3(x).x, 1.0);")).toBe("c = ((float3)(dot(a, b))) + vec2(((vec3)(x)).x, 1.0);");
  expect(castWide("float4 f(float2 uv) { return float4(uv, 0.0, 1.0); }")).toBe("float4 f(float2 uv) { return float4(uv, 0.0, 1.0); }");
});

test("HLSL の箱だけのものは、どれも書き出せる。括弧の数も合う", () => {
  let made = 0;
  for (const e of ALL) {
    const r = toUnity(e), hasJs = e.nodes.some((n) => n.kind === "js" || keeps(n));
    if (hasJs) { expect(r).toMatchObject({ js: true }); continue; }
    if (e.nodes.some((n) => boxOf(n).problem)) continue;
    const { shader } = ok(r);
    made++;
    expect(shader.split("{").length, e.name).toBe(shader.split("}").length);
    expect(shader.split("(").length, e.name).toBe(shader.split(")").length);
  }
  expect(made).toBeGreaterThan(30);
});

test("名前に \" や改行や / があっても、コメントと名前からはみ出さない", () => {
  const { shader } = ok(toUnity(named('悪い"名前\nShader "x" {}/a\\', starter())));
  expect(shader).toContain('Shader "ScenePlus/悪い”名前 Shader ”x” {}／a"');
  for (const line of shader.split("\n").filter((l) => l.includes("悪い"))) expect(line.trimStart().startsWith("//") || line.startsWith("Shader")).toBe(true);
});

test("キーやマウスを使う箱は、決まった値にしたことを知らせる", () => {
  const withKey = ALL.map((e) => toUnity(e)).filter((r) => "fixed" in r && r.fixed.length);
  expect(withKey.length).toBeGreaterThan(0);
  for (const r of withKey) expect((r as { shader: string }).shader).toContain("決まった値にしたもの");
});

test("Unity で確かめるためのファイルを置く（UNITY_OUT があるときだけ）", () => {
  const dir = process.env.UNITY_OUT;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  ALL.forEach((e, k) => {
    const r = toUnity(e);
    if ("shader" in r) writeFileSync(join(dir, `fx${String(k).padStart(2, "0")}.shader`), r.shader);
  });
});
