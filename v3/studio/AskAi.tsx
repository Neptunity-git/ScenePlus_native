// 生成AI に頼む画面（ADR 0021）。アプリからは AI につながない。頼む文をコピーして、答えを貼ってもらう。
import { useEffect, useMemo, useRef, useState } from "react";
import { boxOf, nodeOf, type Kind, type Node } from "../engine/graph";
import type { Trouble } from "../engine/shader";
import type { Mine, MyBox } from "./backend";
import { copyText } from "./copy";
import { askAgainText, askBoxText, askText, lostWires, readBox, readDraft, type Draft } from "./draft";
import { setCode } from "./edit";
import { forAi } from "./shelf";

type Props = {
  /** いま開いているもの。あれば、それを変えてもらう */
  now?: Mine;
  /** 選んでいる箱。あれば、その箱だけを頼むことも選べる。only なら、初めからそちら */
  box?: Node;
  only: boolean;
  troubles: Trouble[];
  /** 道具箱の、自分の箱。★ の付いたものを、生成AI に教える */
  shelf: MyBox[];
  onUse: (d: Draft) => void;
  onUseBox: (id: number, code: string, kind: Kind) => void;
  onClose: () => void;
};
export function AskAi({ now, box: picked, only, troubles, shelf, onUse, onUseBox, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), [want, setWant] = useState(""), [copied, setCopied] = useState<boolean | null>(null), [answer, setAnswer] = useState(""), [again, setAgain] = useState<boolean | null>(null), [one, setOne] = useState(only);
  const box = now && one ? picked : undefined;
  const mine = useMemo(() => forAi(shelf), [shelf]), read = useMemo(() => (answer.trim() && !box ? readDraft(answer, mine) : null), [answer, box, mine]);
  const part = useMemo(() => {
    const got = answer.trim() && box && now ? readBox(answer, box.name) : null;
    if (!got) return null;
    const next = setCode(now!, box!.id, got.code, got.kind), { problem } = boxOf(nodeOf(next, box!.id)!);
    return { ...got, notes: [...(problem ? [problem] : []), ...lostWires(now!, next)] };
  }, [answer, box, now]);
  useEffect(() => { dialog.current!.showModal(); }, []);
  const copy = async () => setCopied(await copyText(box ? askBoxText(want, now!, box, troubles) : askText(want, now, mine), dialog.current!));
  const pick = (one: boolean) => { setOne(one); setCopied(null); };
  const notes = (box ? part : read)?.notes ?? [], example = box ? "例：もっと大きくして、最後にぱっと散るようにしたい" : now ? "例：もっとゆっくりにして、色を夕焼けみたいにしたい" : "例：叩くとハートがはじけて、ゆっくり落ちていく";
  return (
    <dialog ref={dialog} className="ask" aria-label="AI に頼む" onClose={onClose}>
      <h1>{box ? `箱「${box.name}」だけを、AI に変えてもらう` : now ? `「${now.name}」を、AI に変えてもらう` : "AI に下書きを作ってもらう"}</h1>
      {now && picked && <div className="pages" role="group" aria-label="変えてもらう所">
        <button className="small" aria-pressed={one} onClick={() => pick(true)}>箱「{picked.name}」だけ</button>
        <button className="small" aria-pressed={!one} onClick={() => pick(false)}>エフェクト全部</button>
      </div>}
      <label><b>1. {now ? "変えたいところ" : "作りたいもの"}を書く</b>
        <textarea rows={3} value={want} placeholder={box && troubles.length ? "うまく動かないところは、書かなくても伝わります" : example} onChange={(e) => { setWant(e.target.value); setCopied(null); }} /></label>
      <div className="step"><b>2. 頼む文をコピーして、いつもの生成AI に貼って送る</b>
        <button className="yellow" onClick={() => void copy()}>頼む文をコピー</button>
        <span role="status">{copied === null ? `書いたことに、エフェクトの書き方の説明書${!box && mine.length ? `と、★ を付けた自分の箱（${mine.length}つ）の使い方` : ""}が付きます` : copied ? "コピーしました。ブラウザで、ChatGPT・Claude・Gemini などに貼ってください" : "コピーできませんでした"}</span></div>
      <label><b>3. 返ってきた答えを、まるごと貼る</b>
        <textarea rows={6} value={answer} spellCheck={false} placeholder="ここを押して、Ctrl+V" onChange={(e) => { setAnswer(e.target.value); setAgain(null); }} /></label>
      <div className="found" role="status">
        {read && <p>箱 {read.graph.nodes.length - 1}つ・線 {read.graph.wires.length}本 が読めました。{read.notes.length > 0 && "次のところが気になります。このまま始めて自分で直すことも、AI に直してもらうこともできます。"}</p>}
        {part && <p>箱「{box!.name}」の新しいコードが読めました（{part.code.split("\n").length}行）。ほかの箱は、そのままです。{part.notes.length > 0 && "ただし："}</p>}
        {notes.length > 0 && <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {read && read.notes.length > 0 && <div className="step">
          <button className="small" onClick={async () => setAgain(await copyText(askAgainText(want, answer, read.notes, mine), dialog.current!))}>AI に直してもらう文をコピー</button>
          <span>{again === null ? "" : again ? "コピーしました。生成AI に貼って送り、新しい答えを、上の 3 に貼り直してください" : "コピーできませんでした"}</span></div>}
        {!read && !part && answer.trim() && <p className="trouble">{box ? `箱「${box.name}」のコードが見つかりません。` : "箱のコードが見つかりません。"}AI の答えを、まるごとコピーしてください。</p>}
      </div>
      <div className="row"><button onClick={() => dialog.current!.close()}>やめる</button><span className="space" />
        {box ? <button className="yellow" disabled={!part} onClick={() => onUseBox(box.id, part!.code, part!.kind)}>この答えで、箱を変える</button>
          : <button className="yellow" disabled={!read} onClick={() => onUse(read!)}>{now ? "この答えで、いまのものを変える" : "この下書きで始める"}</button>}</div>
    </dialog>
  );
}
