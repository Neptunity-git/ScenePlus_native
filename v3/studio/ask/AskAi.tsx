// 生成AI に頼む画面（ADR 0021・0034 判断8）。アプリからは AI につながない。頼む文をコピーして、答えを貼ってもらう。
import { useEffect, useMemo, useRef, useState } from "react";
import type { Effect } from "../../engine/effect";
import { boxOf, nodeOf, single, type Kind, type Node } from "../../engine/graph";
import type { Mended, Trouble } from "../../engine/shader";
import { CopyStep, FixStep, useTested } from "./AskParts";
import type { Mine, MyBox } from "../backend";
import { askAgainText, askBoxText, askText, lostWires, readBox, readDraft, type Draft } from "./draft";
import { setCode } from "../editor/edit";
import { askChangeHtml, askNewHtml, isCut, readHtml } from "./html";
import { askChangeText, askNewText, isMaterial, materialOf, readMaterial, scenesTold, type Material } from "./material";
import { forAi } from "../editor/shelf";
import { tr } from "../common/tr";

type Props = {
  /** いま開いているもの。あれば、それを変えてもらう */
  now?: Mine;
  /** 選んでいる箱。あれば、その箱だけを頼むことも選べる。only なら、初めからそちら */
  box?: Node;
  only: boolean;
  /** 作品が、その箱1つだけ。素材なら、素材1つ用の短い文で頼む */
  alone: boolean;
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
  /** HTML をまるごとエフェクトにする。開いているものが HTML なら、それを変える */
  onUseHtml: (h: { name: string; text: string }) => Promise<void>;
  /** 開いている HTML で起きた、まちがい */
  wrong?: string[];
  onClose: () => void;
};
export function AskAi({ now, box: picked, only, alone, troubles, shelf, effects, onUse, onUseBox, onCheck, onUseMaterial, onUseHtml, wrong: pageWrong = [], onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), [want, setWant] = useState(""), [answer, setAnswer] = useState("");
  /** 1つだけを頼む：素材1つか、選んでいる箱だけ。新しく作るときは、素材1つから始まる */
  const [one, setOneNow] = useState(!now?.html && (only || !now)), [html, setIsHtml] = useState(!!now?.html), [from, setFrom] = useState(""), [busy, setBusy] = useState(false);
  const setOne = (o: boolean, h = false) => { setOneNow(o); setIsHtml(h); };
  const material = one && (!now || (alone && !!picked && isMaterial(picked))), box = now && one && !material ? picked : undefined;
  const bases = useMemo(() => effects.flatMap((e) => { const node = materialOf(e); return node ? [{ id: e.id, name: e.name, node }] : []; }), [effects]), base = bases.find((b) => b.id === from);
  const mine = useMemo(() => forAi(shelf), [shelf]), read = useMemo(() => (answer.trim() && !one && !html ? readDraft(answer, mine, now?.nodes) : null), [answer, one, html, mine, now]);
  const page = useMemo(() => (html && answer.trim() ? readHtml(answer) : null), [html, answer]), cutOff = !!page && isCut(page.text);
  const got = useMemo(() => (answer.trim() && material ? readMaterial(answer, now ? picked!.code : base?.node.code) : null), [answer, material, base]);
  /** 組み立ててみた結果。まちがいがあれば、入れる前に、この画面で直してもらえる */
  const tested = useTested(got && !got.problem ? got.code : null, onCheck);
  const wrong = got ? tested?.troubles ?? [] : [];
  const part = useMemo(() => {
    const got = answer.trim() && box && now ? readBox(answer, box.name, box.code) : null;
    if (!got) return null;
    const next = setCode(now!, box!.id, got.code, got.kind), { problem } = boxOf(nodeOf(next, box!.id)!);
    return { ...got, notes: [...(problem ? [problem] : []), ...lostWires(now!, next)] };
  }, [answer, box, now]);
  useEffect(() => { dialog.current!.showModal(); }, []);
  const request = () => (html ? (now ? askChangeHtml(want, now, pageWrong) : askNewHtml(want)) : material ? (now ? askChangeText(want, picked!, troubles) : askNewText(want, base?.node)) : box ? askBoxText(want, now!, box, troubles) : askText(want, now, mine));
  const use = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } finally { setBusy(false); } };
  const notes = got ? [...(got.problem ? [got.problem] : []), ...wrong.map((t) => t.text)] : (box ? part : read)?.notes ?? [];
  const example = html ? (now ? tr("例：もっとゆっくりにして、最後にぱっと散るようにしたい") : tr("例：叩くと、画面の下から3Dの立方体がたくさん飛び出して、くるくる回りながら落ちていく")) : material ? (now ? tr("例：もっとゆっくり流して、夕焼けの色にしたい") : base ? tr("例：冬の夜の、凍った湖にしたい") : tr("例：ひえた黒い岩のすき間から、赤く光る溶岩"))
    : box ? tr("例：もっと大きくして、最後にぱっと散るようにしたい") : now ? tr("例：もっとゆっくりにして、色を夕焼けみたいにしたい") : tr("例：叩くとハートがはじけて、ゆっくり落ちていく");
  const title = !now ? tr("AI に作ってもらう") : html ? tr`「${now.name}」を、AI に変えてもらう` : material ? tr`素材「${now.name}」を、AI に変えてもらう` : box ? tr`箱「${box.name}」だけを、AI に変えてもらう` : tr`「${now.name}」を、AI に変えてもらう`;
  /** 頼む文に入る、場面を描く道具の組。書いたことに合わせて変わる */
  const told = material ? scenesTold(want, now ? picked : base?.node) : [];
  const extra = html ? tr`HTML の書き方の説明${now ? tr("と、いまの HTML") : ""}` : material ? tr`素材の書き方の説明${told.length ? tr`と、場面を描く道具（${told.join("・")}${want.trim() ? "" : tr("。上に書いたことに合わせて変わります")}）の使い方` : ""}` : tr`エフェクトの書き方の説明書${!box && mine.length ? tr`と、★ を付けた自分の箱（${mine.length}つ）の使い方` : ""}`;
  return (
    <dialog ref={dialog} className="ask" aria-label={tr("AI に頼む")} onClose={onClose}>
      <h1>{title}</h1>
      {!now && <div className="pages" role="group" aria-label={tr("作ってもらうもの")}>
        <button className="small" aria-pressed={one} onClick={() => setOne(true)}>{tr("素材1つ")}</button>
        <button className="small" aria-pressed={!one && !html} onClick={() => setOne(false)}>{tr("箱を組み合わせた作品")}</button>
        <button className="small" aria-pressed={html} onClick={() => setOne(false, true)}>{tr("HTML をまるごと")}</button>
      </div>}
      {!now && html && <p className="about">{tr("文字・立体（three.js）・小さなゲームのように、箱では作りにくいものに向いています。まえに AI に作ってもらった HTML や、ネットで見つけた HTML を、下の 3 に貼るだけでも使えます。箱に分けることと、画像・Unity への書き出しは、できません。")}</p>}
      {now && picked && <div className="pages" role="group" aria-label={tr("変えてもらう所")}>
        <button className="small" aria-pressed={one} onClick={() => setOne(true)}>{alone && isMaterial(picked) ? tr("この素材だけ") : tr`箱「${picked.name}」だけ`}</button>
        <button className="small" aria-pressed={!one} onClick={() => setOne(false)}>{alone ? tr("ほかの箱も足してもらう") : tr("エフェクト全部")}</button>
      </div>}
      {material && !now && <label className="base"><b>{tr("作り方")}</b>
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">{tr("一から作る")}</option>
          {bases.map((b) => <option key={b.id} value={b.id}>{tr`「${b.name}」を土台に、作り変える`}</option>)}
        </select></label>}
      <label><b>1. {now ? tr("変えたいところ") : material ? tr("ほしい素材") : tr("作りたいもの")}{tr("を書く")}</b>
        <textarea rows={3} value={want} placeholder={((box || (material && now)) && troubles.length) || (html && pageWrong.length) ? tr("うまく動かないところは、書かなくても伝わります") : example} onChange={(e) => setWant(e.target.value)} /></label>
      <CopyStep key={[want, one, html, from].join("\n")} text={request} extra={extra} />
      <label><b>{tr("3. 返ってきた答えを、まるごと貼る")}</b>
        <textarea rows={6} value={answer} spellCheck={false} placeholder={tr("ここを押して、Ctrl+V")} onChange={(e) => setAnswer(e.target.value)} /></label>
      <div className="found" role="status">
        {page && <p>{page.name ? tr`「${page.name}」が` : tr("HTML が")}{tr("読めました（")}{page.text.split("\n").length}{tr("行）。")}{cutOff && <b className="trouble">{tr("最後まで届いていないようです。AI に「続きを書いて」ではなく「省略せずに、もう一度全部書いて」と頼んでください。")}</b>}</p>}
        {got && <p>{now ? tr("新しいコード") : tr`素材「${got.name}」`}{tr`が読めました（つまみ ${got.knobs}つ）。`}{notes.length > 0 && tr("ただし、うまく動かないところがあります：")}</p>}
        {read && <p>{tr("箱 ")}{read.graph.nodes.length - 1}{tr`つ・線 ${read.graph.wires.length}本 が読めました。`}{read.notes.length > 0 && tr("次のところが気になります。このまま始めて自分で直すことも、AI に直してもらうこともできます。")}</p>}
        {part && <p>{tr`箱「${box!.name}」の新しいコードが読めました（`}{part.code.split("\n").length}{tr("行）。ほかの箱は、そのままです。")}{part.notes.length > 0 && tr("ただし：")}</p>}
        {notes.length > 0 && <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {read && read.notes.length > 0 && <FixStep key={answer} text={() => askAgainText(want, answer, [...read.mended, ...read.notes], mine)} />}
        {read && read.mended.length > 0 && <p>{tr("次のところは、アプリが直しました（そのまま始められます）。")}</p>}
        {read && read.mended.length > 0 && <ul>{read.mended.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {wrong.length > 0 && <FixStep key={answer} text={() => askChangeText("", single("", tested!.code, "", "hlsl").nodes[0]!, wrong)} />}
        {!got && !read && !part && !page && answer.trim() && <p className="trouble">{html ? tr("HTML が見つかりません。") : material ? tr("素材1つ分のコードが見つかりません。") : box ? tr`箱「${box.name}」のコードが見つかりません。` : tr("箱のコードが見つかりません。")}{tr("AI の答えを、まるごとコピーしてください。")}</p>}
      </div>
      <div className="row"><button onClick={() => dialog.current!.close()}>{tr("やめる")}</button><span className="space" />
        {html ? <button className="yellow" disabled={!page || busy} onClick={() => void use(() => onUseHtml(page!))}>{now ? tr("この答えで、いまのものを変える") : tr("この HTML を使う")}</button>
          : material ? <button className="yellow" disabled={!got || busy} onClick={() => void use(() => onUseMaterial(got!, now && picked!.id))}>{now ? tr("この答えで、素材を変える") : tr("この素材を使う")}</button>
          : box ? <button className="yellow" disabled={!part || busy} onClick={() => void use(() => onUseBox(box.id, part!.code, part!.kind))}>{tr("この答えで、箱を変える")}</button>
          : <button className="yellow" disabled={!read || busy} onClick={() => void use(() => onUse(read!))}>{now ? tr("この答えで、いまのものを変える") : tr("この下書きで始める")}</button>}</div>
    </dialog>
  );
}
