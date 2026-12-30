// 新しい箱1つを、生成AI に作ってもらう画面（ADR 0038）。道具箱から開く。できた箱は、開いている作品に置く。
import { useEffect, useMemo, useRef, useState } from "react";
import { TYPE_NAME, type PortType } from "../../engine/graph";
import type { Mended } from "../../engine/shader";
import { CopyStep, FixStep, useTested } from "./AskParts";
import { askFixBox, askNewBox, readNewBox, type NewBox } from "./newbox";
import { tr } from "../common/tr";

/** 出すものの選び方。すること・お願いの例 */
const GIVES: Record<PortType, [about: string, example: string]> = {
  image: ["形・模様・文字・飛び散る粒など。「ゆがめる」「ぼかす」のように、つないだ絵を変える箱も作れます。", "例：叩くと咲いて、花びらが風にゆれる花"],
  number: ["動きのもとになる箱。ほかの箱の ● につなぐと、大きさや場所が、その数に合わせて動きます。", "例：ボールのようにはずんで、だんだん低くなる数"],
  color: ["時間や、叩いた回数で変わる色。ほかの箱の ◆ につなぎます。", "例：叩くたびに、夕焼けから夜へ進んでいく色"],
};
type Props = {
  /** 答えの箱を、置く前に組み立ててみる */
  onCheck: (code: string) => Promise<Mended | null>;
  onUse: (b: NewBox) => Promise<void>;
  onClose: () => void;
};
export function AskBox({ onCheck, onUse, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), [type, setType] = useState<PortType>("image"), [want, setWant] = useState(""), [answer, setAnswer] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current!.showModal(); }, []);
  const got = useMemo(() => (answer.trim() ? readNewBox(answer, type) : null), [answer, type]), [about, example] = GIVES[type].map((s) => tr(s));
  const tested = useTested(got?.kind === "hlsl" && !got.problem ? got.code : null, onCheck), wrong = got?.problem ? [{ line: 0, text: got.problem, raw: "" }] : tested?.troubles ?? [];
  const notes = got ? [...wrong.map((t) => t.text), ...got.notes] : [];
  return (
    <dialog ref={dialog} className="ask" aria-label={tr("AI に箱を作ってもらう")} onClose={onClose}>
      <h1>{tr("AI に、新しい箱を1つ作ってもらう")}</h1>
      <div className="pages" role="group" aria-label={tr("箱が出すもの")}>
        {(Object.keys(GIVES) as PortType[]).map((t) => <button key={t} className={`small give ${t}`} aria-pressed={t === type} onClick={() => setType(t)}><i className={`shape ${t} on`} />{tr`${tr(TYPE_NAME[t])}を出す箱`}</button>)}
      </div>
      <p className="about">{about}</p>
      <label><b>{tr("1. ほしい箱を書く")}</b>
        <textarea rows={3} value={want} placeholder={example} onChange={(e) => setWant(e.target.value)} /></label>
      <CopyStep key={type + want} text={() => askNewBox(want, type)} extra={tr("箱の書き方の説明")} />
      <label><b>{tr("3. 返ってきた答えを、まるごと貼る")}</b>
        <textarea rows={6} value={answer} spellCheck={false} placeholder={tr("ここを押して、Ctrl+V")} onChange={(e) => setAnswer(e.target.value)} /></label>
      <div className="found" role="status">
        {got && <p>{tr`箱「${got.name}」が読めました（つまみ ${got.knobs}つ）。`}{notes.length > 0 && tr("ただし、気になるところがあります：")}</p>}
        {notes.length > 0 && <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {got && notes.length > 0 && <FixStep key={answer + type} text={() => askFixBox(want, type, tested?.code ?? got.code, wrong.length ? wrong : got.notes.map((text) => ({ line: 0, text, raw: "" })))} />}
        {!got && answer.trim() && <p className="trouble">{tr("箱1つ分のコードが見つかりません。AI の答えを、まるごとコピーしてください。")}</p>}
      </div>
      <div className="row"><button onClick={() => dialog.current!.close()}>{tr("やめる")}</button><span className="space" />
        <button className="yellow" disabled={!got || busy} onClick={async () => { setBusy(true); try { await onUse(got!); } finally { setBusy(false); } }}>{tr("この箱を置く")}</button></div>
    </dialog>
  );
}
