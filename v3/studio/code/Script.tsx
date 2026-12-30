// コードの画面：箱のつなぎ方を、文字で書く（ADR 0010 判断1）。読み書きの決まりは code.ts。箱の中身のコードは、右の欄に出る。
import { useEffect, useMemo, useReducer, useRef } from "react";
import { boxOf, mainType, nodeOf, screenOf } from "../../engine/graph";
import type { Trouble } from "../../engine/shader";
import type { Mine } from "../backend";
import { named, readCode, readText, toCode, type Mistake, type Names } from "./code";
import { CodeArea, isKeyword, type Paint } from "./CodeArea";
import type { Picked } from "../editor/Nodes";
import { suggestWiring } from "./suggest";
import { tr } from "../common/tr";

/** 打った文字。箱とつながりがほかの所で変わるまで、整え直さずに残す。canon：いまの箱とつながりを、文字にしたもの / read：最後に読んだ文字 */
type Draft = { text: string; read: string; canon: string; names: Names; mistakes: Mistake[] };
export type Drafts = Map<string, Draft>;
type Props = {
  effect: Mine;
  picked: Picked;
  /** エフェクトごとの、打った文字。ノードやパネルと行き来しても、書きかけが残る */
  drafts: Drafts;
  troubles: Trouble[];
  onPick: (p: Picked) => void;
  onChange: (next: Mine, mark: string) => void;
  onSay: (text: string, undo?: () => void) => void;
};
export function Script({ effect, picked, drafts, troubles, onPick, onChange, onSay }: Props) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const now = useMemo(() => toCode(effect), [effect.nodes, effect.wires]);
  const old = drafts.get(effect.id), lost = useRef<string | null>(null);
  let d = old;
  if (d?.canon !== now.text) {
    if (d?.mistakes.length) lost.current = d.text;
    drafts.set(effect.id, (d = { text: now.text, read: now.text, canon: now.text, names: now.names, mistakes: [] }));
  }
  const draft = d!;

  const read = () => {
    if (draft.text === draft.read) return;
    draft.read = draft.text;
    const r = readCode(draft.text, effect, draft.names);
    if ("mistakes" in r) {
      draft.mistakes = r.mistakes;
      return redraw();
    }
    Object.assign(draft, { mistakes: [], names: r.names, canon: toCode(r.next).text });
    if (draft.canon === now.text) redraw(); // 空白だけを変えたときなど
    else onChange(r.next, "コード");
  };
  const type = (text: string) => { draft.text = text; redraw(); };
  const latest = useRef<{ type: typeof type; read: typeof read } | null>(null);
  latest.current = { type, read };
  useEffect(() => () => { latest.current = null; }, []);
  useEffect(() => {
    const typed = lost.current;
    if (typed === null) return;
    lost.current = null;
    onSay(tr("ほかの所で変えたので、書きかけのコードを、いまの中身に合わせました"), () => { latest.current?.type(typed); latest.current?.read(); });
  });

  const { items, screen } = useMemo(() => readText(draft.text), [draft.text]), end = screenOf(effect)?.id;
  const idAt = (line: number) => (screen?.line === line ? end : draft.names.get(items.find((x) => line >= x.line && line <= x.last)?.name ?? ""));
  const linesOf = (id: number) => {
    const item = items.find((x) => draft.names.get(x.name) === id);
    return item ? ([item.line, item.last] as const) : id === end && screen ? ([screen.line, screen.line] as const) : null;
  };
  const bad = new Set(draft.mistakes.length ? draft.mistakes.map((m) => m.line) : troubles.flatMap((t) => linesOf(t.box)?.[0] ?? []));
  const paint: Paint = (t, before) => {
    if (t.type === "string") return undefined;
    if (before === "箱" || t.text === "箱" || t.text === "画面" || t.text === "lerp") return "kind";
    if (isKeyword(t.text)) return "word";
    const id = draft.names.get(t.text), n = id !== undefined && before !== "." && nodeOf(effect, id), at = nodeOf(effect, idAt(t.line) ?? -1);
    if (before !== ":" && before !== "(" && before !== "const" && at && before !== ".") return named(boxOf(at).inputs, t.text)?.type;
    return n ? mainType(n) : undefined;
  };
  return (
    <section className="script" aria-label={tr("コード：箱のつなぎ方を、文字で書く")}>
      <CodeArea label={tr("つなぎ方のコード")} text={draft.text} bad={bad} mark={picked && "node" in picked ? linesOf(picked.node) : null} paint={paint} suggest={(text, at, asked) => suggestWiring(text, at, effect, draft.names, asked)} onType={type} onCalm={read}
        onLine={(line) => { const id = idAt(line); if (id !== undefined && !(picked && "node" in picked && picked.node === id)) onPick({ node: id }); }} />
      <div className="below" role="status">
        {draft.mistakes.map((m, i) => <p key={i} className="trouble">{tr`${m.line}行目：${m.text}`}</p>)}
        <p className="about">{draft.mistakes.length ? tr("直すまでは、前に読めたときのまま動きます。") : tr("行を選ぶと、その箱の中身とコードが出ます。道具箱をクリックすると、箱の行が増えます。Ctrl+スペースで、そこに書けるものが出ます。")}</p>
      </div>
    </section>
  );
}
