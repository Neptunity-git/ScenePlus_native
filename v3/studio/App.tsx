// コントロールパネル（ADR 0018）。上にキーボード、下にエフェクトの一覧。
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { howOf, touchable, type Effect, type Html } from "../engine/effect";
import { boxOf, isPhoto, liveWires, lookOf, mainType, MARK, nodeOf, onScreen, PHOTO, photoOf, screenOf, single, takesPhoto, type Graph, type Kind, type Node } from "../engine/graph";
import type { PageNote } from "../engine/page-messages";
import { makesSound } from "../engine/pages";
import { partOf, type Part } from "../engine/parts";
import { SAMPLES } from "../engine/samples";
import type { Secret } from "../engine/secrets";
import type { Trouble } from "../engine/shader";
import type { Backend, Board, Busy, Exported, Mine, MyBox, PanelStart, Settings } from "./backend";
import * as b from "./panel/board";
import { AskAi } from "./ask/AskAi";
import { AskBox } from "./ask/AskBox";
import { BoxCode } from "./code/BoxCode";
import { copyText } from "./common/copy";
import { carryPhotos, isPicture, pngOf, readPhoto } from "./common/photo";
import { SAMPLE_PHOTO } from "../engine/photo";
import type { Draft } from "./ask/draft";
import { isMaterial, type Material } from "./ask/material";
import { Script, type Drafts } from "./code/Script";
import { Detail } from "./panel/Detail";
import { kindPane } from "./editor/dock";
import { useDock } from "./editor/Workspace";
import { addFree, connect, cut, loneOf, removeNode, sameWire, setCode, setNode } from "./editor/edit";
import { copyOf, EffectOf, freeName, isMine, newId, newOne, twinOf, useMine } from "./common/effects";
import { ExportedDialog, SameNameDialog, TouchedDialog, useFileDrop } from "./export/Files";
import { FilmDialog, useFilmOut } from "./export/FilmOut";
import { UnityDialog, type UnityState } from "./export/UnityOut";
import type { Sky } from "../engine/sky";
import { shaderName, skyName, toUnity } from "../engine/unity";
import { packName, unityPack } from "../engine/unitypack";
import { SkyDialog } from "./export/SkyOut";
import * as F from "./panel/folders";
import { toolsIn } from "./ask/html";
import { HtmlCode, HtmlPanel, useTools } from "./editor/HtmlPane";
import { Header } from "./common/Header";
import { begin, change, redo, undo, type History } from "./editor/history";
import { Keyboard } from "./panel/Keyboard";
import { nameOf, ORDER } from "./panel/keys";
import { Lab, openLine } from "./common/lab";
import { MINE_DATA } from "./panel/FolderTabs";
import { Library, type View } from "./panel/Library";
import { BoxPanel, Hints, MakeBar, ShowPanel, type Edit } from "./editor/Make";
import { Monitor, type MonitorHandle } from "./common/Monitor";
import { Name } from "./common/Name";
import { partOfNew, type NewBox } from "./ask/newbox";
import { Nodes, type Picked, type Views } from "./editor/Nodes";
import { pack, packBox, packHtml, sameAs, unpack, type GotBox, type GotEffect, type GotHtml, type Unpacked } from "./export/pack";
import { SetBar } from "./panel/SetBar";
import { copyBox, showBox, stateOf, useShelf } from "./editor/shelf";
import { SettingsDialog } from "./panel/SettingsDialog";
import { useHearing } from "./common/HearSound";
import { useCamera } from "./common/SeeCamera";
import { Prefs, type PrefsValue } from "./common/prefs";
import { Tips } from "./common/Tips";
import { named, namedAll } from "./editor/kinds";
import { Toast, type Note } from "./common/Toast";
import { KindPane, seeMine, Toolbox } from "./editor/Toolbox";
import { notForTap, useTrying } from "./common/trying";
import { speak, tr } from "./common/tr";

/** 次の操作を待っている。key：割り当てるキー / effect：キーに入れるエフェクト（swap なら、いまのものと替える） */
export type Wait = { for: "key"; id: string } | { for: "effect"; code: string; swap: boolean } | null;
/** 右の欄に出しているもの */
export type Chosen = { code: string } | { id: string } | null;
/** 作る画面で開いているもの。from：開いたもの（見本なら、変えるまでは何も残らない） / code：どのキーから開いたか */
type Making = { from: string; code: string | null; kept: boolean; h: History<Mine> };
/** 開いたときに選んでおくもの。箱が1つだけなら、つまみとコードがすぐに見えるように、その箱（ADR 0044 判断1） */
const firstPick = (g: Graph): Picked => { const [n, ...more] = g.nodes.filter((n) => n.kind !== "screen"); return n && !more.length ? { node: n.id, auto: true } : null; };

/** 人に渡すもの。box：箱1つのとき（effect は、それを見せるための見本） */
type Out = { effect: Effect; box?: MyBox };

/** GPU が無く、CPU だけで描いている PC か。描く部品の名前で見分ける */
function noGpu(): boolean {
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2"), ask = gl?.getExtension("WEBGL_debug_renderer_info");
  return !!ask && /Basic Render|SwiftShader/i.test(String(gl!.getParameter(ask.UNMASKED_RENDERER_WEBGL)));
}

export function App({ backend, start }: { backend: Backend; start: PanelStart }) {
  const [board, setBoard] = useState(() => b.known(start.board, new Set([...SAMPLES, ...start.effects].map((e) => e.id))));
  const [settings, setSettings] = useState(start.settings);
  const words = settings.toolbox ?? "beginner";
  speak(words); // この下で作る文は、全部この言葉になる
  const [engine, setEngine] = useState(start.state);
  const [chosen, setChosen] = useState<Chosen>(null);
  const [wait, setWait] = useState<Wait>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [lit, setLit] = useState<ReadonlySet<string>>(new Set());
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, string>>(new Map());
  const [dialog, setDialog] = useState(false);
  /** 生成AI に頼む画面を出している。box：選んでいる箱だけを頼む / new：新しい箱を1つ頼む */
  const [asking, setAsking] = useState<"all" | "box" | "new" | null>(null);
  const ask = (what: "all" | "box" | "new") => { (document.activeElement as HTMLElement | null)?.blur(); setAsking(what); };
  const askNew = useCallback(() => ask("new"), []);
  /** 書き出したもの。kept：鍵ではないと言われた文字 */
  const [exported, setExported] = useState<{ out: Out; made: Exported; secrets: Secret[]; kept: ReadonlySet<string> } | null>(null);
  const [unity, setUnity] = useState<(UnityState & { id: string }) | null>(null);
  const [skying, setSkying] = useState<Effect | null>(null);
  /** もらったファイルのうち、手で直してあるもの。箱に戻してよいかを聞いている */
  const [touched, setTouched] = useState<Exclude<Unpacked, GotHtml> | null>(null);
  /** 道具箱に入れたい箱と、同じ名前で中身の違うもの（old）が、もうある。どうするかを聞いている。given：もらった箱 */
  const [clash, setClash] = useState<{ old: MyBox; given: boolean; put: (old?: MyBox) => void } | null>(null);
  /** ノードの画面でつかんでいる箱。over：道具箱の上に来ている */
  const [carried, setCarried] = useState<{ node: Node; over: boolean } | null>(null);
  const [making, showMaking] = useState<Making | null>(null);
  /** いちばん新しい中身。書きかけのコードのように、あとから届く変更でも、前のもので上書きしないようにする */
  const makingNow = useRef<Making | null>(null);
  const setMaking = (next: Making | null) => {
    makingNow.current = next;
    showMaking(next);
  };
  /** 開いているものの、ただ1つの箱。2つ以上あれば null */
  const lone = making ? loneOf(making.h.now) : null, isHtml = !!making?.h.now.html;
  /** 作る画面で選んでいる箱か線 */
  const [picked, setPicked] = useState<Picked>(null);
  const [troubles, setTroubles] = useState<Trouble[]>([]);
  /** HTML のエフェクトで起きたこと（番号ごと） */
  const [notes, setNotes] = useState<ReadonlyMap<string, PageNote[]>>(new Map());
  const hearNote = useCallback((id: string, n: PageNote) => setNotes((all) => {
    const old = all.get(id) ?? [];
    return old.length >= 30 || old.some((o) => o.is === n.is && o.text === n.text && o.line === n.line) ? all : new Map(all).set(id, [...old, n]);
  }), []);
  const forgetNotes = (id: string) => setNotes((all) => { const next = new Map(all); next.delete(id); return next; });
  /** 前にエディターで開いていたもの。パネルと行き来しても、「戻す」の記録と、選んでいた箱が残る */
  const last = useRef<{ making: Making; picked: Picked } | null>(null);
  /** ノードの画面で見ていた所と、一覧を動かした所 */
  const views = useRef(new Map() as Views), drafts = useRef(new Map() as Drafts), listTop = useRef(0), list = useRef<HTMLElement>(null), reveal = useRef(false);
  const dock = useDock(isHtml);
  /** キーに入れた時刻。続けてクリックしても、エディターが開かないようにする */
  const putAt = useRef(0);
  const monitor = useRef<MonitorHandle>(null);
  const lab = useMemo(() => openLine((m) => monitor.current?.lab(m)), []);

  const labels = useMemo(() => new Map(start.labels.map((l) => [l.code, l.label])), [start.labels]);
  const name = useCallback((code: string) => nameOf(code, labels.get(code) ?? code), [labels]);
  const say = useCallback((text: string, undo?: () => void) => setNote({ text, undo, n: Date.now() }), []);

  // ───── エフェクト：作ったもの（新しいものから）と、見本 ─────
  /** 一覧の小さな絵は、隔離した小窓の中で1枚ずつ作る */
  const makeThumb = useCallback(async (e: Effect) => {
    const png = await monitor.current?.shot(e);
    if (png) setThumbs((t) => new Map(t).set(e.id, URL.createObjectURL(new Blob([png], { type: "image/png" }))));
  }, []);
  const tools = useTools(backend, monitor, say, (e) => { forgetNotes(e.id); void makeThumb(e); });
  const mine = useMine(backend, start.effects, makeThumb, (why) => say(tr`保存できませんでした：${why}`));
  /** 道具箱に入れた、自分の箱 */
  const shelf = useShelf(backend, start.boxes, say);
  const folders = F.useFolders(backend, start.folders, say);
  const [view, setView] = useState<View>(() => ({ folder: F.lastFolder(start.folders), query: "" }));
  useEffect(() => F.keepFolder(view.folder), [view.folder]);
  const own = useMemo(() => [...mine.list].reverse(), [mine.list]), draft = making?.h.now;
  const effects = useMemo<Effect[]>(() => [...(draft && !own.some((e) => e.id === draft.id) ? [draft] : []), ...own, ...SAMPLES], [own, draft]);
  const effectOf = useCallback((id: string) => effects.find((e) => e.id === id), [effects]);
  const nameOfEffect = useRef<(id: string) => string>(() => "");
  nameOfEffect.current = (id) => effectOf(id)?.name ?? id;

  // ───── 割り当てを変える。変えるたびに保存される ─────
  const keep = useCallback((next: Board) => {
    setBoard(next);
    backend.setBoard(next).catch((e: Error) => say(tr`保存できませんでした：${e.message}`));
  }, [backend, say]);
  /** キーに置く。もう入っているキーなら、重なる（v2 と同じ）。swap なら、いまのものと替える。キーで出るものを返す */
  const put = (code: string, id: string, swap = false) => {
    putAt.current = Date.now();
    const old = b.effectsOn(board, code), next = swap ? b.assign(board, code, [id]) : b.stack(board, code, id), ids = b.effectsOn(next, code);
    setWait(null);
    setChosen({ code });
    const key = tr`「${name(code)}」のキー`, effect = `「${effectOf(id)?.name}」`;
    if (next === board) say(tr`${effect}は、もう${key}に入っています`);
    else if (!old.length) { keep(next); say(tr`${key}に${effect}を割り当てました`); }
    else keepWithUndo(next, swap ? tr`${key}を${effect}に替えました` : tr`${key}に${effect}を重ねました（${ids.length}つ一緒に出ます）`);
    return ids;
  };
  // アプリから無くなった素材が、キーに残っていたら外す。外さないと、何も出ないキーが、ほかのアプリに届かない
  useEffect(() => { if (board !== start.board) keep(board); }, []); // 開いたときに1回だけ
  /** 変えて、元に戻すボタンを出す */
  const keepWithUndo = (next: Board, text: string) => {
    const before = board;
    keep(next);
    say(text, () => keep(before));
  };
  const trying = useTrying(backend, mine.flush, effectOf), heardOnScreen = trying.hear;
  /** 本物の画面に、何か出ているか */
  const playing = useRef(false);

  /** 本体から届いた音の、受け取り先（下の useHearing） */
  const heardSound = useRef<ReturnType<typeof useHearing>["hear"]>(() => {}), [soundTrouble, setSoundTrouble] = useState<PrefsValue["trouble"]>(null);
  // ───── 本体からの知らせ ─────
  useEffect(() => backend.listen({
    state: setEngine,
    key: (code, down) => setLit((l) => {
      const next = new Set(l);
      if (down) next.add(code); else next.delete(code);
      return next;
    }),
    problem: (p) => say(tr`「${nameOfEffect.current(p.id)}」が止まりました：${p.line ? tr`${p.line}行目 ` : ""}${p.text}`),
    full: (fullScreen) => setSettings((s) => ({ ...s, fullScreen })),
    onScreen: (ids) => { playing.current = ids.length > 0; heardOnScreen(ids); },
    sound: (mic, levels) => { heardSound.current(mic, levels); if (levels[0]) setSoundTrouble((t) => (t?.mic === mic ? null : t)); },
    soundTrouble: (mic, text) => { setSoundTrouble({ mic, text }); say(text); },
  }), [backend, say, heardOnScreen]);

  // ───── 作る画面（ADR 0018 判断1）。変えるたびに、自動で残る ─────
  const openMake = (id: string, code: string | null) => {
    const e = effectOf(id);
    if (!e) return;
    setWait(null);
    setNote(null);
    setTroubles([]);
    const before = last.current;
    if (isMine(e) && before?.making.h.now.id === id) {
      const { h } = before.making; // パネルで名前を変えていたら、それも「戻す」で戻せる
      setPicked(before.picked);
      return setMaking({ from: id, code, kept: true, h: h.now === e ? h : change(h, e, tr("名前"), Date.now()) });
    }
    setPicked(firstPick(e));
    setMaking({ from: id, code, kept: isMine(e), h: begin(isMine(e) ? e : copyOf(e, own.map((x) => x.name))) });
  };
  /** 新しくできたものは、いま開いているフォルダに入れる。さがすのをやめて、一覧で見えるようにする */
  const settle = (id: string) => {
    setView((v) => ({ ...v, query: "" }));
    if (view.folder) folders.change((f) => F.moveTo(f, id, view.folder));
  };
  /** 箱をつないで、初めから作る。これは、開いたときから残る */
  const openNew = (e = namedAll(newOne(own.map((x) => x.name)), words)) => {
    mine.keep(e);
    if (e.html && toolsIn(e.html.text).length) tools.bring(e);
    settle(e.id);
    setWait(null);
    setNote(null);
    setPicked(firstPick(e));
    setTroubles([]);
    setMaking({ from: e.id, code: null, kept: true, h: begin(e) });
  };
  /** HLSL の箱のコードの、書き方の違いを直しておく（ADR 0034 判断8） */
  const mended = useCallback(async <T extends { kind: Kind; code: string }>(list: T[]): Promise<T[]> => {
    const made = (await monitor.current?.mend(list.flatMap((n) => (n.kind === "hlsl" ? n.code : [])))) ?? [];
    let i = 0;
    return list.map((n) => (n.kind === "hlsl" ? { ...n, code: made[i++]?.code ?? n.code } : n));
  }, []);
  /** 素材の答えを、入れる前に組み立ててみる */
  const checkCode = useCallback(async (code: string) => (await monitor.current?.mend([code]))?.[0] ?? null, []);
  /** AI の下書きを入れる。開いているものがあれば、それを変える（戻せる）。無ければ、新しく作る */
  const useDraft = async ({ name, graph: read, show, notes }: Draft) => {
    const graph = namedAll({ ...read, nodes: carryPhotos(await mended(read.nodes), draft?.nodes ?? []) }, words);
    setAsking(null);
    const how = { mode: null, seconds: null, out: null, ...show }, taken = own.filter((e) => e.id !== draft?.id).map((e) => e.name);
    if (!making) openNew({ version: 2, id: newId(), name: freeName(name || tr("AI の下書き"), taken), shot: 0.5, show: how, ...graph });
    else {
      setPicked(firstPick(graph));
      editNow((now) => ({ ...now, show: how, wires: graph.wires, nodes: graph.nodes.map((n) => ({ ...n, memo: now.nodes.find((o) => o.name === n.name)?.memo ?? null })) }), `AI の下書き ${Date.now()}`);
    }
    say(tr`${graph.nodes.length - 1}個の箱に分けて並べました${notes.length ? tr`（飛ばしたか、つなぎ直したところが ${notes.length} つ）` : ""}${making ? tr("。↶ で、前に戻せます") : ""}`);
  };
  /** AI に変えてもらった、箱1つのコードを入れる */
  const useBox = async (id: number, answer: string, kind: Kind) => {
    const { code } = (await mended([{ kind, code: answer }]))[0]!;
    setAsking(null);
    editNow((now) => setCode(now, id, code, kind), `${id} AI ${Date.now()}`);
    say(tr`箱「${nodeOf(draft!, id)!.name}」を変えました。↶ で、前に戻せます`);
  };
  /** AI が作った素材を入れる。id があれば、開いている素材を変える。無ければ、新しく作る。消え方は、初めからある素材と同じ（ADR 0034 判断6） */
  const useMaterial = async (m: Material, id?: number) => {
    const { code } = (await mended([{ kind: "hlsl", code: m.code }]))[0]!;
    setAsking(null);
    if (id !== undefined) {
      // つまみの値は、頼むときに、コードの初めの値に写してある。前の値が残ると、AI の変えた所が見えない
      editNow((now) => setNode(now, id, { code, kind: "hlsl", values: {} }), `${id} AI ${Date.now()}`);
      return say(tr("素材を変えました。↶ で、前に戻せます"));
    }
    const name = freeName(m.name, own.map((e) => e.name));
    openNew({ version: 2, id: newId(), name, shot: 2, ...single(name, code, "", "hlsl"), show: { mode: "once", seconds: 4, out: null } });
    say(tr`素材「${name}」ができました。つまみを動かすと変わります。もっと変えたいときは、「AI に頼む」をどうぞ`);
  };
  const newHtml = (name: string, html: Html): Mine => ({ version: 2, id: newId(), name: freeName(name, own.map((e) => e.name)), shot: 0.5, show: { mode: null, seconds: null, out: null }, nodes: [], wires: [], html });
  /** HTML をまるごとエフェクトにする。開いているものが HTML なら、それを変える */
  const useHtml = async ({ name, text }: { name: string; text: string }) => {
    setAsking(null);
    if (draft?.html) {
      setHtml(text, `HTML ${Date.now()}`);
      return say(tr("HTML を変えました。↶ で、前に戻せます"));
    }
    const e = newHtml(name || tr("HTML のエフェクト"), { text, clear: false });
    openNew(e);
    if (!toolsIn(text).length) say(tr`「${e.name}」ができました。もっと変えたいときは、「AI に頼む」をどうぞ`);
  };
  /** 開いている HTML を書き換える。使う道具が増えていたら、取り込む */
  const setHtml = (text: string, mark: string) => {
    const before = makingNow.current?.h.now;
    if (!before?.html) return;
    forgetNotes(before.id);
    editNow((now) => ({ ...now, html: { ...now.html!, text } }), mark);
    const old = new Set(toolsIn(before.html.text));
    if (toolsIn(text).some((u) => !old.has(u))) tools.bring(makingNow.current!.h.now);
  };
  const edit = (h: History<Mine>) => {
    const making = makingNow.current;
    if (!making || h === making.h) return;
    const { id, name: title } = h.now;
    setMaking({ ...making, kept: true, h });
    mine.keep(h.now);
    if (making.kept) return;
    void mine.flush();
    settle(id);
    const { code, from } = making;
    if (code) keep(b.replace(board, code, from, id)); // キーから開いたなら、そのキーも、変えたほうに替わる
    say(tr`あなたの「${title}」ができました（もとの素材はそのまま）${code ? tr`。「${name(code)}」のキーも替わりました` : ""}`);
  };
  const editNow: Edit = (f, mark) => {
    const h = makingNow.current?.h, next = h && f(h.now);
    if (h && next !== h.now) edit(change(h, next!, mark, Date.now()));
  };
  const goBack = (f: typeof undo) => { (document.activeElement as HTMLElement | null)?.blur(); const h = makingNow.current?.h; if (h) edit(f(h)); };
  const addBox = useCallback((p: Part) => {
    const e = makingNow.current?.h.now;
    if (!e) return;
    // いまの箱の下の、空いている所に置く
    const { next, id } = addFree(e, p, { x: Math.min(...e.nodes.map((n) => n.x)), y: Math.min(...e.nodes.map((n) => n.y)) });
    editLatest.current(() => next, tr`箱${id}を足す`);
    setPicked({ node: id });
  }, []);
  /** AI に作ってもらった箱を、開いている作品に置く。つなぐのは、使う人がする（ADR 0038） */
  const useNewBox = async (b: NewBox) => {
    const [made] = await mended([b]);
    setAsking(null);
    addBox(partOfNew(made!));
    const type = mainType(made!);
    say(tr`箱「${b.name}」を置きました。${MARK[type]} から線を引いて、${type === "image" ? tr("「画面」か、ほかの箱") : tr("ほかの箱")}の ${MARK[type]} につないでください`);
  };
  const broken = (n: Node) => !!boxOf(n).problem || troubles.some((t) => t.box === n.id);
  const keepBox = (n: Node, old?: MyBox) => {
    if (broken(n)) return say(tr("うまく動いていない箱です。直してから入れてください"));
    const made = copyBox(n, shelf.list, old);
    shelf.keep(made);
    say(old ? tr`道具箱の「${made.name}」を、いまの箱に替えました` : tr`道具箱の「わたしの箱」に「${made.name}」を入れました`, () => (old ? shelf.keep(old) : shelf.remove(made.id)));
  };
  /** 箱を道具箱へ引っぱって、放した（ADR 0044 判断2）。入れないときは、理由を知らせる */
  const shelve = (n: Node) => {
    const s = stateOf(n, shelf.list);
    if (s.is === "plain") say(tr`「${n.name}」は、はじめから道具箱にあるものと同じなので、入れませんでした。値かコードを変えると、入れられます`);
    else if (s.is === "in") say(tr`もう、道具箱の「わたしの箱」に入っています（「${s.old.name}」）`);
    else if (s.is === "old" && !broken(n)) setClash({ old: s.old, given: false, put: (old) => keepBox(n, old) });
    else keepBox(n);
  };
  const carry = (node: Node | null, over: boolean) => setCarried((c) => (c?.node.id === node?.id && (!c || c.over === over) ? c : node && { node, over }));
  /** 箱をつかんでいる間、道具箱を光らせて、放せることを見せる。入れられない箱なら、上に来たときだけ、理由を出す */
  const landing = () => {
    if (!carried) return null;
    const { node, over } = carried, { is } = stateOf(node, shelf.list), no = is === "plain" ? tr("はじめから\n道具箱にある箱です") : is === "in" ? tr("もう入っています") : broken(node) ? tr("うまく動いていない箱は\n入れられません") : null;
    return no ? over && { sign: no, how: "over no" } : { sign: tr`${over ? "" : tr("ここに")}放すと\n「わたしの箱」に入ります`, how: over ? "over" : "" };
  };
  const dropBox = useCallback((b: MyBox) => {
    shelf.remove(b.id);
    say(tr`道具箱から「${b.name}」を消しました（作ったエフェクトは変わりません）`, () => shelf.keep(b));
  }, [shelf.keep, shelf.remove, say]);
  const editLatest = useRef(editNow);
  editLatest.current = editNow;
  useEffect(() => lab.hear((m) => { if (m.t === "troubles") setTroubles(m.all); }), [lab]);
  useEffect(() => { if (draft) lab.send(draft.html ? { t: "close" } : { t: "open", effect: draft }); }, [lab, draft]);
  const isMaking = !!making;
  useEffect(() => (isMaking ? () => lab.send({ t: "close" }) : undefined), [lab, isMaking]);
  const goHome = (askKey: boolean) => {
    (document.activeElement as HTMLElement | null)?.blur(); // 書きかけの欄を、先に決める
    const making = makingNow.current;
    if (!making) return;
    void mine.flush();
    const id = making.kept ? making.h.now.id : making.from;
    last.current = { making, picked };
    setNote(null);
    setMaking(null);
    setChosen(making.code && !askKey ? { code: making.code } : { id });
    if (askKey) askKeyFor(id);
  };
  /** エディターで開くもの：選んでいるもの。無ければ、前に開いたもの・新しく作ったもの・見本の順 */
  const nextMake = (): { id: string; code: string | null } => {
    const before = last.current?.making, old = before && { id: before.kept ? before.h.now.id : before.from, code: before.code };
    if (chosen && "id" in chosen && effectOf(chosen.id)) return { id: chosen.id, code: null };
    if (chosen && "code" in chosen) {
      const ids = b.layersOn(board, chosen.code).filter(effectOf);
      if (old && old.code === chosen.code && ids.includes(old.id)) return old;
      if (ids.length) return { id: ids[0]!, code: chosen.code };
    }
    return { id: old && effectOf(old.id) ? old.id : (own[0] ?? SAMPLES[0]!).id, code: null };
  };
  /** パネルとエディターを入れ替える */
  const jump = () => {
    if (making) return goHome(false);
    const { id, code } = nextMake();
    openMake(id, code);
  };
  const jumpLatest = useRef(jump);
  jumpLatest.current = jump;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Tab" || !e.ctrlKey || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      if (e.repeat) return;
      (document.activeElement as HTMLElement | null)?.blur(); // 書きかけの名前を、先に決める
      setTimeout(() => jumpLatest.current());
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // パネルに戻ったら、一覧は前に見ていた所へ。作っていたものが外にあれば、見えるところまで動かす
  useLayoutEffect(() => {
    if (isMaking || !list.current) return;
    list.current.scrollTop = listTop.current;
    list.current.querySelector(".card.chosen")?.scrollIntoView({ block: "nearest" });
  }, [isMaking]);
  // コピーしたものが外にあれば、見えるところまで動かす
  useLayoutEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    list.current?.querySelector(".card.chosen")?.scrollIntoView({ block: "nearest" });
  });
  /** 2回続けてクリックしたものを、エディターで開く */
  const openByClick = (id: string | undefined, code: string | null) => { if (id && !wait && Date.now() - putAt.current > 600) openMake(id, code); };
  const rename = (id: string, to: string) => {
    const e = mine.list.find((x) => x.id === id);
    if (!e) return;
    const name = freeName(to, own.filter((x) => x.id !== id).map((x) => x.name));
    const set = (now: Mine) => { mine.keep(now); void mine.flush(); };
    set({ ...e, name });
    say(tr`名前を「${name}」に変えました`, () => set(e));
  };
  const duplicate = (id: string) => {
    const e = mine.list.find((x) => x.id === id);
    if (!e) return;
    const made = twinOf(e, own.map((x) => x.name)), home = F.folderOf(folders.all, id)?.id ?? null;
    mine.keep(made);
    void mine.flush();
    folders.change((f) => F.moveTo(f, made.id, home));
    setView((v) => ({ folder: v.folder && home, query: "" }));
    setChosen({ id: made.id });
    reveal.current = true;
    say(tr`コピーの「${made.name}」を作りました`, () => {
      setChosen({ id });
      folders.change((f) => F.moveTo(f, made.id, null));
      mine.remove(made.id).catch((why: Error) => say(tr`消せませんでした：${why.message}`));
    });
  };
  const moveEffect = (id: string, to: string | null) => {
    const from = F.folderOf(folders.all, id), into = folders.all.list.find((f) => f.id === to);
    if (from === into) return;
    folders.change((f) => F.moveTo(f, id, to));
    say(into ? tr`「${effectOf(id)?.name}」を「${into.name}」に入れました` : tr`「${effectOf(id)?.name}」を「${from!.name}」から出しました`, () => folders.change((f) => F.moveTo(f, id, from?.id ?? null)));
  };
  const addFolder = () => {
    const made = F.newFolder(folders.all);
    folders.change((f) => F.putFolder(f, made));
    return made.id;
  };
  const dropFolder = (id: string) => {
    const at = folders.all.list.findIndex((f) => f.id === id), old = folders.all.list[at]!;
    folders.change((f) => F.dropFolder(f, id));
    setView({ folder: null, query: "" });
    say(tr`フォルダ「${old.name}」を消しました（中のエフェクトは、「全部」に残っています）`, () => folders.change((f) => F.putFolder(f, old, at)));
  };
  const placeFolder = (id: string, at: number) => {
    const from = folders.all.list.findIndex((f) => f.id === id);
    if (from === at) return;
    folders.change((f) => F.placeFolder(f, id, at));
    say(tr`フォルダ「${folders.all.list[from]!.name}」を動かしました`, () => folders.change((f) => F.placeFolder(f, id, from)));
  };
  // ───── 人に渡すファイル（ADR 0014・0030） ─────
  const exporting = useRef(false);
  const giveOut = useCallback(async (out: Out, kept: ReadonlySet<string> = new Set(), again = false) => {
    if (exporting.current) return;
    exporting.current = true;
    try {
      // 書き出した先には、アプリの中の直しが無いので、コードのほうを直しておく
      const e = { ...out.effect, nodes: await mended(out.effect.nodes) }, box = out.box && (await mended([out.box]))[0];
      const r = await (box ? packBox(box, kept) : e.html ? packHtml(e, kept) : pack(e, kept));
      if ("problem" in r) return say(r.problem);
      // 1枚描いてみて、動かないものは書き出さない
      if (!(await monitor.current?.shot(e))) return say(tr("うまく動いていないところがあるので、書き出せません。中身を直してから、もう一度押してください"));
      setExported({ out, made: await backend.exportHtml(box ? tr`${e.name}（箱）` : e.name, r.html, again), secrets: r.secrets, kept });
    } catch (why) {
      say(tr`書き出せませんでした：${(why as Error).message}`);
    } finally {
      exporting.current = false;
    }
  }, [backend, say, mended]);
  const exportHtml = (id: string) => {
    (document.activeElement as HTMLElement | null)?.blur(); // 書きかけの欄を、先に決める
    const now = makingNow.current, effect = now?.kept && now.h.now.id === id ? now.h.now : effectOf(id);
    if (effect) void giveOut({ effect });
  };
  const film = useFilmOut(backend, monitor, say);
  const exportFrames = (id: string) => {
    (document.activeElement as HTMLElement | null)?.blur();
    const now = makingNow.current, effect = now?.kept && now.h.now.id === id ? now.h.now : effectOf(id);
    if (effect) void film.start(effect);
  };
  // Unity に入れるもの（ADR 0033・0053）。背景は .shader、板のほうは、触ると反応するスクリプトも付けた .unitypackage。JavaScript の箱があれば、画像の書き出しをすすめる
  // around は、ワールドの背景にするとき（ADR 0035）。ask なら、先に見回して確かめてもらう
  const exportUnity = async (id: string, around?: Sky | "ask") => {
    (document.activeElement as HTMLElement | null)?.blur();
    const now = makingNow.current, effect = now?.kept && now.h.now.id === id ? now.h.now : effectOf(id);
    if (!effect || exporting.current) return;
    const sky = around === "ask" ? undefined : around, r = toUnity(effect, sky), name = sky ? skyName(effect.name) : shaderName(effect.name);
    if ("problem" in r) return r.js ? setUnity({ id, name, why: r.problem }) : say(r.problem);
    exporting.current = true;
    try {
      // 1枚描いてみて、動かないものは書き出さない
      if (!(await monitor.current?.shot(effect))) return say(tr("うまく動いていないところがあるので、書き出せません。中身を直してから、もう一度押してください"));
      if (around === "ask") return setSkying(effect);
      setUnity({ id, name, made: sky ? await backend.exportShader(tr`${effect.name}（背景）`, r.shader) : await backend.exportUnity(packName(effect), await unityPack(effect, r.shader, await Promise.all(onScreen(effect).filter(takesPhoto).map(async (n) => { const url = photoOf(n); return { id: n.id, name: n.name, png: await pngOf(isPhoto(url) ? url : SAMPLE_PHOTO) }; })))), fixed: r.fixed, sky: !!sky });
    } catch (why) {
      say(tr`書き出せませんでした：${(why as Error).message}`);
    } finally {
      exporting.current = false;
    }
  };
  const exportBox = useCallback((box: MyBox) => void giveOut({ effect: showBox(box), box }), [giveOut]);
  const keysText = (keys: string[]) => (keys.length ? tr`全部動かすには、あなたの鍵（${keys.join("、")}）が要ります。ただし、通信を使うところは、まだ ScenePlus+ では動きません` : "");
  const takeIn = (got: Unpacked) => {
    setTouched(null);
    setWait(null);
    if (got.what === "html") takeEffect({ what: "effect", touched: false, keys: got.keys, effect: newHtml(got.name, got.html) }, got.name);
    else if (got.what === "effect") takeEffect(got);
    else takeBox(got);
  };
  /** もらった箱を、道具箱に入れる。同じ名前で中身の違うものがあれば、先に聞く（ADR 0031 判断3） */
  const takeBox = (got: GotBox) => {
    const s = stateOf(got.box, shelf.list);
    seeMine();
    if (s.is === "plain") return say(tr`「${got.box.name}」は、はじめから入っているものと同じなので、道具箱には入れませんでした`);
    if (s.is === "in") return say(tr`同じ箱が、もう道具箱の「わたしの箱」にあります（「${s.old.name}」）`);
    if (s.is === "old") return setClash({ old: s.old, given: true, put: (old) => putBox(got, old) });
    putBox(got);
  };
  /** ★ は付けない。付けると、人の書いた名前と説明が、生成AI に頼む文に入るので、本人が選ぶ */
  const putBox = ({ box, keys }: GotBox, old?: MyBox) => {
    const made = { ...copyBox(box, shelf.list, old), star: false };
    shelf.keep(made);
    say(tr`道具箱の「わたしの箱」${old ? tr`の「${made.name}」を、もらった箱に替えました` : tr`に「${made.name}」を入れました`}。${keysText(keys) || (making ? "" : tr("「エディター」を開くと使えます"))}`, () => (old ? shelf.keep(old) : shelf.remove(made.id)));
  };
  /** もらったものを入れる。いつも新しいエフェクトになる。同じ中身のものがもうあれば、増やさずに、それを見せる */
  const takeEffect = ({ effect, keys }: GotEffect, name = effect.name) => {
    const same = sameAs<Effect>([...own, ...SAMPLES], effect);
    const made: Mine = { version: 2, id: newId(), ...effect, name: freeName(name, own.map((x) => x.name)) };
    const { id } = same ?? made;
    if (making) { if (!same) openNew(made); else if (!making.kept || id !== draft?.id) openMake(id, null); }
    else {
      if (same) setView({ folder: null, query: "" });
      else {
        mine.keep(made);
        void mine.flush();
        settle(id);
        if (made.html && toolsIn(made.html.text).length) tools.bring(made);
      }
      setChosen({ id });
      reveal.current = true;
    }
    if (same) return say(tr`同じ中身のものが、もうあります（「${same.name}」）`);
    say(tr`「${made.name}」を入れました。${keysText(keys) || (making ? "" : tr("「中身を変える」で、続きを作れます"))}`, making ? undefined : () => {
      setChosen(null);
      folders.change((f) => F.moveTo(f, id, null));
      mine.remove(id).catch((why: Error) => say(tr`消せませんでした：${why.message}`));
    });
  };
  /** 画像を入れる（ADR 0054）。to があれば、その箱に。無ければ、選んでいる画像の箱か、新しい画像の箱に。作る画面でなければ、画像を出すエフェクトを新しく作る */
  const putPhoto = async (file: File, to?: number) => {
    if (file.size > 50_000_000) return say(tr("画像が大きすぎます（50MB まで）"));
    let url: string;
    try { url = await readPhoto(file); } catch (why) { return say(`「${file.name}」：${(why as Error).message}`); }
    const now = makingNow.current?.h.now, id = to ?? (pickedNow && "node" in pickedNow ? pickedNow.node : undefined), old = now && id !== undefined ? nodeOf(now, id) : undefined, part = { ...named(partOf("box:photo")!, words), values: { [PHOTO]: url } };
    if (old && takesPhoto(old)) {
      editLatest.current((e) => setNode(e, old.id, { values: { ...nodeOf(e, old.id)?.values, [PHOTO]: url } }), tr`${old.id} 画像 ${Date.now()}`);
      return say(tr`「${old.name}」に、画像を入れました`);
    }
    if (!now || now.html) {
      const name = freeName(file.name.replace(/\.[^.]+$/, "").trim().slice(0, 40) || tr("画像"), own.map((e) => e.name)), one = single(part.name, part.code, part.id, "hlsl");
      openNew({ version: 2, id: newId(), name, shot: 0.5, show: { mode: null, seconds: null, out: null }, ...one, nodes: one.nodes.map((n) => (n.id === 1 ? { ...n, values: part.values } : n)) });
      return say(tr`画像を出すエフェクト「${name}」ができました。道具箱の箱をつなぐと、動かしたり、ゆがめたりできます`);
    }
    addBox(part);
    // 画面にまだ何も出ていなければ、つないでおく
    const empty = !liveWires(now).some((w) => w.to === screenOf(now)?.id);
    if (empty) editLatest.current((e) => { const s = screenOf(e), n = e.nodes.findLast(takesPhoto), next = s && n ? connect(e, { from: n.id, out: "out", to: s.id, slot: "picture" }) : e; return typeof next === "string" ? e : next; }, tr`画像をつなぐ ${Date.now()}`);
    say(empty ? tr("画像の箱を置いて、「画面」につなぎました") : tr("画像の箱を置きました。■ から線を引いて、「画面」か、ほかの箱の ■ につないでください"));
  };
  const openFile = async (file: File) => {
    if (isPicture(file)) return putPhoto(file);
    const r = file.size > 50_000_000 ? { problem: tr("ファイルが大きすぎます") } : await file.text().then((t) => unpack(t, file.name)).catch(() => ({ problem: tr("ファイルを読めませんでした") }));
    if ("problem" in r) return say(`「${file.name}」：${r.problem}`);
    if (r.what !== "html" && r.touched) return setTouched(r);
    takeLatest.current(r);
  };
  const takeLatest = useRef(takeIn);
  takeLatest.current = takeIn;
  const dropping = useFileDrop((f) => void openFile(f));
  const askKeyFor = (id: string) => {
    (document.activeElement as HTMLElement | null)?.blur();
    setWait({ for: "key", id });
  };
  const deleteMine = (id: string) => {
    const e = mine.list.find((x) => x.id === id), before = board, home = F.folderOf(folders.all, id)?.id ?? null;
    if (!e) return;
    mine.remove(id).then(() => {
      setChosen(null);
      keep(b.forget(board, id));
      folders.change((f) => F.moveTo(f, id, null));
      say(tr`「${e.name}」を消しました`, () => { mine.keep(e); void mine.flush(); keep(before); folders.change((f) => F.moveTo(f, id, home)); });
    }, (why: Error) => say(tr`消せませんでした：${why.message}`));
  };

  // ───── パネルの中でキーを使うときは、本体に知らせて、エフェクトを出さないようにする ─────
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const look = () => setTyping(!!document.activeElement?.matches("input:not([type=range], [type=color]), select, textarea"));
    const later = () => setTimeout(look);
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", later);
    };
  }, []);
  const busy: Busy = wait?.for === "key" ? "picking" : typing || dialog || asking || exported || film.filming || touched || clash ? "typing" : making || trying.held.length ? "making" : "no";
  useEffect(() => backend.setBusy(busy), [backend, busy]);
  useEffect(() => {
    if (!wait) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setWait(null);
      if (wait.for !== "key" || e.ctrlKey || e.altKey || e.metaKey || e.repeat || !labels.has(e.code)) return;
      e.preventDefault();
      trying.tap(put(e.code, wait.id)); // 割り当てたものが、そのまま画面に出る
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  });

  // 作る画面では、どのキーを叩いても、開いているものが、本物の画面と MONITOR に出る（ADR 0039）
  const pressed = useRef(new Set<string>()), tryId = making && (making.kept ? making.h.now.id : making.from);
  /** 本物の画面と一緒に、MONITOR でも叩くか */
  const alsoMonitor = (e: Mine) =>
    !(e.html && makesSound(e.html.text)) && // 音の出るものを、2か所で同時に鳴らさない
    // もう一度叩くと消えるものは、片方だけが出ているとき、出ているほうに合わせる。両方を叩くと、いつまでも逆になる
    (howOf(e, e.show).mode !== "toggle" || !!monitor.current?.isOn(e.id) === trying.out.includes(tryId!));
  const fire = (code: string) => {
    pressed.current.add(code);
    if (making && draft && (engine.why === "stopped" || alsoMonitor(draft))) monitor.current?.press(code);
    trying.press(tryId ? [tryId] : trying.held, code);
  };
  // 開いているものが替わったら、出してみたものを片付ける。残すと、どのキーでも消せなくなる
  useEffect(() => () => trying.drop(), [tryId]);
  // 出してみたものが画面をおおうと、下が見えない。出ている間は、Esc でいつでも消せる。
  // もう一度叩くまで消えないものなら、Enter や Delete も「叩く」にする（見えないまま、箱が消えたり、ボタンが押されたりしないように）
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.isComposing || notForTap(e)) return;
      const esc = e.key === "Escape";
      if (esc ? !trying.out.length : busy !== "making" || !trying.held.length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (esc) trying.drop(); else fire(e.code);
    };
    addEventListener("keydown", onDown, true);
    return () => removeEventListener("keydown", onDown, true);
  });
  // 画面が替わった直後のキーも、新しい画面のものとして受け取れるように、描き替えと同時に入れ替える
  useLayoutEffect(() => {
    const letGo = (code: string) => { if (pressed.current.delete(code)) { monitor.current?.release(code); trying.release(code); } };
    const onDown = (e: KeyboardEvent) => {
      if (!making || busy !== "making" || e.altKey) return;
      const at = document.activeElement;
      if (e.ctrlKey || e.metaKey) {
        const back = e.code === "KeyZ" && !e.shiftKey, again = e.code === "KeyY" || (e.code === "KeyZ" && e.shiftKey);
        if (back || again) { e.preventDefault(); goBack(back ? undo : redo); }
        return;
      }
      // アプリが選んでおいた箱は、外さない。キーを叩いて遊んでいる人の箱が、急に消えてしまう
      if ((e.code === "Delete" || e.code === "Backspace") && picked && !("node" in picked && picked.auto)) {
        e.preventDefault();
        setPicked(null);
        return editNow((now) => ("wire" in picked ? cut(now, picked.wire) : removeNode(now, picked.node)), "wire" in picked ? "線を外す" : "箱を外す");
      }
      // スライダーは矢印キーで、ボタンはスペースで動かせるように、じゃまをしない
      if (!labels.has(e.code) || (at?.matches("input") && e.code.startsWith("Arrow")) || (at?.matches("button, input") && e.code === "Space")) return;
      e.preventDefault();
      if (!e.repeat) fire(e.code);
    };
    const onUp = (e: KeyboardEvent) => letGo(e.code), onBlur = () => [...pressed.current].forEach(letGo);
    addEventListener("keydown", onDown);
    addEventListener("keyup", onUp);
    addEventListener("blur", onBlur);
    return () => {
      removeEventListener("keydown", onDown);
      removeEventListener("keyup", onUp);
      removeEventListener("blur", onBlur);
    };
  });

  const makeThumbs = useCallback(async () => {
    // 触るものの絵は、200コマほど計算するので、最後に作る。CPU だけで描く PC では、叩いたエフェクトや、作る画面の絵と取り合って、どちらも進まなくなるので、画面から消えて、作る画面を閉じるのを待つ
    const all = [...SAMPLES, ...start.effects], wait = noGpu();
    for (const e of all.filter((e) => !touchable(e))) await makeThumb(e);
    for (const e of all.filter(touchable)) {
      while (wait && (playing.current || makingNow.current)) await new Promise((ok) => setTimeout(ok, 300));
      await makeThumb(e);
    }
  }, [makeThumb, start.effects]);

  const pickKey = (code: string) => {
    if (wait?.for === "key") return void put(code, wait.id);
    setWait(null);
    setChosen({ code });
  };
  /** キーに入っているものを、全部外す */
  const clearKey = (code: string) => {
    const ids = b.effectsOn(board, code);
    if (ids.length) keepWithUndo(b.assign(board, code, []), tr`「${name(code)}」のキーから、${ids.length > 1 ? tr`重ねた${ids.length}つを全部` : tr`「${effectOf(ids[0]!)?.name}」を`}外しました`);
  };
  // パネルでは、選んでいるキーを、Delete か Backspace で空にする
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if ((e.code !== "Delete" && e.code !== "Backspace") || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (making || wait || busy !== "no" || !chosen || !("code" in chosen) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      clearKey(chosen.code);
    };
    addEventListener("keydown", onDown);
    return () => removeEventListener("keydown", onDown);
  });
  const pickEffect = (id: string) => {
    if (wait?.for === "effect") return void put(wait.code, id, wait.swap);
    setWait(null);
    setChosen({ id });
  };
  const shown = draft ? [draft.id] : !chosen ? [] : "id" in chosen ? [chosen.id] : b.effectsOn(board, chosen.code);
  const seen = effects.filter((e) => shown.includes(e.id)), hearing = useHearing(backend, monitor, settings, seen, !!draft, dialog), camera = useCamera(monitor, settings, seen, !!draft, dialog);
  heardSound.current = hearing.hear;
  const saveSettings = (s: Settings) => {
    setSettings(s);
    setSoundTrouble(null);
    backend.setSettings(s).catch((e: Error) => say(tr`保存できませんでした：${e.message}`));
  };

  const card = (e: Effect, where?: string, note?: string) => {
    const keys = b.keysOf(board, e.id, ORDER).map((c) => labels.get(c) ?? c);
    return (
      <div key={e.id} className={chosen && "id" in chosen && chosen.id === e.id ? "card chosen" : "card"} draggable onClick={() => pickEffect(e.id)} onDoubleClick={() => openByClick(e.id, null)}
        onDragStart={(ev) => { if (ev.currentTarget.querySelector("input")) return ev.preventDefault(); ev.dataTransfer.setData("text/x-effect", e.id); if (isMine(e)) ev.dataTransfer.setData(MINE_DATA, e.id); }}>
        <button className="face" aria-label={e.name} title={tr("2回続けてクリックすると、エディターで開きます")} style={{ backgroundImage: thumbs.has(e.id) ? `url(${thumbs.get(e.id)})` : undefined }}>
          {where && <span className="where">{where}</span>}
          {keys.length > 0 && <span className="keys">{keys.slice(0, 5).join(" ")}{keys.length > 5 && " …"}</span>}
        </button>
        <Name name={e.name} onName={isMine(e) ? (n) => rename(e.id, n) : undefined} />
        {note && <small>{note}</small>}
      </div>
    );
  };
  const { past = [], future = [] } = making?.h ?? {};
  const look = useMemo(() => draft && (draft.html ? JSON.stringify(draft.html) : lookOf(draft)) + JSON.stringify(draft.show), [draft]);
  // 「戻す」などで無くなった箱や線は、選んでいないことにする
  const box = draft && picked && "node" in picked ? nodeOf(draft, picked.node) : undefined;
  const troublesOf = (n?: Node) => troubles.filter((t) => t.box === n?.id);
  /** 生成AI に頼める箱。箱が1つだけなら、選んでいなくても、その箱 */
  const askable = lone ?? (box?.kind === "screen" ? undefined : box);
  /** 自分の箱をしまえる所（道具箱と、別の枠に出した「わたしの箱」）に付ける印 */
  const land = landing(), shelfPane = { "data-shelf": "", className: land ? `pane landing ${land.how}` : "pane", "data-sign": land ? land.sign : undefined };
  const pickedNow: Picked = draft && picked && (box || ("wire" in picked && liveWires(draft).some((w) => sameWire(w, picked.wire)))) ? picked : null;

  return (
    <EffectOf value={effectOf}><Lab value={lab}><Prefs value={{ settings, save: saveSettings, sound: hearing.now, mics: backend.microphones, camera, trouble: soundTrouble }}>
    <div className={`panel${making ? " making" : ""}${dropping ? " dropping" : ""}`}>
      <Header backend={backend} engine={engine} full={settings.fullScreen} toggleKey={settings.toggleKey} making={isMaking} next={making ? "" : effectOf(nextMake().id)?.name ?? ""} onJump={jump} onSettings={() => setDialog(true)} />
      {making && draft ? (
        <MakeBar key={"bar " + draft.id} name={draft.name} untouched={!making.kept} saving={mine.saving} stopped={engine.why === "stopped"}
          onName={(n) => editNow((now) => ({ ...now, name: freeName(n, own.filter((e) => e.id !== draft.id).map((e) => e.name)) }), "名前")}
          onUndo={past.length ? () => goBack(undo) : undefined} onRedo={future.length ? () => goBack(redo) : undefined}
          onAskAi={() => ask(lone ? "box" : "all")} onlyHtml={isHtml} onResetLayout={dock.reset}
          onTry={() => trying.tap([tryId!])} onHtml={() => exportHtml(making.kept ? draft.id : making.from)} onFrames={() => exportFrames(making.kept ? draft.id : making.from)} onUnity={() => void exportUnity(making.kept ? draft.id : making.from)} onSky={() => void exportUnity(making.kept ? draft.id : making.from, "ask")} onAskKey={() => goHome(true)} />
      ) : <Fragment>
      <section className="band" aria-label={tr("セット")}>
        <SetBar board={board} onGo={(i) => { setWait(null); setChosen(null); keep(b.goSet(board, i)); }} onAdd={() => { setWait(null); setChosen(null); keep(b.addSet(board)); }}
          onRename={(n) => keep(b.rename(board, n))} onClear={() => keepWithUndo(b.clearKeys(board), tr`「${b.setNow(board).name}」のキーを、全部外しました`)}
          onDrop={() => { setChosen(null); keepWithUndo(b.dropSet(board), tr`「${b.setNow(board).name}」を消しました`); }} />
      </section>
      <section className="desk">
        <p className={wait ? "say wait" : "say"} role="status">
          {!wait && <>{tr`絵の付いたキーを叩くと、画面に出ます。エフェクトをキーに引っぱると割り当てられ、同じキーに置くほど重なります。${tr(HOW_TO_HIDE[settings.toggleKey])}`}</>}
          {wait?.for === "key" && <>{tr`「${effectOf(wait.id)?.name}」を出したいキーを、押してください（下のキーをクリックしても OK）`}</>}
          {wait?.for === "effect" && <>{tr`「${name(wait.code)}」のキーに`}{wait.swap ? tr("入れる") : tr("重ねる")}{tr("エフェクトを、下の一覧から選んでください")}</>}
          {wait && <button className="small" onClick={() => setWait(null)}>{tr("やめる")}</button>}
        </p>
        <Keyboard board={board} labels={labels} thumbs={thumbs} lit={lit} chosen={chosen && "code" in chosen ? chosen.code : null} stopped={engine.why === "stopped"}
          onPick={pickKey} onClear={wait ? undefined : clearKey} onOpen={(code) => openByClick(b.layersOn(board, code)[0], code)} onDropEffect={(code, id) => void put(code, id)} onDropKey={(from, to) => { setWait(null); setChosen({ code: to }); keep(b.swap(board, from, to)); }} />
      </section>
      <main ref={list} className="list" aria-label={tr("エフェクト")} onScroll={(e) => { listTop.current = e.currentTarget.scrollTop; }}>
        <Library own={own} folders={folders.all} view={view} onView={setView} card={card} onNew={() => openNew()} onAskAi={() => ask("all")} onFile={(f) => void openFile(f)}
          onAdd={addFolder} onRename={(id, n) => folders.change((f) => F.renameFolder(f, id, n))} onDrop={dropFolder} onMove={moveEffect} onPlace={placeFolder} />
      </main>
      </Fragment>}
      {draft && <Fragment>
        {dock.frame}
        {dock.shown("tools") && <div {...shelfPane} style={dock.style("tools")}><Toolbox onAskAi={askNew} mine={shelf.list} onAdd={addBox} onKeep={shelf.keep} onRemove={dropBox} onGive={exportBox}
          mineSeen={dock.kinds.includes("mine") && dock.shown(kindPane("mine"))} onApart={dock.openKind} onGrab={dock.grabKind} /></div>}
        {dock.kinds.map((c) => dock.shown(kindPane(c)) && <div key={c} {...(c === "mine" ? shelfPane : { className: "pane" })} style={dock.style(kindPane(c))}><KindPane kind={c} mine={shelf.list} onAdd={addBox} onKeep={shelf.keep} onRemove={dropBox} onGive={exportBox} /></div>)}
        {dock.shown("nodes") && <div className="pane" style={dock.style("nodes")}>
          <Nodes key={draft.id} effect={draft} picked={pickedNow} views={views.current} troubles={troubles} mine={shelf.list} onKeep={shelf.keep} onPick={setPicked} onCarry={carry} onShelve={shelve} onChange={(next, mark) => editNow(() => next, mark)} onSay={say} /></div>}
        {dock.shown("wiring") && <div className="pane" style={dock.style("wiring")}>
          <Script key={draft.id} effect={draft} picked={pickedNow} drafts={drafts.current} troubles={troubles} onPick={setPicked} onChange={(next, mark) => editNow(() => next, mark)} onSay={say} /></div>}
        {dock.shown("code") && <div className="pane boxcode" style={dock.style("code")}>
          {isHtml ? <HtmlCode key={draft.id} effect={draft} notes={notes.get(draft.id) ?? []} onText={(text) => setHtml(text, "HTML")} /> : <BoxCode node={box} material={!!box && box === lone && isMaterial(box)} troubles={troublesOf(box)} onAskAi={() => ask("box")} onCopy={(text, then) => void copyText(text).then((ok) => say(ok ? then : tr("コピーできませんでした")))}
            onCode={(id, code, mark, kind) => editNow((now) => (nodeOf(now, id) ? setCode(now, id, code, kind) : now), `${id} ${mark}`)} />}</div>}
      </Fragment>}
      <aside className="side">
        <Monitor ref={monitor} page={backend.boxes} pages={backend.pages} onNote={hearNote} effects={effects} shown={shown} nudge={look ?? null} onLab={lab.tell} onReady={makeThumbs} loop={!!draft && !(draft.html && makesSound(draft.html.text))} place={draft && { ...dock.style("monitor"), visibility: dock.shown("monitor") ? undefined : "hidden" }} />
        {draft ? dock.shown("values") && <div className="pane values" style={dock.style("values")}>
          {isHtml ? <HtmlPanel effect={draft} notes={notes.get(draft.id) ?? []} taking={tools.taking === draft.id} onEdit={editNow} onTakeTools={() => tools.bring(draft)} /> : <>
          {troubles.filter((t) => !t.box).map((t, i) => <p key={i} className="trouble">{t.text}</p>)}
          <div className="others">{draft.nodes.filter((n) => n.id !== box?.id && troubles.some((t) => t.box === n.id)).map((n) => (
            <p key={n.id} className="trouble other"><span>{tr`箱「${n.name}」が、うまく動いていません`}</span><button className="small" onClick={() => { setPicked({ node: n.id }); dock.show("code"); }}>{tr("直し方を見る")}</button></p>
          ))}</div>
          {!box ? <Hints /> : box.kind === "screen" ? <ShowPanel effect={draft} onEdit={editNow} /> : <BoxPanel effect={draft} node={box} shelf={shelf.list} onKeep={(old) => keepBox(box, old)} onGive={exportBox} onPhoto={(id, f) => void putPhoto(f, id)} onEdit={editNow} onPick={(id) => setPicked({ node: id })} />}</>}
        </div> : <Detail board={board} thumbs={thumbs} chosen={chosen} name={name} stopped={engine.why === "stopped"} onTry={trying.tap}
          onAskKey={askKeyFor} onMake={openMake} onExport={exportHtml} onFrames={exportFrames} onUnity={(id) => void exportUnity(id)} onSky={(id) => void exportUnity(id, "ask")} onRename={rename} onDelete={deleteMine} onCopy={duplicate} folders={folders.all} onMove={moveEffect}
          onAskEffect={(code, swap) => setWait({ for: "effect", code, swap })}
          onOrder={(code, ids) => keepWithUndo(b.setLayers(board, code, ids), tr`「${effectOf(ids[0]!)?.name}」が一番手前になりました`)}
          onRemove={(code, id) => keepWithUndo(b.assign(board, code, b.effectsOn(board, code).filter((x) => x !== id)), tr`「${name(code)}」から「${effectOf(id)?.name}」を外しました`)} />}
      </aside>
      {dialog && <SettingsDialog backend={backend} version={start.version} onFail={say} settings={settings} onSave={saveSettings} onClose={() => setDialog(false)}
        onReset={async () => { keepWithUndo(await backend.firstBoard(), tr("割り当てを、最初に戻しました")); setChosen(null); setDialog(false); }} />}
      {asking === "new" && <AskBox onCheck={checkCode} onUse={useNewBox} onClose={() => setAsking(null)} />}
      {asking && asking !== "new" && <AskAi now={draft} wrong={draft?.html ? (notes.get(draft.id) ?? []).filter((n) => n.is !== "blocked").map((n) => `${n.line ? tr`${n.line}行目：` : ""}${n.is === "missing" ? tr("読めなかったファイル ") : ""}${n.text}`) : undefined} onUseHtml={useHtml} box={askable} only={asking === "box"} alone={!!lone} troubles={troublesOf(askable)} shelf={shelf.list} effects={effects} onUse={useDraft} onUseBox={useBox} onCheck={checkCode} onUseMaterial={useMaterial} onClose={() => setAsking(null)} />}
      {exported && <ExportedDialog key={exported.made.file} made={exported.made} box={!!exported.out.box} html={!!exported.out.effect.html} secrets={exported.secrets} onClose={() => setExported(null)}
        onOpen={(how) => void backend.openExported(how).catch((e: Error) => { setExported(null); say(e.message); })} onKeep={(s) => void giveOut(exported.out, new Set([...exported.kept, s.text]), true)} />}
      {film.filming && <FilmDialog f={film.filming} onCancel={film.cancel} onClose={film.close}
        onOpen={(how) => void backend.openExported(how).catch((e: Error) => { film.close(); say(e.message); })} />}
      {skying && <SkyDialog key={skying.id} page={backend.boxes} effect={skying} onExport={(sky) => void exportUnity(skying.id, sky)} onClose={() => setSkying(null)} />}
      {unity && <UnityDialog key={"made" in unity ? unity.made.file : unity.id} s={unity} onClose={() => setUnity(null)} onFrames={() => exportFrames(unity.id)}
        onOpen={(how) => void backend.openExported(how).catch((e: Error) => { setUnity(null); say(e.message); })} />}
      {touched && <TouchedDialog name={touched.what === "box" ? touched.box.name : touched.effect.name} box={touched.what === "box"} onTake={() => takeIn(touched)} onPlain={() => { if (touched.what === "effect") takeIn(touched.plain); }} onClose={() => setTouched(null)} />}
      {clash && <SameNameDialog name={clash.old.name} given={clash.given} onReplace={() => { setClash(null); clash.put(clash.old); }} onBoth={() => { setClash(null); clash.put(); }} onClose={() => setClash(null)} />}
      <Toast note={note} onClose={() => setNote(null)} />
      <Tips />
    </div>
    </Prefs></Lab></EffectOf>
  );
}

export const HOW_TO_HIDE: Record<Settings["toggleKey"], string> = {
  ctrl: "Ctrl を2回続けて押すと、この画面を出し入れできます。",
  rightCtrl: "右の Ctrl を2回続けて押すと、この画面を出し入れできます。",
  ctrlAltSpace: "Ctrl+Alt+スペースで、この画面を出し入れできます。",
  none: "",
};
