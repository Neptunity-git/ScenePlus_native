// Unity の .shader への書き出し（ADR 0033）。Unity で本当に通るかは、UNITY_OUT にフォルダを渡して書き出し、Unity で開いて確かめる
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { boxOf, keeps, takesPhoto } from "../engine/graph";
import { SAMPLE_PHOTO } from "../engine/photo";
import { starter } from "../engine/parts";
import { toUnity } from "../engine/unity";
import { castWide } from "../engine/shader";
import { CLEARS, COVERS, TOUCHES } from "../engine/samples";
import { gunzipSync } from "node:zlib";
import { FINGERS } from "../engine/shader";
import { PILES } from "../engine/samples";
import { guidOf, packName, unityFiles, unityPack } from "../engine/unitypack";
import script from "../engine/unity/ScenePlusTouch.cs?raw";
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

test("JavaScript の箱か、ウィンドウに積もる箱が入っていれば断り、画像の書き出しをすすめる印を付ける", () => {
  for (const e of [...JS, ...PILES]) expect(toUnity(e), e.name).toMatchObject({ js: true });
  for (const e of [...COVERS, ...CLEARS, ...TOUCHES]) expect(toUnity(e), e.name).toHaveProperty("shader");
});

test("触る素材は、覚える計算を、画面に出ない Pass として入れる（ADR 0053）", () => {
  for (const e of TOUCHES) {
    const { shader } = ok(toUnity(e)), id = e.nodes.find(keeps)!.id;
    expect(shader.match(/^\s*Pass$/gm), "描く・覚える・写す").toHaveLength(3);
    expect(shader).toContain(`Name "SP_KEEP${id}"`);
    expect(shader).toContain(`sampler2D _SPKeep${id};`);
    expect(shader.match(/"LightMode"="ScenePlusKeep"/g)).toHaveLength(2);
    // 描くほうの Pass には、覚える計算を入れない
    expect(shader.split('Name "SP_KEEP')[0]).not.toContain("float4 touchTrace(");
  }
  expect(ok(toUnity(CLEARS[0]!)).shader.match(/^\s*Pass$/gm)).toHaveLength(1);
});

test("スクリプトと .shader で、名前と、同時に触れる数がそろっている", () => {
  expect(script).toContain(`const int Fingers = ${FINGERS};`);
  const { shader } = ok(toUnity(TOUCHES[0]!));
  for (const [, name] of script.matchAll(/"(_SP[A-Za-z]+)"/g)) expect(shader, name).toMatch(new RegExp(name === "_SPKeep" ? "_SPKeep\\d" : `${name}\\b`));
});

test(".unitypackage：スクリプトの番号はいつも同じ、エフェクトのものは別々。中の指す先も合う", async () => {
  const [a, b] = [TOUCHES[0]!, TOUCHES[1]!].map((e) => unityFiles(e, "x")) as [ReturnType<typeof unityFiles>, ReturnType<typeof unityFiles>];
  expect(a[0]).toEqual(b[0]);
  expect(new Set([...a, ...b].map((f) => f.guid)).size).toBe(7);
  for (const f of a) { expect(f.guid).toMatch(/^[0-9a-f]{32}$/); expect(f.meta).toContain(`guid: ${f.guid}`); }
  const [cs, shader, mat, prefab] = a as [typeof a[0], typeof a[0], typeof a[0], typeof a[0]];
  expect(mat!.text).toContain(shader!.guid);
  expect(prefab!.text).toContain(mat!.guid);
  expect(prefab!.text).toContain(cs!.guid);
  expect(guidOf("a")).not.toBe(guidOf("b"));
  expect(unityFiles({ id: "x", name: "a/b\\c:?..\n" }, "x").every((f) => /^Assets\/ScenePlus\/[^\\:*?"<>|\n]+$/.test(f.path) && !f.path.includes(".."))).toBe(true);
  // 日本語のファイル名だと、Unity が開けないことがある
  for (const [name, want] of [["霜のついた窓", /^ScenePlus_[0-9a-f]{6}$/], ["Ice cold", /^ScenePlus_Ice_cold$/], ["é", /^ScenePlus_[0-9a-f]{6}$/], ["", /^ScenePlus_[0-9a-f]{6}$/]] as const) expect(packName({ id: "x", name })).toMatch(want);
  const tar = gunzipSync(Buffer.from(await (await unityPack(TOUCHES[0]!, "中身")).arrayBuffer()));
  expect(tar.length % 512).toBe(0);
  expect(tar.toString("latin1", 0, 38)).toBe(cs!.guid + "/asset");
  expect(tar.includes(Buffer.from("Assets/ScenePlus/霜のついた窓/霜のついた窓.prefab"))).toBe(true);
});

test("中身が1つだけの float3(…) は、Unity でも通る形にする", () => {
  expect(castWide("float3 a = float3(0.5); float2 b = float2(1.0, 2.0);")).toBe("float3 a = ((float3)(0.5)); float2 b = float2(1.0, 2.0);");
  expect(castWide("c = float3(dot(a, b)) + vec2(vec3(x).x, 1.0);")).toBe("c = ((float3)(dot(a, b))) + vec2(((vec3)(x)).x, 1.0);");
  expect(castWide("float4 f(float2 uv) { return float4(uv, 0.0, 1.0); }")).toBe("float4 f(float2 uv) { return float4(uv, 0.0, 1.0); }");
});

test("HLSL の箱だけのものは、どれも書き出せる。括弧の数も合う", () => {
  let made = 0;
  for (const e of ALL) {
    const r = toUnity(e), hasJs = e.nodes.some((n) => n.kind === "js" || /\blastNear\b/.test(n.code));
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

test("キーやマウスを使う箱は、スクリプトが無いと決まった値になることを、ファイルに書く", () => {
  const withKey = ALL.map((e) => toUnity(e)).filter((r) => "shader" in r && r.shader.includes("スクリプトが無いときに、決まった値になるもの"));
  expect(withKey.length).toBeGreaterThan(5);
  for (const r of ALL.map((e) => toUnity(e))) if ("fixed" in r) for (const f of r.fixed) expect(f).toMatch(/windowTop|soundPc|camera|screenImage/);
});

test("Unity で確かめるためのファイルを置く（UNITY_OUT があるときだけ）", () => {
  const dir = process.env.UNITY_OUT;
  if (!dir) return undefined;
  mkdirSync(dir, { recursive: true });
  return Promise.all(ALL.map(async (e, k) => {
    const r = toUnity(e), own = { ...e, id: e.id + e.name }, file = join(dir, `fx${String(k).padStart(2, "0")}`);
    if (!("shader" in r)) return;
    writeFileSync(file + ".shader", r.shader);
    writeFileSync(join(dir, packName(own)) + ".unitypackage", Buffer.from(await (await unityPack(own, r.shader, e.nodes.filter(takesPhoto).map((n) => ({ id: n.id, name: n.name, png: new Uint8Array(Buffer.from(SAMPLE_PHOTO.split(",")[1]!, "base64")) })))).arrayBuffer()));
  }));
});
