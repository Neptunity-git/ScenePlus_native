// つながった箱を、1つのシェーダーの文にまとめる。文字を組み立てるだけで、描かない。
// 箱の HLSL は、書いたまま使う。HLSL と GLSL（ブラウザのシェーダーの言葉）の違いは、初めの #define で吸収する。
import { boxOf, keeps, liveWires, nodeOf, PHOTO, portsOf, returnsOf, stripComments, upstream, type Graph, type Node, type Out, type PortType, type Wire } from "./graph";
import { readsCamera } from "./camera";
import { readsSound } from "./sound";
import { roundOf, SKY_SINCE, skyMath, type Sky } from "./sky";
import { LEDGES, readsWindows } from "./windows";

const GLSL: Record<PortType, string> = { image: "float4", number: "float", color: "float3" };

const HEAD = `#version 300 es
precision highp float;
precision highp int;
#define float2 vec2
#define float3 vec3
#define float4 vec4
#define half float
#define fixed float
#define fixed2 vec2
#define fixed3 vec3
#define fixed4 vec4
#define half2 vec2
#define half3 vec3
#define half4 vec4
#define float2x2 mat2
#define float3x3 mat3
#define mul(a, b) ((b) * (a))
#define input input_
#define output output_
#define filter filter_
#define active active_
#define lerp mix
#define frac fract
#define ddx dFdx
#define ddy dFdy
#define saturate(x) clamp(x, 0.0, 1.0)
#define atan2(y, x) atan(y, x)
#define fmod(x, y) ((x) - (y) * trunc((x) / (y)))
uniform float time;
uniform float keyTime;
uniform float keyCount;
uniform float keyHeld;
uniform float endTime;
uniform vec2 keyPlace;
uniform vec2 mouse;
uniform float mouseWheel;
uniform vec3 soundPc;
uniform vec3 soundMic;
uniform vec3 cameraMove;
uniform vec2 screenEdge;
in vec2 screenUv;
out vec4 outColor;
vec4 emptyImage(vec2 p) { return vec4(0.0); }
`;
/** 数の動きをグラフにするとき：時刻とキーの値を、横の位置ごとに「その時の値」に置き換えて計算する */
const past = (sound: boolean, camera: boolean) => `uniform float now;
uniform float countNow;
uniform float pressAge[8];
uniform float heldFor[8];
${sound ? `uniform vec4 soundPcPast[${SOUND_POINTS}];
uniform vec4 soundMicPast[${SOUND_POINTS}];
` : ""}${camera ? `uniform vec4 cameraMovePast[${SOUND_POINTS}];
` : ""}float agoNow = 0.0;
void at(float ago) {
  agoNow = ago; time = now - ago; keyTime = 99.0; keyCount = countNow; keyHeld = 0.0;
  for (int i = 0; i < 8; i++) {
    float since = pressAge[i] - ago;
    if (since < 0.0) { keyCount -= 1.0; continue; }
    keyTime = min(keyTime, since);
    if (since < heldFor[i]) keyHeld = 1.0;
  }
${sound || camera ? `  float s = clamp(1.0 - ago / ${PAST_SECONDS}.0, 0.0, 1.0) * ${SOUND_POINTS - 1}.0;
  int a = int(s), b = min(a + 1, ${SOUND_POINTS - 1});
` : ""}${sound ? `  soundPc = mix(soundPcPast[a], soundPcPast[b], fract(s)).rgb;
  soundMic = mix(soundMicPast[a], soundMicPast[b], fract(s)).rgb;
` : ""}${camera ? `  cameraMove = mix(cameraMovePast[a], cameraMovePast[b], fract(s)).rgb;
` : ""}}
`;
/** グラフに出す長さ（秒）と、JavaScript の箱の数を、その間に何点ぶん記録して渡すか */
export const PAST_SECONDS = 3, PAST_POINTS = 128;
/** 音とカメラの動きは、その間に何点ぶん記録して渡すか */
export const SOUND_POINTS = 64;
const pastHead = (sound: boolean, camera: boolean) => HEAD.replace(/uniform float (time|keyTime|keyCount|keyHeld);/g, "float $1;").replace(/uniform vec3 (soundPc|soundMic);/g, sound ? "vec3 $1;" : "$&").replace("uniform vec3 cameraMove;", camera ? "vec3 cameraMove;" : "$&") + past(sound, camera);
/** 頂点のシェーダー。screenUv は、真ん中が 0、上下が ±1 より少し外まで（ADR 0011 判断2） */
export const VERTEX = `#version 300 es
uniform vec2 screenEdge;
out vec2 screenUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  screenUv = p * screenEdge;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** JavaScript の箱。絵はテクスチャで、数と色は値で受け取る。past なら、記録したものから「その時の値」を引く（計算し直せないため。ADR 0024） */
function jsPart(n: Node, past: boolean): string {
  const i = n.id, outs = returnsOf(n), lines: string[] = [];
  if (boxOf(n).outputs[0]?.type === "image") lines.push(`uniform sampler2D tex${i};
vec4 box${i}_out(vec2 uv) {
  vec2 p = uv / screenEdge * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return vec4(0.0);
  return texture(tex${i}, p);
}`);
  if (past && outs.length) lines.push(`uniform highp sampler2D past${i};
vec3 then${i}(int k) {
  float x = clamp(1.0 - agoNow / ${PAST_SECONDS}.0, 0.0, 1.0) * ${PAST_POINTS - 1}.0;
  int a = int(x), b = min(a + 1, ${PAST_POINTS - 1}), row = k * ${PAST_POINTS};
  return mix(texelFetch(past${i}, ivec2(row + a, 0), 0).rgb, texelFetch(past${i}, ivec2(row + b, 0), 0).rgb, fract(x));
}`);
  outs.forEach((o, k) => {
    const type = GLSL[o.type];
    if (past) lines.push(`${type} box${i}_${o.name}(vec2 uv) { return then${i}(${k})${o.type === "number" ? ".r" : ""}; }`);
    else lines.push(`uniform ${type} v${i}_${o.name};`, `${type} box${i}_${o.name}(vec2 uv) { return v${i}_${o.name}; }`);
  });
  return lines.join("\n");
}
/** 前のコマを覚える箱を、ほかの箱から読むところ。覚えた絵は粗い（縦 360 点）ので、なめらかな曲線でつないで読む */
const keptPart = (i: number) => `uniform highp sampler2D tex${i};
vec4 box${i}_out(vec2 uv) {
  vec2 size = vec2(textureSize(tex${i}, 0)), s = (uv / screenEdge * 0.5 + 0.5) * size - 0.5, f = fract(s), i = floor(s) + 0.5;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 1.0 + w1 / g0) / size, b = (i + 1.0 + w3 / g1) / size;
  return (texture(tex${i}, a) * g0.x + texture(tex${i}, vec2(b.x, a.y)) * g1.x) * g0.y + (texture(tex${i}, vec2(a.x, b.y)) * g0.x + texture(tex${i}, b) * g1.x) * g1.y;
}`;
/** 前のコマを覚える箱の中でだけ使えるもの：1コマ前の自分の絵と、触った所。touch は、.x がなぞった強さ、.y が左ボタンを押しながらなぞった強さ。touchMove は、なぞった強さだけ（クリックを受け取らない）。touchRight は右ボタン、touchMiddle はホイールを押した強さ。
 * lastNear は、1コマ前の絵の、10点以内に何かありそうか（無ければ 0）。何も無い所の計算を飛ばすのに使う
 * 速く動かしても途切れないように、前の場所からの線で受け取る（touchLine の xy が前、zw がいま。touchHow は、なぞる・左・右・ホイールの順） */
const memoryHead = (i: number) => `uniform highp sampler2D was${i};
vec4 last${i}(vec2 p) { return texture(was${i}, p / screenEdge * 0.5 + 0.5); }
uniform highp sampler2D nearMap;
float lastNear(vec2 p) { return texelFetch(nearMap, ivec2((p / screenEdge * 0.5 + 0.5) * vec2(textureSize(was${i}, 0))) / 10, 0).a; }
uniform vec4 touchLine;
uniform vec4 touchHow;
float touchNear(vec2 uv, float size) {
  vec2 q = uv - touchLine.xy, w = touchLine.zw - touchLine.xy;
  float d = length(q - w * clamp(dot(q, w) / max(dot(w, w), 1e-6), 0.0, 1.0));
  return 1.0 - smoothstep(0.25, 1.0, d / max(size, 0.001));
}
vec2 touch(vec2 uv, float size) { return touchHow.xy * touchNear(uv, size); }
float touchMove(vec2 uv, float size) { return touchHow.x * touchNear(uv, size); }
float touchRight(vec2 uv, float size) { return touchHow.z * touchNear(uv, size); }
float touchMiddle(vec2 uv, float size) { return touchHow.w * touchNear(uv, size); }`;
/** Unity 用の、上の2つ（V21）。絵と触った所は、一緒に書き出すスクリプト（unity/ScenePlusTouch.cs）が渡す。スクリプトが無ければ、何も触っていない絵になる。
 * 同時にいくつもの物がぶつかるので、触った線は FINGERS 本まで受け取る */
export const FINGERS = 8;
const unityKeptPart = (i: number) => `sampler2D _SPKeep${i};
float4 _SPKeep${i}_TexelSize;
float4 box${i}_out(float2 uv) {
  if (_SPOn < 0.5) return float4(0.0, 0.0, 0.0, 0.0);
  float2 size = _SPKeep${i}_TexelSize.zw, s = (uv / screenEdge * 0.5 + 0.5) * size - 0.5, f = frac(s), i = floor(s) + 0.5;
  float2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  float2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 1.0 + w1 / g0) / size, b = (i + 1.0 + w3 / g1) / size;
  return (tex2Dlod(_SPKeep${i}, float4(a, 0.0, 0.0)) * g0.x + tex2Dlod(_SPKeep${i}, float4(b.x, a.y, 0.0, 0.0)) * g1.x) * g0.y
       + (tex2Dlod(_SPKeep${i}, float4(a.x, b.y, 0.0, 0.0)) * g0.x + tex2Dlod(_SPKeep${i}, float4(b, 0.0, 0.0)) * g1.x) * g1.y;
}`;
const unityMemoryHead = (i: number) => `float4 last${i}(float2 p) { return tex2Dlod(_SPWas, float4(p / screenEdge * 0.5 + 0.5, 0.0, 0.0)); }
// 触った所。前の場所（xy）から、いまの場所（zw）までの線で受け取る。強さは、なぞる・左・右・ホイールの順
float4 _SPLine[${FINGERS}];
float4 _SPHow[${FINGERS}];
float4 touchAll(float2 uv, float size) {
  float4 most = float4(0.0, 0.0, 0.0, 0.0);
  for (int k = 0; k < ${FINGERS}; k++) {
    float2 q = uv - _SPLine[k].xy, w = _SPLine[k].zw - _SPLine[k].xy;
    float d = length(q - w * saturate(dot(q, w) / max(dot(w, w), 1e-6)));
    most = max(most, _SPHow[k] * (1.0 - smoothstep(0.25, 1.0, d / max(size, 0.001))));
  }
  return most;
}
float2 touch(float2 uv, float size) { return touchAll(uv, size).xy; }
float touchMove(float2 uv, float size) { return touchAll(uv, size).x; }
float touchRight(float2 uv, float size) { return touchAll(uv, size).z; }
float touchMiddle(float2 uv, float size) { return touchAll(uv, size).w; }`;
/** 使う人が選んだ画像を読むところ（ADR 0054）。絵の入口と同じ数え方で、画像の上下のはしが ±1。外は透明。
 * 小さくして出してもちらつかないように、縮めた写し（ミップ）を選んで読む。「並べる」の境目では、横か縦の片方だけが大きく飛ぶので、小さいほうの変わり方で選ぶ。はしは、1点ぶんなめらかにする */
const photoPart = (i: number, unity: boolean) => `${unity ? `sampler2D photo${i};\nfloat4 photo${i}_TexelSize;` : `uniform sampler2D photo${i};\nuniform float wide${i};`}
${unity ? `#define wide${i} (photo${i}_TexelSize.z / photo${i}_TexelSize.w)\n` : ""}float4 photo${i}_at(float2 p) {
  float2 size = ${unity ? `photo${i}_TexelSize.zw` : `vec2(textureSize(photo${i}, 0))`}, q = float2(p.x / wide${i}, p.y) * 0.5 + 0.5, s = q * size;
  float fine = max(min(length(ddx(s)), length(ddy(s))), 0.0001);
  float2 edge = min(q, 1.0 - q) * size / fine;
  float4 c = ${unity ? `tex2Dlod(photo${i}, float4(saturate(q), 0.0, max(log2(fine), 0.0)))` : `textureLod(photo${i}, q, max(log2(fine), 0.0))`};${unity ? "\n  c.rgb = SP_Color(c) * c.a; // Unity の画像は、色に不透明さが掛かっていない" : ""}
  return c * saturate(min(edge.x, edge.y) + 0.5);
}`;
/** 見本の人影の、横÷縦 */
const WIDE = "1.7778";
/** 見本の人影。手を振っている。camera.ts の demoMove と同じ動き */
const SHADOW = `vec4 cameraSample(vec2 p, float t) {
  vec2 edge = 1.0 - smoothstep(vec2(${WIDE} - 0.004, 0.996), vec2(${WIDE}, 1.0), abs(p));
  vec2 body = p + vec2(0.05 * sin(t * 1.1), 0.02 * cos(t * 2.2)), hand = vec2((0.32 + 0.24 * sin(t * 3.0)) * ${WIDE}, 0.24 + 0.12 * cos(t * 1.7));
  float head = length((body - vec2(0.0, 0.2)) / vec2(0.27, 0.34)), chest = length((body - vec2(0.0, -1.0)) / vec2(0.72, 0.78)), neck = length((body - vec2(0.0, -0.2)) / vec2(0.13, 0.25));
  vec2 arm = hand - vec2(0.55, -0.75), way = p - vec2(0.55, -0.75);
  float sleeve = length(way - arm * clamp(dot(way, arm) / dot(arm, arm), 0.0, 1.0)), palm = length(p - hand);
  vec3 skin = vec3(0.93, 0.72, 0.58), cloth = vec3(0.16, 0.62, 0.66), c = mix(vec3(0.13, 0.17, 0.27), vec3(0.36, 0.42, 0.56), p.y * 0.5 + 0.5);
  c = mix(c, skin * 0.85, 1.0 - smoothstep(0.96, 1.0, neck));
  c = mix(c, cloth, 1.0 - smoothstep(0.985, 1.0, chest));
  c = mix(c, vec3(0.2, 0.13, 0.12), 1.0 - smoothstep(0.98, 1.0, length((body - vec2(0.0, 0.29)) / vec2(0.31, 0.36))));
  c = mix(c, skin, 1.0 - smoothstep(0.98, 1.0, max(head, (body.y - 0.38) * 1.2 + 1.0)));
  c = mix(c, vec3(0.12), 1.0 - smoothstep(0.024, 0.032, length(vec2(abs(body.x) - 0.1, body.y - 0.2))));
  c = mix(c, cloth * 0.85, 1.0 - smoothstep(0.1, 0.108, sleeve));
  c = mix(c, skin, 1.0 - smoothstep(0.15, 0.158, palm));
  return vec4(c, 1.0) * edge.x * edge.y;
}
`;
/** カメラの絵を読むところ（ADR 0057）。鏡のように、左右は逆にする。本物を使わない所（cameraLive が 0）では、見本の人影を出す */
const CAMERA_LIVE = `uniform sampler2D cameraNow;
uniform sampler2D cameraOld;
uniform float cameraLive;
uniform float cameraWide;
vec4 cameraRead(sampler2D tex, vec2 p) {
  vec2 q = vec2(-p.x / cameraWide, p.y) * 0.5 + 0.5, edge = min(q, 1.0 - q) * vec2(textureSize(tex, 0));
  return textureLod(tex, q, 0.0) * clamp(min(edge.x, edge.y) + 0.5, 0.0, 1.0);
}
vec4 cameraImage_at(vec2 p) { return cameraLive > 0.5 ? cameraRead(cameraNow, p) : cameraSample(p, time); }
vec4 cameraBefore_at(vec2 p) { return cameraLive > 0.5 ? cameraRead(cameraOld, p) : cameraSample(p, time - 0.033); }
#define cameraImageWide (cameraLive > 0.5 ? cameraWide : ${WIDE})`;
const CAMERA_SAMPLE = `vec4 cameraImage_at(vec2 p) { return cameraSample(p, time); }
vec4 cameraBefore_at(vec2 p) { return cameraSample(p, time - 0.033); }
#define cameraImageWide ${WIDE}`;
const CAMERA_UNITY = `float4 cameraImage_at(float2 p) { return float4(0.0, 0.0, 0.0, 0.0); }
float4 cameraBefore_at(float2 p) { return float4(0.0, 0.0, 0.0, 0.0); }
#define cameraImageWide ${WIDE}`;
/** 本物のカメラを使わない所（書き出した HTML）のシェーダーにする */
export const onlySample = (shader: string) => shader.replace(CAMERA_LIVE, () => CAMERA_SAMPLE).replace(DESKTOP_LIVE, () => DESKTOP_SAMPLE);
/** 見本の画面。壁紙と、ウィンドウが2つ */
const DESK = `vec4 deskWindow(vec4 c, vec2 p, vec2 at, vec2 half_, vec3 bar) {
  vec2 d = abs(p - at) - half_ + 0.02;
  float far = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.02, top = at.y + half_.y - p.y;
  c.rgb *= 1.0 - 0.35 * smoothstep(0.12, 0.0, far);
  vec3 w = top < 0.09 ? bar : vec3(0.95, 0.96, 0.98);
  vec2 q = p - at + vec2(half_.x, 0.0);
  float row = (top - 0.15) / 0.075, long_ = fract(sin(floor(row) * 12.9 + at.x * 7.0) * 43758.5) * 0.5 + 0.4;
  if (row > 0.0 && fract(row) < 0.42 && q.x > 0.08 && q.x < half_.x * 2.0 * long_ && top < half_.y * 2.0 - 0.06) w = vec3(0.32, 0.37, 0.48);
  return mix(c, vec4(w, 1.0), 1.0 - smoothstep(-0.003, 0.003, far));
}
vec4 deskSample(vec2 p) {
  vec2 e = screenEdge;
  float hill = 0.22 * sin(p.x * 1.7 + 0.6) - 0.35, near = 0.18 * sin(p.x * 2.6 + 2.4) - 0.62;
  vec3 c = mix(vec3(0.98, 0.66, 0.46), vec3(0.22, 0.34, 0.68), smoothstep(-0.5, 0.9, p.y));
  c = mix(c, vec3(1.0, 0.93, 0.76), smoothstep(0.21, 0.2, length(p - vec2(0.55 * e.x, 0.05))));
  c = mix(c, vec3(0.36, 0.33, 0.6), smoothstep(0.004, -0.004, p.y - hill));
  c = mix(c, vec3(0.17, 0.18, 0.38), smoothstep(0.004, -0.004, p.y - near));
  vec4 o = deskWindow(vec4(c, 1.0), p, vec2(-0.42 * e.x, 0.16), vec2(0.44 * e.x, 0.56), vec3(0.2, 0.56, 0.86));
  o = deskWindow(o, p, vec2(0.42 * e.x, -0.2), vec2(0.38 * e.x, 0.42), vec3(0.9, 0.42, 0.44));
  return p.y < -0.92 ? vec4(0.09, 0.1, 0.16, 1.0) : o;
}
vec2 deskFold(vec2 p) { vec2 q = p / screenEdge * 0.5 + 0.5; return 1.0 - abs(1.0 - mod(q, 2.0)); }`;
/** 画面の絵を読むところ（ADR 0058）。ゆがめて画面の外を読んだときは、はしで折り返した絵にする。本物を使わない所（desktopLive が 0）では、見本の画面を出し、絵の透けている所のうしろにも敷く（本物の画面の上に出たときと、同じ見え方にする） */
const DESKTOP_LIVE = `
uniform sampler2D desktopNow;
uniform float desktopLive;
vec4 screenImage_at(vec2 p) { vec2 q = deskFold(p); return desktopLive > 0.5 ? textureLod(desktopNow, q, 0.0) : deskSample((q * 2.0 - 1.0) * screenEdge); }
vec4 deskUnder(vec4 c, vec2 p) { return desktopLive > 0.5 ? c : c + (1.0 - c.a) * deskSample(p); }`;
const DESKTOP_SAMPLE = `
vec4 screenImage_at(vec2 p) { return deskSample((deskFold(p) * 2.0 - 1.0) * screenEdge); }
vec4 deskUnder(vec4 c, vec2 p) { return c + (1.0 - c.a) * deskSample(p); }`;
const DESKTOP_UNITY = "float4 screenImage_at(float2 p) { return float4(0.0, 0.0, 0.0, 0.0); }";
/** 箱1つぶん。出口1つが、box番号_出口名 という関数1つになる。unity なら、Unity の .shader に入れる形（色は float4 で受け取り、SP_Color で画面の色に戻す）。
 * own は、いま描こうとしている、前のコマを覚える箱。それだけはコードを動かし、ほかの覚える箱は、描いておいた絵を読む */
function part(n: Node, wires: Wire[], past: boolean, unity = false, own = 0): string {
  const i = n.id, box = boxOf(n), lines: string[] = [], given: string[] = [];
  if (n.kind === "js") return jsPart(n, past);
  if (n.id === own) lines.push(unity ? unityMemoryHead(i) : memoryHead(i));
  else if (keeps(n)) return unity ? unityKeptPart(i) : keptPart(i);
  let code = unity ? castWide(n.code) : n.code;
  const images: string[] = [], ports = portsOf(n);
  for (const a of box.args) {
    const w = ports.includes(a as never) ? wires.find((x) => x.to === i && x.slot === a.name) : undefined, from = a.role === "given" ? `last${i}` : a.role === "photo" ? `photo${i}_at` : a.role === "camera" || a.role === "desktop" ? `${a.name}_at` : w && `box${w.from}_${w.out}`;
    if (a.role === "uv") given.push("uv");
    else if (a.role === "out") given.push(`o_${a.name}`);
    else if (a.type === "image") {
      // 絵の入口は関数で受け取るので、sampler2D の引数は使わない数に置き換える（行の数は変えない）
      images.push(a.name);
      if (a.role === "photo") lines.push(photoPart(i, unity), `#define ${PHOTO}Wide wide${i}`);
      lines.push(`#define pick_${a.name}(p) ${from ?? "emptyImage"}(p)`);
      given.push("0.0");
      code = code.replace(new RegExp(`\\btex2D\\s*\\(\\s*${a.name}\\s*,`, "g"), `pick_${a.name}(`).replace(new RegExp(`\\bsampler2D\\s+${a.name}\\b`), `float ${a.name}`);
    } else if (from && a.type === "color") given.push(`${from}(uv)`);
    else {
      const color = a.type === "color";
      lines.push(`uniform ${color ? (unity ? "float4" : "vec3") : "float"} p${i}_${a.name};`);
      if (from) lines.push(`uniform float q${i}_${a.name};`);
      given.push(from ? `lerp(p${i}_${a.name}, q${i}_${a.name}, ${from}(uv))` : color && unity ? `SP_Color(p${i}_${a.name})` : `p${i}_${a.name}`);
    }
  }
  // 別の箱と名前がぶつからないように、箱の中の関数の名前には番号を付ける
  for (const f of box.functions) lines.push(`#define ${f} ${f}_${i}`);
  lines.push(`#line 1 ${i}`, code, "#line 1 0");
  const locals = box.outputs.filter((o) => !o.returned).map((o) => `${GLSL[o.type]} o_${o.name};`).join(" "), call = `${box.fn}(${given.join(", ")})`;
  for (const o of box.outputs) lines.push(`${GLSL[o.type]} box${i}_${o.name}(float2 uv) { ${locals} ${o.returned ? `return ${call};` : `${call}; return o_${o.name};`} }`);
  for (const f of box.functions) lines.push(`#undef ${f}`);
  for (const a of images) lines.push(`#undef pick_${a}`);
  if (images.includes(PHOTO)) lines.push(`#undef ${PHOTO}Wide`);
  return lines.join("\n");
}
/** ウィンドウの場所を使う箱があるときだけ入れる（ADR 0052）。windowTop は、真下にある、いちばん近い上のふち（無ければ、画面の下かタスクバー）までの距離。
 * あとの2つは、前のコマを覚える箱のためのもの：windowMove は、そのふちが1回（1/60 秒）で動いた分。windowTopWas は、動く前のふちまでの距離で、動いた分と、速さ（xy が前の速さ、zw が変わり方。1回に動く点の数）も返す */
const WINDOWS = `uniform vec4 windowLedge[${LEDGES}];
uniform vec4 windowRide[${LEDGES}];
uniform vec4 windowSpeed[${LEDGES}];
uniform float windowFloor;
float windowFind(vec2 uv, float was, out int which) {
  float near = uv.y < windowFloor ? 99.0 : uv.y - windowFloor;
  which = -1;
  for (int i = 0; i < ${LEDGES}; i++) {
    vec4 w = windowLedge[i];
    if (w.y <= w.x) break;
    vec2 p = uv + was * windowRide[i].xy;
    float d = p.y - w.z;
    if (p.x > w.x && p.x < w.y && d >= 0.0 && d < near) { near = d; which = i; }
  }
  return near;
}
float windowTop(vec2 uv) { int i; return windowFind(uv, 0.0, i); }
vec2 windowMove(vec2 uv) { int i; windowFind(uv, 0.0, i); return i < 0 ? vec2(0.0) : windowRide[i].xy; }
float windowTopWas(vec2 uv, out vec2 move, out vec4 speed) {
  int i;
  float d = windowFind(uv, 1.0, i);
  move = i < 0 ? vec2(0.0) : windowRide[i].xy;
  speed = i < 0 ? vec4(0.0) : windowSpeed[i];
  return d;
}`;
/** ids の箱と、その上流を、関数の並びにする */
const join = (g: Graph, ids: number[], past = false, own = 0) => {
  const some = (reads: (code: string) => boolean) => upstream(ids, liveWires(g)).some((id) => { const n = nodeOf(g, id)!; return n.kind === "hlsl" && reads(n.code); });
  return [past ? pastHead(some(readsSound), some(readsCamera)) : HEAD, ...partsOf(g, ids, past, false, own)].join("\n");
};
const partsOf = (g: Graph, ids: number[], past: boolean, unity: boolean, own = 0) => {
  const wires = liveWires(g);
  const list = upstream(ids, wires).map((id) => nodeOf(g, id)!).filter((n) => n.kind !== "screen"), windows = !unity && list.some((n) => n.kind === "hlsl" && readsWindows(n.code));
  const camera = list.some((n) => n.kind === "hlsl" && boxOf(n).args.some((a) => a.role === "camera"));
  const desktop = list.some((n) => n.kind === "hlsl" && boxOf(n).args.some((a) => a.role === "desktop"));
  return [...(desktop ? [unity ? DESKTOP_UNITY : DESK + DESKTOP_LIVE] : []), ...(windows ? [WINDOWS] : []), ...(camera ? [unity ? CAMERA_UNITY : SHADOW + CAMERA_LIVE] : []), ...list.map((n) => part(n, wires, past, unity, own))];
};
/** Unity の .shader に入れる、箱の関数の並び（unity.ts）。JavaScript の箱は入れられないので、先に断っておく。#line の印は残る。own は、前のコマを覚える箱の、次の1コマを描くとき */
export const unityParts = (g: Graph, id: number, own = 0) => partsOf(g, [id], false, true, own).join("\n");

const FINISH = `
vec4 finish(vec4 c) {
  c = max(c, 0.0);
  c.rgb = min(c.rgb, 1.0);
  c.a = clamp(max(c.a, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  return c;
}
`;
/** 画面に出す絵。opacity は、薄くして消すとき */
export const screenShader = (g: Graph, w: Wire) => {
  const parts = join(g, [w.from]), c = `finish(box${w.from}_${w.out}(screenUv))`;
  return `${parts}${FINISH}uniform float opacity;
void main() { outColor = ${parts.includes("vec4 deskUnder(") ? `deskUnder(${c}, screenUv)` : c} * opacity; }`;
};

/** 前のコマを覚える箱の、次の1コマ。色の決まりに合わせずに、出した数のまま覚える。壊れた数（0 で割ったなど）は、残り続けないように止める */
export const memoryShader = (g: Graph, n: Node) => `${join(g, [n.id], false, n.id)}
void main() { outColor = clamp(box${n.id}_out(screenUv), -6e4, 6e4); }`;
/** 覚えた絵を、ほかの箱がなめらかに読める形に写す。.a は、絵の不透明さとしても使えるように、1 までにする */
export const COPY = `#version 300 es
precision highp float;
uniform highp sampler2D was;
out vec4 outColor;
void main() {
  outColor = texelFetch(was, ivec2(gl_FragCoord.xy), 0);
  outColor.a = min(outColor.a, 1.0);
}`;

/** 覚えた絵の、どこに何かあるかの粗い地図（lastNear）を作る。1回め（grow = 0）は 10×10 点を1つにまとめ、2回め（grow = 1）は、となりまで広げる */
export const NEAR = `#version 300 es
precision highp float;
uniform highp sampler2D was;
uniform float grow;
out vec4 outColor;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), end = textureSize(was, 0);
  bool wide = grow > 0.5;
  outColor = vec4(0.0);
  for (int i = 0; i < 100; i++) {
    if (wide && i > 8) break;
    ivec2 p = wide ? at + ivec2(i % 3, i / 3) - 1 : at * 10 + ivec2(i % 10, i / 10);
    if (p.x < 0 || p.y < 0 || p.x >= end.x || p.y >= end.y) continue;
    if (texelFetch(was, p, 0).a > 0.0) { outColor = vec4(1.0); break; }
  }
}`;

/** ワールドの背景にしたときの見え方を、アプリの中で見回す（ADR 0035）。mouse は、見ている向き（横は1周で 1、縦は真上が 1・真下が 0） */
export const skyShader = (g: Graph, w: Wire, sky: Sky) => `${HEAD}${skyMath(false)}
#define mouse vec2(0.5)
#define time (time + ${SKY_SINCE}.0)
${sky.every ? `#define keyTime mod(time, ${sky.every.toFixed(2)})\n#define keyCount (1.0 + floor(time / ${sky.every.toFixed(2)}))` : "#define keyTime time"}
${partsOf(roundOf(g), [w.from], false, false).join("\n")}
#undef mouse
#undef time
#undef keyTime
#undef keyCount
${FINISH}uniform float opacity;
void main() {
  float turn = (mouse.x - 0.5) * 6.28318, up = (mouse.y - 0.5) * 3.14159;
  vec3 d = normalize(vec3(screenUv * 0.7, 1.0));
  d = vec3(d.x, d.y * cos(up) + d.z * sin(up), d.z * cos(up) - d.y * sin(up));
  SP_At = vec3(d.x * cos(turn) + d.z * sin(turn), d.y, d.z * cos(turn) - d.x * sin(turn));
  SP_Size = ${sky.size.toFixed(3)}; SP_Level = ${sky.level.toFixed(4)}; SP_Ride = 0.0;
  outColor = vec4(finish(box${w.from}_${w.out}(SP_Place(SP_At))).rgb, 1.0) * opacity;
}`;

/** 箱のコードが動くかを確かめるときの組み立て。前のコマを覚える箱は、下の小さな絵には、コードが入らないため */
export const tryShader = (g: Graph, n: Node) => (keeps(n) ? memoryShader(g, n) : faceShader(g, n));
/** 箱の上に出す小さな絵。絵の出口が2つ以上なら、横に並べる。絵を出さない箱は、数と色の、これまでの動きのグラフ（右はしが今） */
export function faceShader(g: Graph, n: Node): string {
  const all = boxOf(n).outputs, outputs = all.filter((o) => o.type === "image"), count = `${outputs.length}.0`;
  if (all[0]?.type !== "image") return join(g, [n.id], true) + graphOf(n.id, all);
  return `${join(g, [n.id])}${FINISH}
void main() {
  float n = ${count}, along = (screenUv.x / screenEdge.x * 0.5 + 0.5) * n;
  int k = int(min(floor(along), n - 1.0));
  vec2 uv = ${outputs.length > 1 ? "vec2((fract(along) * 2.0 - 1.0) * screenEdge.x / n, screenUv.y) * 1.7" : "screenUv"};
  vec4 c = vec4(0.0);
  ${outputs.map((o, k) => `if (k == ${k}) c = box${n.id}_${o.name}(uv);`).join("\n  ")}
  outColor = finish(c);
}`;
}
const graphOf = (id: number, outs: Out[]) => `
vec4 value(int k) {
  ${outs.map((o, k) => `if (k == ${k}) return vec4(box${id}_${o.name}(vec2(0.0))${o.type === "number" ? ", 0.0, 0.0, 0.0" : o.type === "color" ? ", 1.0" : ""});`).join("\n  ")}
  return vec4(0.0);
}
void main() {
  vec2 s = screenUv / screenEdge * 0.5 + 0.5;
  float n = ${outs.length}.0, lane = (1.0 - s.y) * n, step1 = abs(dFdx(s.x)), thick = abs(dFdy(s.y)) * n * 1.9;
  int k = int(min(floor(lane), n - 1.0));
  float y = (1.0 - fract(lane) - 0.14) / 0.72;
  at((1.0 - s.x) * ${PAST_SECONDS}.0);
  vec4 a = value(k);
  if (a.a > 0.5) { outColor = vec4(clamp(a.rgb, 0.0, 1.0), 1.0); return; }
  at((1.0 - s.x + step1) * ${PAST_SECONDS}.0);
  float v = clamp(a.x, 0.0, 1.0), w = clamp(value(k).x, 0.0, 1.0);
  bool on = y > min(v, w) - thick && y < max(v, w) + thick;
  outColor = on ? vec4(0.22, 1.0, 0.08, 1.0) : y > 0.0 && y < v ? vec4(0.04, 0.2, 0.02, 1.0) : vec4(0.0, 0.0, 0.0, 1.0);
  if (k > 0 && fract(lane) < thick * 0.5) outColor = vec4(0.06, 0.2, 0.17, 1.0);
}`;

/** JavaScript の箱につながった数と色を、横1列の点に書き出す（読み戻して、コードに渡す） */
export const readerShader = (g: Graph, wires: Wire[]) => `${join(g, wires.map((w) => w.from))}
void main() {
  int k = int(gl_FragCoord.x);
  ${wires.map((w, k) => `if (k == ${k}) outColor = vec4(box${w.from}_${w.out}(vec2(0.0))${boxOf(nodeOf(g, w.from)!).outputs.find((o) => o.name === w.out)!.type === "color" ? ", 1.0" : ""});`).join("\n  ")}
}`;

/** うまく動かないところ。box は箱の番号（分からなければ 0）、line はその箱のコードの行（分からなければ 0） */
export type Trouble = { box: number; line: number; text: string; raw: string };
/** 書き方の違いを直した、箱1つのコードと、直せずに残ったまちがい */
export type Mended = { code: string; troubles: Trouble[] };
/** 整数と小数をまぜて計算したときのエラーか。HLSL はまぜてよいが、GLSL はできない */
export const mixesInts = (raw: string) => /const int|\bint\b/.test(raw) && /convert|operand|overloaded/.test(raw);
/** 整数と小数がまざった箱のコードを、GLSL で通る形にする。AI はよくまぜる（2026-12-18 の確認では、for の数え数 i に小数を掛けていた）。
 * 組み立てに失敗したときだけ使う（gl.ts）。for (int i …) { の i は、小数の写しに替え、ほかの行の整数の数字は小数にする。
 * int や [ ] のある行は、整数のままでよいので触らない。行の数は変えない（まちがいの行の番号がずれないように） */
export function mendInts(src: string): string {
  let inBox = false; // コメントの中は変えない（「色 = #336699」や「範囲 1..8 = 4」が壊れないように）
  return src.split("\n").map((line) => {
    const mark = line.match(/^#line 1 (\d+)$/);
    if (mark) inBox = mark[1] !== "0";
    if (!inBox || mark || /^\s*#/.test(line)) return line;
    if (/\bfor\s*\(\s*int\b/.test(line))
      return line.replace(/\bfor\s*\(\s*int\s+(\w+)([^{]*)\)\s*\{/, (_, v: string, rest: string) => `for (int ${v}_n${rest.replace(new RegExp(`\\b${v}\\b`, "g"), `${v}_n`)}) { float ${v} = float(${v}_n);`);
    if (/\bint\b|\[/.test(stripComments(line))) return line;
    return line.replace(/\/\/.*|\/\*.*?\*\/|(?<![\w.#])\d+(?![\w.])/g, (s) => (s.startsWith("/") ? s : `${s}.0`));
  }).join("\n");
}
/** float3 に数1つを入れたときなどのエラーか。HLSL はそのまま広げてくれるが、GLSL はできない */
export const mixesSizes = (raw: string) => /cannot convert|dimension mismatch/.test(raw);
/** 「float3 x = 数;」を「float3 x = float3(数);」にする。AI がよく書く形。組み立てに失敗したときだけ使う（gl.ts）。右がもともと float3 でも、そのまま通る */
export const mendWide = (src: string) => src.replace(/^([ \t]*)float([23]) (\w+) = ([^;\n]+);/gm, (all, sp: string, n: string, name: string, x: string) => {
  let deep = 0;
  for (const c of x) if ((deep += c === "(" ? 1 : c === ")" ? -1 : 0) === 0 && c === ",") return all; // 1行に2つ以上の変数
  return `${sp}float${n} ${name} = float${n}(${x});`;
});
/** 組み立てに失敗したときに、この順に試す直し方 */
export const MENDS = [mendWide, mendInts, (s: string) => mendInts(mendWide(s))];
export const mendable = (troubles: Trouble[]) => troubles.some((t) => mixesInts(t.raw) || mixesSizes(t.raw));
/** 箱1つのコードに、直し方を1つ当てる。bad は、まちがいのある行。動いている関数は書き換えないように、その行のある関数だけを直す（関数は、行の頭の } で終わる） */
export function mendCode(code: string, mend: (s: string) => string, bad: ReadonlySet<number>): string {
  const mark = "#line 1 1\n", next = mend(mark + code).slice(mark.length).split("\n"); // 行の数は変わらない。mendInts は、箱の始まりの印より後だけを直す
  let from = 0;
  const lines = code.split("\n"), out = [...lines];
  lines.forEach((l, i) => {
    if (!l.startsWith("}") && i < lines.length - 1) return;
    if ([...bad].some((n) => n > from && n <= i + 1)) for (let k = from; k <= i; k++) out[k] = next[k]!;
    from = i + 1;
  });
  return out.join("\n");
}
/** 「float3(数)」を、Unity でも通る「((float3)(数))」にする。中身が1つだけの書き方は、GLSL にしか無い */
export function castWide(code: string): string {
  let out = "", from = 0;
  for (const m of code.matchAll(/\b(?:float|vec|half|fixed)[234]\s*\(/g)) {
    if (m.index < from) continue;
    let deep = 1, i = m.index + m[0].length, many = false;
    for (; i < code.length && deep; i++) {
      const c = code[i]!;
      if (c === "(") deep++;
      else if (c === ")") deep--;
      else if (c === "," && deep === 1) many = true;
    }
    const inside = code.slice(m.index + m[0].length, i - 1);
    if (deep) break;
    out += code.slice(from, m.index) + (many || !inside.trim() ? m[0] + castWide(inside) + ")" : `((${m[0].slice(0, -1).trim()})(${castWide(inside)}))`);
    from = i;
  }
  return out + code.slice(from);
}
/** シェーダーの英語のエラーを、直し方が分かる日本語にする */
export function explain(raw: string): string {
  let m;
  if (mixesInts(raw)) return "整数と小数が混ざっています。数字の 1 は 1.0 のように、for で数える int の i は float(i) のように書いてください";
  if ((m = raw.match(/'(\w+)' : undeclared identifier/))) return `「${m[1]}」という名前が見つかりません（打ち間違い？）`;
  if ((m = raw.match(/'(\w+)' : no matching overloaded function/))) return `「${m[1]}」の名前が違うか、渡している値の数や種類が合っていません`;
  if ((m = raw.match(/'(.*?)' : syntax error/))) return `「${m[1]}」のあたりの書き方がおかしいです（; や ) の抜け？）`;
  if (/function return is not matching/.test(raw)) return "return で返す値の種類が違います（絵は float4、数は float、色は float3 です）";
  if (/cannot convert|wrong operand types|dimension mismatch/.test(raw)) return "数の個数が合っていません（float2 と float4 を混ぜている、など）";
  return "コードがうまく動きません";
}
export function troublesOf(log: string): Trouble[] {
  const all = [...log.matchAll(/ERROR: (\d+):(\d+): (.*)/g)].map((m) => ({ box: Number(m[1]), line: Number(m[2]), raw: m[3]!, text: explain(m[3]!) }));
  return all.length ? all : [{ box: 0, line: 0, raw: log, text: "コードがうまく動きません" }];
}
