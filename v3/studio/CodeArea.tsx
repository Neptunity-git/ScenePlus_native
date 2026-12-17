// コードを書く欄。行の番号・色分け・光らせる行が付く。透明な文字の欄の下に、色を付けた同じ文字を敷いている。
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { tokensOf, type Token } from "./code";

/** 打つ手を止めてから、読むまでのミリ秒 */
const CALM = 400;
/** 1行の高さ（style.css の .code と合わせる） */
const LINE = 20;
/** 言葉の色（style.css の .t-◯◯）。before は、1つ前の言葉か記号 */
export type Paint = (t: Token, before: string) => string | undefined;
type Props = {
  label: string;
  text: string;
  /** うまく動かない行 */
  bad: ReadonlySet<number>;
  /** 選んでいる箱の行（初め・終わり） */
  mark?: readonly [number, number] | null;
  paint: Paint;
  rows?: number;
  onType: (text: string) => void;
  /** 打つ手を止めた・ほかの所を押した・欄が消えるとき。日本語の変換中は呼ばない */
  onCalm: () => void;
  /** 書いている行が変わった */
  onLine?: (line: number) => void;
};
export function CodeArea({ label, text, bad, mark, paint, rows, onType, onCalm, onLine }: Props) {
  const [at, setAt] = useState({ x: 0, y: 0 }), area = useRef<HTMLTextAreaElement>(null), timer = useRef(0), composing = useRef(false), calm = useRef(onCalm);
  calm.current = onCalm;
  const wait = () => { clearTimeout(timer.current); if (!composing.current) timer.current = window.setTimeout(() => calm.current(), CALM); };
  const now = () => { clearTimeout(timer.current); calm.current(); };
  useEffect(() => now, []);
  // ほかの所で箱を選んだら、その行が見えるようにする
  useEffect(() => {
    const a = area.current!, top = ((mark?.[0] ?? 1) - 1) * LINE;
    if (mark && document.activeElement !== a && (top < a.scrollTop || top > a.scrollTop + a.clientHeight - 3 * LINE)) a.scrollTop = top - LINE;
  }, [mark?.[0]]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    document.execCommand("insertText", false, "  "); // Ctrl+Z で戻せる入れ方
  };
  const lines = text.split("\n"), look = (i: number) => (bad.has(i) ? "bad" : mark && i >= mark[0] && i <= mark[1] ? "mark" : undefined);
  const colored = (line: string, i: number) => {
    let before = "";
    return tokensOf(line, i).map((t, k) => {
      const color = t.type === "word" || t.type === "string" ? paint(t, before) ?? (t.type === "string" ? "string" : undefined) : t.type === "number" ? "value" : t.type;
      if (t.type !== "space") before = t.text;
      return color && color !== "space" && color !== "mark" ? <span key={k} className={`t-${color}`}>{t.text}</span> : t.text;
    });
  };
  return (
    <div className="code">
      <div className="numbers" aria-hidden><div style={{ translate: `0 ${-at.y}px` }}>{lines.map((_, i) => <i key={i} className={look(i + 1)}>{i + 1}</i>)}</div></div>
      <div className="paper">
        <div className="ink" aria-hidden style={{ translate: `${-at.x}px ${-at.y}px` }}>{lines.map((line, i) => <div key={i} className={look(i + 1)}>{colored(line, i + 1)}{!line && " "}</div>)}</div>
        <textarea ref={area} aria-label={label} spellCheck={false} wrap="off" rows={rows} value={text} onKeyDown={onKey} onBlur={now}
          onChange={(e) => { onType(e.target.value); wait(); }} onScroll={(e) => setAt({ x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop })}
          onCompositionStart={() => { composing.current = true; clearTimeout(timer.current); }} onCompositionEnd={() => { composing.current = false; wait(); }}
          onSelect={(e) => { const a = e.currentTarget; if (document.activeElement === a) onLine?.(a.value.slice(0, a.selectionStart).split("\n").length); }} />
      </div>
    </div>
  );
}
const WORDS = new Set("return for if else while break continue const let var function true false void in out float float2 float3 float4 int bool sampler2D".split(" "));
export const isKeyword = (w: string) => WORDS.has(w);
