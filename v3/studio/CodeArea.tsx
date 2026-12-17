// コードを書く欄。行の番号・色分け・光らせる行・補完が付く。透明な文字の欄の下に、色を付けた同じ文字を敷いている。
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { tokensOf, type Token } from "./code";
import type { Found, Suggest, Suggestion } from "./suggest";
import { SuggestList } from "./SuggestList";
import { stroke } from "./typing";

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
  /** カーソルの所に書けるもの */
  suggest: Suggest;
  rows?: number;
  onType: (text: string) => void;
  /** 打つ手を止めた・ほかの所を押した・欄が消えるとき。日本語の変換中は呼ばない */
  onCalm: () => void;
  /** 貼られた文字を、欄の全部と入れ替えるなら、入れる文字を返す */
  onPaste?: (text: string) => string | null;
  /** 書いている行が変わった */
  onLine?: (line: number) => void;
};
export function CodeArea({ label, text, bad, mark, paint, suggest, rows, onType, onCalm, onPaste, onLine }: Props) {
  const [at, setAt] = useState({ x: 0, y: 0 }), area = useRef<HTMLTextAreaElement>(null), timer = useRef(0), composing = useRef(false), calm = useRef(onCalm);
  calm.current = onCalm;
  /** 出している候補。at：出したときのカーソル / pick：選んでいる番号（-1 は、まだ選んでいない） */
  const [pop, setPop] = useState<(Found & { at: number; pick: number }) | null>(null), ink = useRef<HTMLDivElement>(null), quiet = useRef(false);
  const offer = (asked = false) => {
    const a = area.current!, at = a.selectionStart, f = at === a.selectionEnd ? suggest(a.value, at, asked) : null;
    setPop(f && { ...f, at, pick: f.firm ? 0 : -1 });
  };
  /** 文字を入れる。Ctrl+Z で戻せる入れ方 */
  const insert = (from: number, to: number, s: string, move: number) => {
    const a = area.current!;
    quiet.current = true;
    a.setSelectionRange(from, to);
    if (s) document.execCommand("insertText", false, s);
    else if (from !== to) document.execCommand("delete");
    quiet.current = false;
    if (move) a.setSelectionRange(a.selectionStart + move, a.selectionStart + move);
  };
  const choose = (s: Suggestion) => {
    insert(pop!.from, area.current!.selectionStart, s.insert, -(s.back ?? 0));
    if (s.again) offer();
    else setPop(null);
  };
  const wait = () => { clearTimeout(timer.current); if (!composing.current) timer.current = window.setTimeout(() => calm.current(), CALM); };
  const now = () => { clearTimeout(timer.current); calm.current(); };
  useEffect(() => now, []);
  // ほかの所で箱を選んだら、その行が見えるようにする
  useEffect(() => {
    const a = area.current!, top = ((mark?.[0] ?? 1) - 1) * LINE;
    if (mark && document.activeElement !== a && (top < a.scrollTop || top > a.scrollTop + a.clientHeight - 3 * LINE)) a.scrollTop = top - LINE;
  }, [mark?.[0]]);
  const onKey = (e: KeyboardEvent) => {
    const a = e.currentTarget as HTMLTextAreaElement, done = () => e.preventDefault();
    if (e.nativeEvent.isComposing || e.keyCode === 229) return; // 日本語の変換中
    if (e.code === "Space" && e.ctrlKey && !e.altKey) return done(), offer(true);
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (pop) {
      const n = pop.list.length, step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      if (step) return done(), setPop({ ...pop, pick: Math.abs(step) === 1 ? (Math.max(pop.pick, step < 0 ? 0 : -1) + step + n) % n : Math.min(Math.max(pop.pick + step, 0), n - 1) });
      if (e.key === "Escape") return done(), e.stopPropagation(), setPop(null);
      if (!e.shiftKey && (e.key === "Tab" || (e.key === "Enter" && pop.pick >= 0))) return done(), choose(pop.list[Math.max(pop.pick, 0)]!);
    }
    const s = a.selectionStart === a.selectionEnd && !(e.key === "Tab" && e.shiftKey) ? stroke(e.key, a.value, a.selectionStart) : null;
    if (!s) return;
    done();
    insert(a.selectionStart - s.del[0], a.selectionStart + s.del[1], s.insert, s.move);
    if (pop || e.key !== "Backspace") offer();
  };
  const onInput = (e: FormEvent<HTMLTextAreaElement>) => {
    onType(e.currentTarget.value);
    wait();
    if (quiet.current) return;
    const how = (e.nativeEvent as InputEvent).inputType;
    if (how === "insertText" || how === "insertLineBreak" || (pop && how === "deleteContentBackward")) offer();
    else setPop(null); // 変換中・貼り付け・戻す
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
        <div className="ink" ref={ink} aria-hidden style={{ translate: `${-at.x}px ${-at.y}px` }}>{lines.map((line, i) => <div key={i} className={look(i + 1)}>{colored(line, i + 1)}{!line && " "}</div>)}</div>
        <textarea ref={area} aria-label={label} spellCheck={false} wrap="off" rows={rows} value={text} onKeyDown={onKey}
          onPaste={(e) => { const s = onPaste?.(e.clipboardData.getData("text")) ?? null; if (s !== null) { e.preventDefault(); insert(0, e.currentTarget.value.length, s, 0); } }} onBlur={() => { setPop(null); now(); }}
          aria-autocomplete="list" aria-controls={pop ? "suggest" : undefined} aria-activedescendant={pop && pop.pick >= 0 ? `suggest-${pop.pick}` : undefined}
          onChange={onInput} onScroll={(e) => setAt({ x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop })}
          onCompositionStart={() => { composing.current = true; clearTimeout(timer.current); }} onCompositionEnd={() => { composing.current = false; wait(); offer(); }}
          onSelect={(e) => { const a = e.currentTarget; if (pop && a.selectionStart !== pop.at) setPop((p) => (p && a.selectionStart !== p.at ? null : p)); if (document.activeElement === a) onLine?.(a.value.slice(0, a.selectionStart).split("\n").length); }} />
      </div>
      {pop && <SuggestList text={text} found={pop} pick={pop.pick} ink={ink} onChoose={choose} />}
    </div>
  );
}
const WORDS = new Set("return for if else while break continue const let var function true false void in out float float2 float3 float4 int bool sampler2D".split(" "));
export const isKeyword = (w: string) => WORDS.has(w);
