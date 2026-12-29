// 選んだ箱のコード。つなぎ方のコードは Script.tsx。
import { useEffect, useRef, useState } from "react";
import { boxOf, mainType, type Box, type Kind, type Node } from "../../engine/graph";
import { firstCodeOf } from "../../engine/parts";
import type { Trouble } from "../../engine/shader";
import { CodeArea, isKeyword, type Paint } from "./CodeArea";
import { fixText, onlyCode } from "../ask/draft";
import { askChangeText, finishCode } from "../ask/material";
import { suggestInside } from "./suggest";

type Props = {
  /** 選んでいる箱。「画面」の箱には、コードが無い */
  node?: Node;
  /** 簡単な画面で開いている素材。直してもらう文は、素材用の短いものにする */
  material: boolean;
  troubles: Trouble[];
  onCode: (id: number, code: string, mark: string, kind?: Kind) => void;
  onCopy: (text: string, then: string) => void;
  /** この箱だけを、生成AI に変えてもらう。簡単な画面では、上の帯にあるので出さない */
  onAskAi?: () => void;
};
export function BoxCode({ node: n, material, troubles, onCode, onCopy, onAskAi }: Props) {
  if (!n || n.kind === "screen") return <p className="about nocode">{n ? "「画面」の箱には、コードはありません。ほかの箱を選ぶと、ここにコードが出ます。" : "箱を選ぶと、ここにコードが出ます。書き換えると、すぐに動きが変わります。"}</p>;
  const first = firstCodeOf(n);
  return <>
    <div className="codehead">
      <b>{n.name}</b><span>{n.kind === "js" ? (mainType(n) === "image" ? "JavaScript：絵を1枚描く" : "JavaScript：前の続きから、数や色を決める") : mainType(n) === "image" ? "HLSL：点ごとに色を決める" : "HLSL：数や色を決める"}</span>
      {first && first.code !== n.code && <button className="small" onClick={() => onCode(n.id, first.code, "コードを元に戻す", first.kind)}>コードを元に戻す</button>}
      {onAskAi && <button className="small yellow" title="この箱のコードだけを、生成AI に変えてもらう。ほかの箱は、そのまま" onClick={onAskAi}>この箱を AI に頼む</button>}
    </div>
    {troubles.length > 0 && <div className="wrong">
      {troubles.slice(0, 2).map((t, i) => <p key={i} className="trouble">{t.line > 0 && `${t.line}行目：`}{t.text}{t.raw && t.raw !== t.text && <small>{t.raw}</small>}</p>)}
      <p className="about">直るまで、小さな絵は前のまま動きます。<button className="small" onClick={() => onCopy(material ? askChangeText("", n, troubles) : fixText(n, troubles), "コピーしました。いつもの生成AI に貼って送り、返ってきた答えを、このコードの欄に貼ってください")}>AI に直してもらう文をコピー</button></p>
    </div>}
    <CodeInput key={n.id} kind={n.kind} code={n.code} box={boxOf(n)} bad={troubles.map((t) => t.line)} onCode={(code) => onCode(n.id, code, "コード")} />
  </>;
}

/** AI の答えをまるごと貼ったら、コードだけを取り出す。素材の答えが呼んでいる道具も、ここで足す */
function fromAnswer(s: string, now: { kind: Kind; code: string }): string | null {
  const got = onlyCode(s);
  // 生成AI の「コードをコピー」ボタンで取ったものには、囲み（```）が無い。箱1つ分が丸ごとあれば、同じように入れ替える
  const whole = (b: Box) => got!.kind === "js" || b.fn === boxOf(now).fn || (b.args[0]?.role === "uv" && b.outputs[0]?.type === "image");
  if (!got || (!s.includes("```") && !whole(boxOf(got)))) return null;
  return got.kind === "hlsl" ? finishCode(got.code, now.code) : got.code;
}
/** 箱のコードの欄。口になる言葉には、口と同じ色が付く */
function CodeInput({ kind, code, box, bad, onCode }: { kind: Kind; code: string; box: Box; bad: number[]; onCode: (code: string) => void }) {
  const [text, setText] = useState(code), sent = useRef(code);
  // 「戻す」などで外から変わったら、合わせる
  useEffect(() => { if (code !== sent.current) { sent.current = code; setText(code); } }, [code]);
  const send = () => {
    if (text === sent.current) return;
    sent.current = text;
    onCode(text);
  };
  const paint: Paint = (t, before) => {
    const a = t.type === "word" && before !== "." ? box.args.find((x) => x.name === t.text) : undefined;
    return a && a.type !== "text" && (a.role === "in" || a.role === "out") ? a.type : a ? "given" : isKeyword(t.text) ? "word" : undefined;
  };
  return <CodeArea label="箱のコード" text={text} bad={new Set(bad)} paint={paint} suggest={(text, at, asked) => suggestInside(kind, text, at, asked)} onType={setText} onCalm={send}
    onPaste={(s) => fromAnswer(s, { kind, code })} />;
}
