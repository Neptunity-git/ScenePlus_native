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
  /** in：使う人が変えられる・つなげる / out：出口 / given：本体が渡す / uv：点の場所 */
  role: "in" | "out" | "given" | "uv";
  type: PortType | "text";
  /** 線をつなげるか */
  port: boolean;
  min: number;
  max: number;
  def: Value;
};
export type Out = { name: string; label: string; tip: string; type: PortType; /** return で返すもの */ returned: boolean };
/** コードから読み取った、箱の形 */
export type Box = { about: string; args: Arg[]; inputs: Arg[]; outputs: Out[]; fn: string; functions: string[]; problem: string | null };

export const MARK: Record<PortType, string> = { image: "■", number: "●", color: "◆" };
export const TYPE_NAME: Record<PortType, string> = { image: "絵", number: "数", color: "色" };
const OF_HLSL: Record<string, PortType> = { sampler2D: "image", float4: "image", float: "number", float3: "color" };
/** JavaScript の箱に、本体が渡すもの。これ以外の引数は、変えられる値になる（ADR 0011 判断1） */
export const GIVEN = ["ctx", "w", "h", "time", "dt", "keyTime", "keyCount", "keyHeld", "mouse", "endTime", "close"];

export const stripComments = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** `色 = #ff9d3c：花の外がわの色` や `光の数 40..400 = 200` を読む */
function readNote(a: Arg, note: string) {
  // 文字の初めの値（"…"）の中の ： は、説明の始まりと見ない
  const tip = note.match(/^((?:"[^"]*"|「[^」]*」|[^"「：:])*)[：:]\s*(.+)$/);
  if (tip) [note, a.tip] = [tip[1]!.trim(), tip[2]!.trim()];
  const m = note.match(/^(.+?)\s+(?:(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)\s*)?=\s*(.+?)\s*$/);
  a.label = (m ? m[1]! : note) || a.name;
  if (!m || a.role === "out" || a.type === "image") return;
  if (m[2] !== undefined) [a.min, a.max] = [Number(m[2]), Number(m[3])];
  const def = m[4]!;
  if (/^#[0-9a-f]{6}$/i.test(def)) [a.type, a.def] = ["color", def.toLowerCase()];
  else if (/^["'「]/.test(def)) [a.type, a.def] = ["text", def.slice(1, -1)];
  else a.def = Number.isFinite(parseFloat(def)) ? parseFloat(def) : 0;
}

function readArg(kind: Kind, arg: string, note: string, plain: string): Arg | string {
  const words = arg.split(/\s+/).filter((w) => w !== "in"), name = words.at(-1)!, isOut = words[0] === "out";
  const a: Arg = { name, label: name, tip: "", role: "in", type: "number", port: true, min: 0, max: 1, def: 0.5 };
  if (kind === "js") {
    if (GIVEN.includes(name)) return { ...a, role: "given", port: false };
  } else {
    const t = words[isOut ? 1 : 0]!;
    if (t === "float2" && !isOut) return { ...a, role: "uv", port: false };
    if (t === "float4" && !isOut) return `入口の絵「${name}」は sampler2D と書いてください`;
    const type = OF_HLSL[t];
    if (!type || words.length < 2 || !/^\w+$/.test(name)) return `引数「${arg}」は使えません（絵は sampler2D、数は float、色は float3）`;
    a.type = type;
    if (isOut) a.role = "out";
  }
  readNote(a, note);
  if (a.type === "color" && typeof a.def !== "string") a.def = "#ffffff";
  // time * 速さ の形の値に線をつなぐと絵が大きく飛ぶので、つなげない（ADR 0010 の注意点）
  const safe = name.replace(/\W/g, (c) => "\\" + c), jumps = a.type === "number" && new RegExp(`\\btime\\s*\\*\\s*${safe}\\b|\\b${safe}\\s*\\*\\s*time\\b`).test(plain);
  a.port = a.type !== "text" && !jumps;
  return a;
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
  for (const line of found[2]!.split("\n")) {
    const cut = line.indexOf("//"), note = cut < 0 ? "" : line.slice(cut + 2).trim();
    const names = stripComments(cut < 0 ? line : line.slice(0, cut)).split(",").map((s) => s.trim()).filter(Boolean);
    names.forEach((name, i) => {
      const a = readArg(kind, name, i === names.length - 1 ? note : "", plain);
      if (typeof a === "string") box.problem ??= a;
      else box.args.push(a);
    });
  }
  box.inputs = box.args.filter((a) => a.role === "in");
  if (js) return { ...box, outputs: [{ name: "out", label: "絵", tip: "", type: "image", returned: true }] };
  const returns = OF_HLSL[found[0].trim().split(/\s+/)[0]!];
  box.outputs = box.args.filter((a) => a.role === "out").map((a) => ({ name: a.name, label: a.label, tip: a.tip, type: a.type as PortType, returned: false }));
  if (returns) box.outputs.unshift({ name: "out", label: TYPE_NAME[returns], tip: "", type: returns, returned: true });
  if (!box.outputs.length) box.problem ??= "出口がありません（return で返すか、out を付けた引数を書いてください）";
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

/** JavaScript の箱1つが、そのまま画面に出る形（見本は、どれもこれ） */
export const single = (name: string, code: string, base = ""): Graph => ({
  nodes: [
    { id: 1, name, base, kind: "js", code, values: {}, to: {}, x: 0, y: 0 },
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
/** 見た目が変わったかを見分ける印。名前と置き場所は入らない */
export const lookOf = (g: Graph) => shapeOf(g) + JSON.stringify(g.nodes.map((n) => [n.values, n.to]));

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
/** いちばん重いところで、箱の計算が何回呼ばれるか。線が輪になっていないこと */
export function costOf(g: Graph): number {
  const wires = liveWires(g), memo = new Map<number, number>();
  const cost = (id: number): number => {
    const old = memo.get(id);
    if (old !== undefined) return old;
    const n = nodeOf(g, id)!;
    let sum = 1;
    for (const w of wires) if (w.to === id) sum += (n.kind === "hlsl" && typeOf(g, w) === "image" ? picksOf(n.code, w.slot) : 1) * cost(w.from);
    memo.set(id, sum);
    return sum;
  };
  return Math.max(1, ...g.nodes.map((n) => cost(n.id)));
}
