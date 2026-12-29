// 生成AI に頼む画面（AskAi.tsx と AskBox.tsx）の、同じところ。
import { useEffect, useState } from "react";
import type { Mended } from "../../engine/shader";
import { copyText } from "../common/copy";

/** 答えのコードを、入れる前に組み立ててみた結果。code が無ければ、調べない */
export function useTested(code: string | null, onCheck: (code: string) => Promise<Mended | null>): Mended | null {
  const [tested, setTested] = useState<Mended | null>(null);
  useEffect(() => {
    let gone = false;
    setTested(null);
    if (code !== null) void onCheck(code).then((m) => { if (!gone) setTested(m); });
    return () => { gone = true; };
  }, [code, onCheck]);
  return tested;
}

/** 押すと、text の文をコピーして、できたかを伝える。書いたことが変わったら伝え直すように、key を付けて使う */
function CopyButton({ label, className, text, before, done }: { label: string; className: string; text: () => string; before: string; done: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return <>
    <button className={className} onClick={async (e) => { const host = e.currentTarget.closest("dialog")!; setCopied(await copyText(text(), host)); }}>{label}</button>
    <span role="status">{copied === null ? before : copied ? done : "コピーできませんでした"}</span></>;
}
/** 2. 頼む文をコピーする。extra：書いたことのほかに付くもの */
export const CopyStep = ({ text, extra }: { text: () => string; extra: string }) => (
  <div className="step"><b>2. 頼む文をコピーして、いつもの生成AI に貼って送る</b>
    <CopyButton label="頼む文をコピー" className="yellow" text={text} before={`書いたことに、${extra}が付きます`} done="コピーしました。ブラウザで、ChatGPT・Claude・Gemini などに、新しい会話で貼ってください。もし画像が返ってきたら、「画像ではなく、コードで答えて」と送ってください" /></div>
);
/** 答えに気になるところがあるとき、その画面のまま、直してもらう */
export const FixStep = ({ text }: { text: () => string }) => (
  <div className="step"><CopyButton label="AI に直してもらう文をコピー" className="small" text={text} before="" done="コピーしました。生成AI に貼って送り、新しい答えを、上の 3 に貼り直してください" /></div>
);
