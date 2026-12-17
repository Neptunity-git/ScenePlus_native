// 生成AI に下書きを作ってもらう画面（ADR 0021）。アプリからは AI につながない。頼む文をコピーして、答えを貼ってもらう。
import { useEffect, useMemo, useRef, useState } from "react";
import type { Mine } from "./backend";
import { copyText } from "./copy";
import { askText, readDraft, type Draft } from "./draft";

type Props = { /** いま開いているもの。あれば、それを変えてもらう */ now?: Mine; onUse: (d: Draft) => void; onClose: () => void };
export function AskAi({ now, onUse, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null), [want, setWant] = useState(""), [copied, setCopied] = useState<boolean | null>(null), [answer, setAnswer] = useState("");
  const read = useMemo(() => (answer.trim() ? readDraft(answer) : null), [answer]);
  useEffect(() => { box.current!.showModal(); }, []);
  const copy = async () => setCopied(await copyText(askText(want, now), box.current!));
  return (
    <dialog ref={box} className="ask" aria-label="AI に頼む" onClose={onClose}>
      <h1>{now ? `「${now.name}」を、AI に変えてもらう` : "AI に下書きを作ってもらう"}</h1>
      <label><b>1. {now ? "変えたいところ" : "作りたいもの"}を書く</b>
        <textarea rows={3} value={want} placeholder={now ? "例：もっとゆっくりにして、色を夕焼けみたいにしたい" : "例：叩くとハートがはじけて、ゆっくり落ちていく"} onChange={(e) => { setWant(e.target.value); setCopied(null); }} /></label>
      <div className="step"><b>2. 頼む文をコピーして、いつもの生成AI に貼って送る</b>
        <button className="yellow" onClick={() => void copy()}>頼む文をコピー</button>
        <span role="status">{copied === null ? "書いたことに、エフェクトの書き方の説明書が付きます" : copied ? "コピーしました。ブラウザで、ChatGPT・Claude・Gemini などに貼ってください" : "コピーできませんでした"}</span></div>
      <label><b>3. 返ってきた答えを、まるごと貼る</b>
        <textarea rows={6} value={answer} spellCheck={false} placeholder="ここを押して、Ctrl+V" onChange={(e) => setAnswer(e.target.value)} /></label>
      <div className="found" role="status">
        {read && <p>箱 {read.graph.nodes.length - 1}つ・線 {read.graph.wires.length}本 が読めました。{read.notes.length > 0 && "次のところは、そのままでは使えないので、飛ばすか、つなぎ直しました。あとから自分で変えられます。"}</p>}
        {read && read.notes.length > 0 && <ul>{read.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {!read && answer.trim() && <p className="trouble">箱のコードが見つかりません。AI の答えを、まるごとコピーしてください。</p>}
      </div>
      <div className="row"><button onClick={() => box.current!.close()}>やめる</button><span className="space" />
        <button className="yellow" disabled={!read} onClick={() => onUse(read!)}>{now ? "この答えで、いまのものを変える" : "この下書きで始める"}</button></div>
    </dialog>
  );
}
