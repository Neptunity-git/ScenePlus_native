// 生成AI に頼む画面（ADR 0021・0034 判断8）。アプリからは AI につながない。頼む文をコピーして、答えを貼ってもらう。
import { useEffect, useMemo, useRef, useState } from "react";
import type { Effect } from "../engine/effect";
import { boxOf, nodeOf, single, type Kind, type Node } from "../engine/graph";
import type { Mended, Trouble } from "../engine/shader";
import type { Mine, MyBox } from "./backend";
import { copyText } from "./copy";
import { askAgainText, askBoxText, askText, lostWires, readBox, readDraft, type Draft } from "./draft";
import { setCode } from "./edit";
import { askChangeText, askNewText, isMaterial, materialOf, readMaterial, type Material } from "./material";
import { forAi } from "./shelf";

type Props = {
  /** いま開いているもの。あれば、それを変えてもらう */
  now?: Mine;
  /** 選んでいる箱。あれば、その箱だけを頼むことも選べる。only なら、初めからそちら */
  box?: Node;
  only: boolean;
  /** 簡単な画面から開いた。素材なら、素材1つ用の短い文で頼む */
  simple: boolean;
  troubles: Trouble[];
  /** 道具箱の、自分の箱。★ の付いたものを、生成AI に教える */
  shelf: MyBox[];
  /** 新しい素材の土台に選べるもの（素材でないものは、ここで除く） */
  effects: Effect[];
  /** 中身を入れ終えるまで待てるように、Promise を返す。それまで、この画面は開いたまま */
  onUse: (d: Draft) => Promise<void>;
  onUseBox: (id: number, code: string, kind: Kind) => Promise<void>;
  /** 答えの素材を、入れる前に組み立ててみる */
  onCheck: (code: string) => Promise<Mended | null>;
  /** 新しい素材にする。id があれば、その箱の素材を入れ替える */
  onUseMaterial: (m: Material, id?: number) => Promise<void>;
  onClose: () => void;
};
export function AskAi({ now, box: picked, only, simple, troubles, shelf, effects, onUse, onUseBox, onCheck, onUseMaterial, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), [want, setWant] = useState(""), [copied, setCopied] = useState<boolean | null>(null), [answer, setAnswer] = useState(""), [again, setAgain] = useState<boolean | null>(null);
  /** 1つだけを頼む：素材1つか、選んでいる箱だけ。新しく作るときは、素材1つから始まる */
  const [one, setOne] = useState(only || !now), [from, setFrom] = useState(""), [busy, setBusy] = useState(false);
  const material = one && (!now || (simple && !!picked && isMaterial(picked))), box = now && one && !material ? picked : undefined;
  const bases = useMemo(() => effects.flatMap((e) => { const node = materialOf(e); return node ? [{ id: e.id, name: e.name, node }] : []; }), [effects]), base = bases.find((b) => b.id === from);
  const mine = useMemo(() => forAi(shelf), [shelf]), read = useMemo(() => (answer.trim() && !one ? readDraft(answer, mine) : null), [answer, one, mine]);
  const got = useMemo(() => (answer.trim() && material ? readMaterial(answer, now ? picked!.code : base?.node.code) : null), [answer, material, base]);
  /** 組み立ててみた結果。まちがいがあれば、入れる前に、この画面で直してもらえる */
  const [tested, setTested] = useState<Mended | null>(null);
  useEffect(() => {
    let gone = false;
    setTested(null);
    if (got && !got.problem) void onCheck(got.code).then((m) => { if (!gone) setTested(m); });
    return () => { gone = true; };
  }, [got, onCheck]);
  const wrong = got ? tested?.troubles ?? [] : [];
  const part = useMemo(() => {
    const got = answer.trim() && box && now ? readBox(answer, box.name) : null;
    if (!got) return null;
    const next = setCode(now!, box!.id, got.code, got.kind), { problem } = boxOf(nodeOf(next, box!.id)!);
    return { ...got, notes: [...(problem ? [problem] : []), ...lostWires(now!, next)] };
  }, [answer, box, now]);
  useEffect(() => { dialog.current!.showModal(); }, []);
  const request = () => (material ? (now ? askChangeText(want, picked!, troubles) : askNewText(want, base?.node)) : box ? askBoxText(want, now!, box, troubles) : askText(want, now, mine));
  const copy = async () => setCopied(await copyText(request(), dialog.current!));
  const pick = (one: boolean) => { setOne(one); setCopied(null); };
  const use = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } finally { setBusy(false); } };
  const notes = got ? [...(got.problem ? [got.problem] : []), ...wrong.map((t) => t.text)] : (box ? part : read)?.notes ?? [];
  const fixMaterial = async () => setAgain(await copyText(askChangeText("", { ...single("", tested!.code, "", "hlsl").nodes[0]! }, wrong), dialog.current!));
  const example = material ? (now ? "例：もっとゆっくり流して、夕焼けの色にしたい" : base ? "例：冬の夜の、凍った湖にしたい" : "例：ひえた黒い岩のすき間から、赤く光る溶岩")
    : box ? "例：もっと大きくして、最後にぱっと散るようにしたい" : now ? "例：もっとゆっくりにして、色を夕焼けみたいにしたい" : "例：叩くとハートがはじけて、ゆっくり落ちていく";
  const title = !now ? "AI に作ってもらう" : material ? `素材「${now.name}」を、AI に変えてもらう` : box ? `箱「${box.name}」だけを、AI に変えてもらう` : `「${now.name}」を、AI に変えてもらう`;
  const extra = material ? "素材の書き方の説明" : `エフェクトの書き方の説明書${!box && mine.length ? `と、★ を付けた自分の箱（${mine.length}つ）の使い方` : ""}`;
  return (
    <dialog ref={dialog} className="ask" aria-label="AI に頼む" onClose={onClose}>
      <h1>{title}</h1>
      {!now && <div className="pages" role="group" aria-label="作ってもらうもの">
        <button className="small" aria-pressed={one} onClick={() => pick(true)}>素材1つ</button>
        <button className="small" aria-pressed={!one} onClick={() => pick(false)}>箱を組み合わせた作品</button>
      </div>}
      {now && picked && <div className="pages" role="group" aria-label="変えてもらう所">
        <button className="small" aria-pressed={one} onClick={() => pick(true)}>{simple && isMaterial(picked) ? "この素材だけ" : `箱「${picked.name}」だけ`}</button>
        <button className="small" aria-pressed={!one} onClick={() => pick(false)}>{simple ? "ほかの箱も足してもらう" : "エフェクト全部"}</button>
      </div>}
      {material && !now && <label className="base"><b>作り方</b>
        <select value={from} onChange={(e) => { setFrom(e.target.value); setCopied(null); }}>
          <option value="">一から作る</option>
          {bases.map((b) => <option key={b.id} value={b.id}>「{b.name}」を土台に、作り変える</option>)}
        </select></label>}
      <label><b>1. {now ? "変えたいところ" : material ? "ほしい素材" : "作りたいもの"}を書く</b>
        <textarea rows={3} value={want} placeholder={(box || (material && now)) && troubles.length ? "うまく動かないところは、書かなくても伝わります" : example} onChange={(e) => { setWant(e.target.value); setCopied(null); }} /></label>
      <div className="step"><b>2. 頼む文をコピーして、いつもの生成AI に貼って送る</b>
        <button className="yellow" onClick={() => void copy()}>頼む文をコピー</button>
        <span role="status">{copied === null ? `書いたことに、${extra}が付きます` : copied ? "コピーしました。ブラウザで、ChatGPT・Claude・Gemini などに貼ってください" : "コピーできませんでした"}</span></div>
      <label><b>3. 返ってきた答えを、まるごと貼る</b>
        <textarea rows={6} value={answer} spellCheck={false} placeholder="ここを押して、Ctrl+V" onChange={(e) => { setAnswer(e.target.value); setAgain(null); }} /></label>
      <div className="found" role="status">
        {got && <p>{now ? "新しいコード" : `素材「${got.name}」`}が読めました（つまみ {got.knobs}つ）。{notes.length > 0 && "ただし、うまく動かないところがあります："}</p>}
        {read && <p>箱 {read.graph.nodes.length - 1}つ・線 {read.graph.wires.length}本 が読めました。{read.notes.length > 0 && "次のところが気になります。このまま始めて自分で直すことも、AI に直してもらうこともできます。"}</p>}
        {part && <p>箱「{box!.name}」の新しいコードが読めました（{part.code.split("\n").length}行）。ほかの箱は、そのままです。{part.notes.length > 0 && "ただし："}</p>}
        {notes.length > 0 && <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {read && read.notes.length > 0 && <div className="step">
          <button className="small" onClick={async () => setAgain(await copyText(askAgainText(want, answer, read.notes, mine), dialog.current!))}>AI に直してもらう文をコピー</button>
          <span>{again === null ? "" : again ? "コピーしました。生成AI に貼って送り、新しい答えを、上の 3 に貼り直してください" : "コピーできませんでした"}</span></div>}
        {wrong.length > 0 && <div className="step">
          <button className="small" onClick={() => void fixMaterial()}>AI に直してもらう文をコピー</button>
          <span>{again === null ? "" : again ? "コピーしました。生成AI に貼って送り、新しい答えを、上の 3 に貼り直してください" : "コピーできませんでした"}</span></div>}
        {!got && !read && !part && answer.trim() && <p className="trouble">{material ? "素材1つ分のコードが見つかりません。" : box ? `箱「${box.name}」のコードが見つかりません。` : "箱のコードが見つかりません。"}AI の答えを、まるごとコピーしてください。</p>}
      </div>
      <div className="row"><button onClick={() => dialog.current!.close()}>やめる</button><span className="space" />
        {material ? <button className="yellow" disabled={!got || busy} onClick={() => void use(() => onUseMaterial(got!, now && picked!.id))}>{now ? "この答えで、素材を変える" : "この素材を使う"}</button>
          : box ? <button className="yellow" disabled={!part || busy} onClick={() => void use(() => onUseBox(box.id, part!.code, part!.kind))}>この答えで、箱を変える</button>
          : <button className="yellow" disabled={!read || busy} onClick={() => void use(() => onUse(read!))}>{now ? "この答えで、いまのものを変える" : "この下書きで始める"}</button>}</div>
    </dialog>
  );
}
