// 箱とつながり（ADR 0010 判断2・3）。エフェクトの正（もと）のデータは、これだけ。ここは読み取るだけで、描かない。

export type Value = number | string;
export type Kind = "hlsl" | "js" | "screen";
/** 箱。to は、線をつないだ数が 1 のときの値（0 のときの値は values） */
export type Node = {
  id: number;
  name: string;
  /** もとにした箱の番号（box:… か sample:…）。コードを元に戻すときに使う。無ければ "" */
  base: string;
  kind: Kind;
  code: string;
  values: Record<string, Value>;
  to: Record<string, number>;
  x: number;
  y: number;
  /** コードの見た目で、箱の上に書いたコメント */
  memo?: string | null;
};
/** 線。from の箱の出口 out から、to の箱の入口 slot へ */
export type Wire = { from: number; out: string; to: number; slot: string };
export type Graph = { nodes: Node[]; wires: Wire[] };

export type PortType = "image" | "number" | "color";
export type Arg = {
  name: string;
  label: string;
  tip: string;
  /** in：使う人が変えられる・つなげる / out：出口 / given：本体が渡す / uv：点の場所 / photo：使う人が選んだ画像 / camera：カメラの絵 / desktop：画面の絵 */
  role: "in" | "out" | "given" | "uv" | "photo" | "camera" | "desktop";
  type: PortType | "text";
  /** 線をつなげるか */
  port: boolean;
  min: number;
  max: number;
  def: Value;
};
export type Out = { name: string; label: string; tip: string; type: PortType; /** return で返すもの */ returned: boolean; /** JavaScript の箱：まだ返していないときの値 */ first?: Value };
/** コードから読み取った、箱の形 */
export type Box = { about: string; args: Arg[]; inputs: Arg[]; outputs: Out[]; fn: string; functions: string[]; problem: string | null };

export const MARK: Record<PortType, string> = { image: "■", number: "●", color: "◆" };
export const TYPE_NAME: Record<PortType, string> = { image: "絵", number: "数", color: "色" };
const OF_HLSL: Record<string, PortType> = { sampler2D: "image", float4: "image", float: "number", float3: "color" };
/** JavaScript の箱に、本体が渡すもの。これ以外の引数は、変えられる値になる（ADR 0011 判断1） */
export const GIVEN = ["ctx", "w", "h", "time", "dt", "keyTime", "keyCount", "keyHeld", "keyPlace", "mouse", "mouseWheel", "soundPc", "soundMic", "cameraMove", "windowTop", "windowMove", "endTime", "close"];

/** HLSL の箱が、この名前の絵の入口を持っていたら、1コマ前の自分の絵が届く（ADR 0049 判断3）。線はつなげない */
export const LAST = "lastFrame";
/** HLSL の箱の絵の入口か、JavaScript の箱の draw の引数が、この名前なら、使う人が選んだ画像が届く（ADR 0054）。線はつなげない。画像は、箱の値（values）に、data: の文字のまま入れる */
export const PHOTO = "myImage";

/** HLSL の箱が、この名前の絵の入口を持っていたら、カメラの、いまの絵と、その1つ前の絵が届く（ADR 0057）。線はつなげない */
export const CAMERA = ["cameraImage", "cameraBefore"];
/** HLSL の箱が、この名前の絵の入口を持っていたら、デスクトップの画面の絵が届く。線はつなげない */
export const DESKTOP = "screenImage";

export const stripComments = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

const NUM = "-?\\d+(?:\\.\\d+)?";
/** 範囲の `0..1`。AI は、0〜1 や 0...1 と書くことがある */
export const RANGE = `(${NUM})\\s*(?:\\.{2,3}|…|〜|～|~)\\s*(${NUM})`;
const NOTE = new RegExp(`^(.+?)\\s*(?:[（(]?\\s*${RANGE}\\s*[)）]?)?\\s*(?:[=＝]\\s*(.+?))?\\s*$`);
/** `色 = #ff9d3c：花の外がわの色` や `光の数 40..400 = 200` を読む。範囲や初めの値が無くても、名前は取り出す。init：コードに書いてある初めの値 */
function readNote(a: Arg, note: string, init = "") {
  // 文字の初めの値（"…"）の中の ： は、説明の始まりと見ない
  const tip = note.match(/^((?:"[^"]*"|「[^」]*」|[^"「：:])*)[：:]\s*(.+)$/);
  if (tip) [note, a.tip] = [tip[1]!.trim(), tip[2]!.trim()];
  const m = note.match(NOTE), def = m?.[4] ?? init;
  a.label = (m?.[1] ?? "").replace(/^[「『"●◆■\s]+|[」』"、,\s]+$/g, "") || a.name;
  if (a.role === "out" || a.type === "image") return;
  if (m?.[2] !== undefined) [a.min, a.max, a.def] = [Number(m[2]), Number(m[3]), (Number(m[2]) + Number(m[3])) / 2];
  if (!def) return;
  if (/^#[0-9a-f]{6}$/i.test(def)) [a.type, a.def] = ["color", def.toLowerCase()];
  else if (/^["'「]/.test(def)) [a.type, a.def] = ["text", def.slice(1, -1)];
  else a.def = Number.isFinite(parseFloat(def)) ? parseFloat(def) : 0;
}

function readArg(kind: Kind, arg: string, note: string, plain: string): Arg | string {
  const [head, init] = kind === "js" ? arg.split(/\s*=\s*/) : [arg]; // size = 120 のような書き方
  const words = head!.split(/\s+/).filter((w) => w !== "in"), name = words.at(-1)!, isOut = words[0] === "out";
  const a: Arg = { name, label: name, tip: "", role: "in", type: "number", port: true, min: 0, max: 1, def: 0.5 };
  if (kind === "js") {
    if (GIVEN.includes(name)) return { ...a, role: "given", port: false };
    if (name === PHOTO) [a.type, a.role, a.label] = ["image", "photo", "画像"];
  } else {
    const t = words[isOut ? 1 : 0]!;
    if (t === "float2" && !isOut) return { ...a, role: "uv", port: false };
    if (t === "float4" && !isOut) return `入口の絵「${name}」は sampler2D と書いてください`;
    const type = OF_HLSL[t];
    if (!type || words.length < 2 || !/^\w+$/.test(name)) return `引数「${arg}」は使えません（絵は sampler2D、数は float、色は float3）`;
    a.type = type;
    if (isOut) a.role = "out";
    else if (type === "image" && name === LAST) return { ...a, role: "given", port: false };
    else if (type === "image" && CAMERA.includes(name)) return { ...a, role: "camera", port: false };
    else if (type === "image" && name === DESKTOP) return { ...a, role: "desktop", port: false };
    else if (type === "image" && name === PHOTO) [a.role, a.label] = ["photo", "画像"];
  }
  const plainLabel = a.label;
  readNote(a, note, init?.replace(/^["'](#[0-9a-f]{6})["']$/i, "$1"));
  if (a.role === "photo" && a.label === name) a.label = plainLabel;
  if (a.type === "color" && typeof a.def !== "string") a.def = "#ffffff";
  // time * 速さ の形の値に線をつなぐと絵が大きく飛ぶので、つなげない（ADR 0010 の注意点）
  const safe = name.replace(/\W/g, (c) => "\\" + c), jumps = a.type === "number" && new RegExp(`\\btime\\s*\\*\\s*${safe}\\b|\\b${safe}\\s*\\*\\s*time\\b`).test(plain);
  a.port = a.type !== "text" && a.role !== "photo" && !jumps;
  return a;
}

/** JavaScript の draw の中（at から後ろ）の、いちばん外がわの return { … } を読む（ADR 0024 判断1）。中の関数の return は、出口と見ない */
function readReturn(code: string, at: number): { name: string; note: string }[] {
  /** i が文字やコメントの始まりなら、その終わり。違えば i */
  const skip = (i: number) => {
    const two = code.slice(i, i + 2), c = code[i]!;
    if (two === "//") return (code.indexOf("\n", i) + 1 || code.length + 1) - 1;
    if (two === "/*") return (code.indexOf("*/", i + 2) + 1 || code.length) + 1;
    if (!"\"'`".includes(c)) return i;
    let k = i + 1;
    while (k < code.length && code[k] !== c) k += code[k] === "\\" ? 2 : 1;
    return k + 1;
  };
  let found = -1;
  for (let i = at, depth = 0; i < code.length && depth >= 0; ) {
    const to = skip(i);
    if (to > i) { i = to; continue; }
    const m = depth === 0 && !/[\w$.]/.test(code[i - 1] ?? "") && /^return\s*\{/.exec(code.slice(i, i + 40));
    if (m) found = i + m[0].length;
    if ("({[".includes(code[i]!)) depth++;
    else if (")}]".includes(code[i]!)) depth--;
    i++;
  }
  if (found < 0) return [];
  const list: { name: string; note: string }[] = [];
  let text = "", note = "", fresh = false, end = code.length; // fresh：この行で、口を1つ書き終えた
  const push = () => {
    if (text.trim()) [list[list.length], fresh] = [{ name: text.trim().match(/^["']?([^\s:"'(]*)/)![1]!, note }, true];
    [text, note] = ["", ""];
  };
  for (let i = found, depth = 0; i < code.length; ) {
    const to = skip(i), c = code[i]!;
    if (code.startsWith("//", i)) {
      // 説明は、同じ行の、すぐ前の口のもの
      const said = code.slice(i + 2, to).trim();
      if (text.trim()) note = said;
      else if (fresh) list.at(-1)!.note = said;
    } else if (to > i) text += code.startsWith("/*", i) ? " " : code.slice(i, to);
    else {
      if (c === "\n") fresh = false;
      if (depth === 0 && c === "}") { end = i + 1; break; }
      if ("({[".includes(c)) depth++;
      else if (")}]".includes(c)) depth--;
      if (depth === 0 && c === ",") push();
      else text += c;
    }
    i = Math.max(to, i + (to > i ? 0 : 1));
  }
  push();
  // return { power }; // ゲージ：… のように、1行で書いたとき
  if (fresh) list.at(-1)!.note ||= /^[ \t]*;?[ \t]*\/\/(.*)/.exec(code.slice(end))?.[1]!.trim() ?? "";
  return list;
}
/** JavaScript の箱の出口。ctx（筆）を使うなら絵、return { … } に書いたものは数か色 */
function outputsOfJs(box: Box, code: string, at: number): Pick<Box, "outputs" | "problem"> {
  const outputs: Out[] = [];
  let { problem } = box;
  if (box.args.some((a) => a.name === "ctx")) outputs.push({ name: "out", label: "絵", tip: "", type: "image", returned: true });
  for (const { name, note } of readReturn(code, at)) {
    // 説明の書き方は、引数と同じ。「= #rrggbb」があれば色
    const a: Arg = { name, label: name, tip: "", role: "in", type: "number", port: true, min: 0, max: 1, def: 0 };
    readNote(a, note);
    if (!/^[A-Za-z]\w*$/.test(name)) problem ??= `出口の名前「${name}」は使えません（return { } の中の名前は、英字で始めて、英字と数字で書いてください）`;
    else if (outputs.some((o) => o.name === name)) problem ??= name === "out" ? "出口の名前に out は使えません（絵の出口の名前なので、別の名前にしてください）" : `出口「${name}」が2つあります`;
    else if (a.type === "text") problem ??= `出口「${a.label}」：文字は出せません（出せるのは、数と色です）`;
    else outputs.push({ name, label: a.label, tip: a.tip, type: a.type, returned: true, first: a.def });
  }
  if (!outputs.length) problem ??= "出口がありません（絵を描くなら引数に ctx を、数や色を出すなら最後に return { … } を書いてください）";
  return { outputs, problem };
}

function parse(kind: Kind, code: string): Box {
  const box: Box = { about: "", args: [], inputs: [], outputs: [], fn: "", functions: [], problem: null };
  if (kind === "screen") {
    const picture: Arg = { name: "picture", label: "絵", tip: "画面に出したい絵をつなぐ", role: "in", type: "image", port: true, min: 0, max: 1, def: 0 };
    return { ...box, about: "ここにつないだ絵が、画面に出る", args: [picture], inputs: [picture] };
  }
  box.about = code.match(/^\s*\/\/\s*(.+)/)?.[1]?.trim() ?? ""; // 1行目のコメントが、箱の説明
  const js = kind === "js";
  const found = [...code.matchAll(js ? /\bfunction\s+(draw)\s*\(([\s\S]*?)\)\s*\{/g : /(?:^|\n)[ \t]*(?:void|float4|float3|float)\s+(\w+)\s*\(([\s\S]*?)\)\s*\{/g)].at(-1);
  if (!found) return { ...box, problem: js ? "function draw( … ) { が見つかりません" : "箱の関数（float4 名前( … ) { など）が見つかりません" };
  box.fn = found[1]!;
  const plain = stripComments(code);
  let above = ""; // 引数の上の行に書いてある説明
  for (const line of found[2]!.split("\n")) {
    const cut = line.indexOf("//"), said = cut < 0 ? line.match(/\/\*(.*?)\*\//)?.[1]!.trim() ?? "" : line.slice(cut + 2).trim();
    const names = stripComments(cut < 0 ? line : line.slice(0, cut)).split(",").map((s) => s.trim()).filter(Boolean);
    const note = said || above;
    above = names.length ? "" : said;
    names.forEach((name, i) => {
      const a = readArg(kind, name, i === names.length - 1 ? note : "", plain);
      if (typeof a === "string") box.problem ??= a;
      else box.args.push(a);
    });
  }
  box.inputs = box.args.filter((a) => a.role === "in");
  if (js) return { ...box, ...outputsOfJs(box, code, found.index + found[0].length) };
  const returns = OF_HLSL[found[0].trim().split(/\s+/)[0]!];
  box.outputs = box.args.filter((a) => a.role === "out").map((a) => ({ name: a.name, label: a.label, tip: a.tip, type: a.type as PortType, returned: false }));
  if (returns) box.outputs.unshift({ name: "out", label: TYPE_NAME[returns], tip: "", type: returns, returned: true });
  if (!box.outputs.length) box.problem ??= "出口がありません（return で返すか、out を付けた引数を書いてください）";
  if (box.args.some((a) => a.role === "given") && (box.outputs.length > 1 || returns !== "image")) box.problem ??= `前のコマを覚える箱（${LAST} のある箱）の出口は、float4 を return で返す、絵1つだけにしてください`;
  box.functions = [...new Set([...plain.matchAll(/(?:^|\n)[ \t]*(?:(?:float|half|fixed)[234]?|float[23]x[23]|int|bool|void)\s+(\w+)\s*\(/g)].map((m) => m[1]!))];
  return box;
}

const known = new Map<string, Box>();
/** コードから、入口・出口・変えられる値を読み取る。同じコードは覚えておく（戻り値を書き換えないこと） */
export function boxOf(n: { kind: Kind; code: string }): Box {
  const key = n.kind + "\n" + n.code;
  let box = known.get(key);
  if (!box) {
    if (known.size > 500) known.clear();
    known.set(key, (box = parse(n.kind, n.code)));
  }
  return box;
}
/** JavaScript の箱が return { … } で出す、数と色（ADR 0024） */
export const returnsOf = (n: { kind: Kind; code: string }) => (n.kind === "js" ? boxOf(n).outputs.filter((o) => o.type !== "image") : []);
/** 1コマ前の自分の絵を受け取る箱（ADR 0049） */
export const keeps = (n: { kind: Kind; code: string }) => n.kind === "hlsl" && boxOf(n).args.some((a) => a.role === "given");
/** 使う人の画像を受け取る箱（ADR 0054） */
export const takesPhoto = (n: { kind: Kind; code: string }) => n.kind !== "screen" && boxOf(n).args.some((a) => a.role === "photo");
/** 箱に入れた画像か。もらったファイルの値も通るので、形を確かめる */
export const isPhoto = (v: unknown): v is string => typeof v === "string" && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
/** 箱に入れた画像。まだ選んでいなければ null */
export const photoOf = (n: Node): string | null => (takesPhoto(n) && String(n.values[PHOTO] ?? "").startsWith("data:image/") ? (n.values[PHOTO] as string) : null);
/** 箱の小さな絵や色分けを決める、主な種類 */
export const mainType = (n: { kind: Kind; code: string }): PortType => (n.kind === "screen" ? "image" : boxOf(n).outputs[0]?.type ?? "image");
export const portsOf = (n: { kind: Kind; code: string }) => boxOf(n).inputs.filter((a) => a.port) as (Arg & { type: PortType })[];

export const nodeOf = (g: Graph, id: number) => g.nodes.find((n) => n.id === id);
export const screenOf = (g: Graph) => g.nodes.find((n) => n.kind === "screen");
export function typeOf(g: Graph, w: Wire): PortType | null {
  const from = nodeOf(g, w.from), to = nodeOf(g, w.to);
  if (!from || !to) return null;
  const out = boxOf(from).outputs.find((o) => o.name === w.out), slot = portsOf(to).find((a) => a.name === w.slot);
  return out && slot && out.type === slot.type ? out.type : null;
}
/** つながっている線。コードを書き換えて口が無くなった線は、捨てずに隠しておく（書き直せば戻る） */
export const liveWires = (g: Graph) => g.wires.filter((w) => typeOf(g, w));

/** ids の箱を作るのに要る箱を、上流から順に並べる */
export function upstream(ids: number[], wires: Wire[]): number[] {
  const seen = new Set<number>(), order: number[] = [];
  const visit = (id: number) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const w of wires) if (w.to === id) visit(w.from);
    order.push(id);
  };
  ids.forEach(visit);
  return order;
}
/** 画面の絵を作っている箱。上流から順 */
export function onScreen(g: Graph): Node[] {
  const s = screenOf(g);
  return s ? upstream([s.id], liveWires(g)).flatMap((id) => (id === s.id ? [] : nodeOf(g, id)!)) : [];
}

export const valueOf = (n: Node, a: Arg): Value => {
  const v = n.values[a.name];
  return v !== undefined && typeof v === typeof a.def ? v : a.def;
};
/** 線をつないだ数は、0 のときの値（values）から、1 のときの値まで動く */
export const toOf = (n: Node, a: Arg): number => n.to[a.name] ?? (Number(valueOf(n, a)) >= a.max ? a.min : a.max);

/** 箱1つが、そのまま画面に出る形。素材は、どれもこれ（ADR 0034 判断4） */
export const single = (name: string, code: string, base = "", kind: Kind = "js"): Graph => ({
  nodes: [
    { id: 1, name, base, kind, code, values: {}, to: {}, x: 0, y: 0 },
    { id: 2, name: "画面", base: "", kind: "screen", code: "", values: {}, to: {}, x: 260, y: 0 },
  ],
  wires: [{ from: 1, out: "out", to: 2, slot: "picture" }],
});
/** 箱1つが、線で値を受け取らずに、そのまま画面に出るなら、その箱。シェーダーを使わずに描ける */
export function soloOf(g: Graph): Node | null {
  const all = onScreen(g);
  return all.length === 1 && all[0]!.kind === "js" ? all[0]! : null;
}
/** 作り直しが要るかを見分ける印。値・名前・置き場所は入らない */
export const shapeOf = (g: Graph) => JSON.stringify([g.nodes.map((n) => [n.id, n.kind, n.code]), g.wires.map((w) => [w.from, w.out, w.to, w.slot])]);
/** 見た目が変わったかを見分ける印。名前と置き場所は入らない。画像は長い（数十万文字）ので、長さと終わりだけを見る */
export const lookOf = (g: Graph) => shapeOf(g) + JSON.stringify(g.nodes.map((n) => [n.values, n.to]), (k, v: unknown) => (k === PHOTO && typeof v === "string" ? `${v.length} ${v.slice(-80)}` : v));

/** 入口 name の絵の色を、1点につき何回取るか（for の回数も数える） */
function picksOf(code: string, name: string): number {
  const stack: number[] = [];
  let total = 0, loop = 1;
  for (const m of stripComments(code).matchAll(/\bfor\s*\([^;]*;[^;<]*<=?\s*(\w+)[^;]*;[^)]*\)\s*(\{?)|\btex2D\s*\(\s*(\w+)\s*,|[{}]/g)) {
    if (m[1] !== undefined) {
      const times = Number(m[1]) || 16;
      if (m[2]) stack.push(times);
      else loop = times; // { の無い for は、次の1つにだけ効かせる
    } else if (m[3] !== undefined) {
      if (m[3] === name) total += loop * stack.reduce((a, b) => a * b, 1);
      loop = 1;
    } else if (m[0] === "{") stack.push(1);
    else stack.pop();
  }
  return Math.max(1, total);
}
/** 1点の色を決めるのに、箱の計算を何回まで呼んでよいか。全部の箱を1つのシェーダーにまとめるので、重い箱を重ねるとかけ算で増える */
export const MAX_COST = 1200;
/** いちばん重いところで、箱の計算が何回呼ばれるか。線が輪になっていないこと。前のコマを覚える箱は、先に描いておいた絵を読むだけなので、その先の箱には重さを足さない */
export function costOf(g: Graph): number {
  const wires = liveWires(g), memo = new Map<number, number>();
  const cost = (id: number): number => {
    const old = memo.get(id);
    if (old !== undefined) return old;
    const n = nodeOf(g, id)!;
    let sum = 1;
    for (const w of wires) if (w.to === id) sum += (n.kind === "hlsl" && typeOf(g, w) === "image" ? picksOf(n.code, w.slot) : 1) * (keeps(nodeOf(g, w.from)!) ? 1 : cost(w.from));
    memo.set(id, sum);
    return sum;
  };
  return Math.max(1, ...g.nodes.map((n) => cost(n.id)));
}
