// 作る画面の、上の帯と右の欄（ADR 0010・ADR 0018 判断1）。真ん中のノードは Nodes.tsx。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { howOf, type Mode } from "../engine/effect";
import { boxOf, liveWires, mainType, nodeOf, toOf, valueOf, type Arg, type Node, type Value } from "../engine/graph";
import { firstCodeOf } from "../engine/parts";
import type { Trouble } from "../engine/shader";
import type { Mine } from "./backend";
import { cut, setCode, setNode, setTo, setValue } from "./edit";
import { freeName, snap, type Saving } from "./effects";

type BarProps = {
  name: string;
  /** まだ何も変えていない見本を開いている */
  untouched: boolean;
  saving: Saving;
  stopped: boolean;
  onHome: () => void;
  onName: (name: string) => void;
  /** 無ければ、押せない */
  onUndo?: () => void;
  onRedo?: () => void;
  onTry: () => void;
  onAskKey: () => void;
};
export function MakeBar({ name, untouched, saving, stopped, onHome, onName, onUndo, onRedo, onTry, onAskKey }: BarProps) {
  const state = untouched ? "見本です。どこかを変えると、あなたのコピーとして残ります（見本はそのまま）"
    : { saved: "保存してあります（変えると、自動で保存されます）", waiting: "保存しています…", failed: "まだ保存できていません" }[saving];
  return (
    <section className="makebar" aria-label="作る画面">
      <button onClick={onHome}>◀ コントロールパネル</button>
      <NameInput label="エフェクトの名前" name={name} onName={onName} />
      <span className={saving === "failed" ? "saving bad" : "saving"} role="status">{state}</span>
      <span className="space" />
      <button title="戻す（Ctrl+Z）" aria-label="戻す" disabled={!onUndo} onClick={onUndo}>↶</button>
      <button title="やり直す（Ctrl+Y）" aria-label="やり直す" disabled={!onRedo} onClick={onRedo}>↷</button>
      <button disabled={stopped} onClick={onTry}>画面に出してみる</button>
      <button className="yellow" onClick={onAskKey}>キーに割り当てる</button>
    </section>
  );
}

const MODES: Record<Mode, string> = { once: "叩くと出て、数秒で消える", hold: "押している間だけ出る", toggle: "もう一度叩くまで出る", self: "エフェクトが自分で終わる" };

/** 変え方。いまの中身を受け取って、変えたあとのものを返す。mark は、どこを変えたか（続けて変えたぶんを、1回で戻せるようにまとめる印） */
export type Edit = (f: (now: Mine) => Mine, mark: string) => void;

/** 選んだ箱の、名前・変えられる値・コード */
export function BoxPanel({ effect, node: n, troubles, onEdit, onPick }: { effect: Mine; node: Node; troubles: Trouble[]; onEdit: Edit; onPick: (id: number) => void }) {
  const box = boxOf(n), wires = liveWires(effect).filter((w) => w.to === n.id), first = firstCodeOf(n), mark = (s: string) => `${n.id} ${s}`;
  const set = (a: Arg, v: Value, s = a.name) => onEdit((e) => setValue(e, n.id, a, v), mark(s));
  const rename = (name: string) => onEdit((e) => setNode(e, n.id, { name: freeName(name, e.nodes.filter((x) => x.id !== n.id).map((x) => x.name)) }), mark("名前"));
  return (
    <div className="box">
      <NameInput label="箱の名前" name={n.name} onName={rename} />
      {box.about && <p className="about">{box.about}</p>}
      {box.inputs.length > 0 && <h2>変えられる値</h2>}
      {box.inputs.map((a) => {
        const w = wires.find((x) => x.slot === a.name), now = valueOf(n, a);
        if (w) {
          const from = nodeOf(effect, w.from)!, out = boxOf(from).outputs.find((o) => o.name === w.out)!;
          return (
            <Row key={a.name} arg={a}>
              <div className={`from ${a.type}`}><button className="link" onClick={() => onPick(from.id)}>← {from.name}{boxOf(from).outputs.length > 1 && `．${out.label}`}</button>
                <button className="small magenta" aria-label={`${a.label}の線を外す`} onClick={() => onEdit((e) => cut(e, w), "線を外す")}>外す</button></div>
              {a.type === "number" && <>
                <div className="ends"><span>0 のとき</span><Slider label={`${a.label} 0 のとき`} min={a.min} max={a.max} value={Number(now)} onChange={(v) => set(a, v)} /></div>
                <div className="ends"><span>1 のとき</span><Slider label={`${a.label} 1 のとき`} min={a.min} max={a.max} value={toOf(n, a)} onChange={(v) => onEdit((e) => setTo(e, n.id, a.name, v), mark(a.name + " 1"))} /></div>
              </>}
            </Row>
          );
        }
        if (a.type === "image") return <Row key={a.name} arg={a}><div className="from none">（つながっていません）</div></Row>;
        return <Row key={a.name} arg={a} onReset={now === a.def ? undefined : () => set(a, a.def, `${a.name} を戻す`)}><Input arg={a} value={now} onChange={(v) => set(a, v)} /></Row>;
      })}
      <h2 className="codehead">コード<span>{n.kind === "js" ? "JavaScript：絵を1枚描く" : mainType(n) === "image" ? "HLSL：点ごとに色を決める" : "HLSL：数や色を決める"}</span></h2>
      {troubles.map((t, i) => <p key={i} className="trouble">{t.line > 0 && `${t.line}行目：`}{t.text}{t.raw && t.raw !== t.text && <small>{t.raw}</small>}</p>).slice(0, 2)}
      {troubles.length > 0 && <p className="about">直るまで、小さな絵は前のまま動きます。</p>}
      <CodeInput key={n.id} code={n.code} bad={troubles.map((t) => t.line)} onCode={(code) => onEdit((e) => (nodeOf(e, n.id) ? setCode(e, n.id, code) : e), mark("コード"))} />
      {first && first.code !== n.code && <button className="small" onClick={() => onEdit((e) => setCode(e, n.id, first.code, first.kind), mark("コードを元に戻す"))}>コードを元に戻す</button>}
    </div>
  );
}
/** 何も選んでいないとき */
export const Hints = () => (
  <div className="box">
    <h1>改造してみよう</h1>
    <ol>
      <li>箱をクリックして、スライダーを動かす</li>
      <li>左の「万華鏡」を引っぱって、太い線の上に落とす</li>
      <li>「キー」を足し、● はじけ を、ほかの箱の ● につないで、キーを叩く</li>
    </ol>
    <p className="about">分からない言葉は、マウスを乗せると説明が出ます。</p>
  </div>
);

/** 出し方（ADR 0012 判断1） */
export function ShowPanel({ effect, onEdit }: { effect: Mine; onEdit: Edit }) {
  const how = howOf(effect, effect.show), show = (part: Partial<Mine["show"]>, mark: string) => onEdit((e) => ({ ...e, show: { ...e.show, ...part } }), mark);
  return (
    <div className="box">
      <h2>出し方</h2>
      <select aria-label="出し方" value={how.mode} onChange={(e) => show({ mode: e.target.value as Mode }, "出し方")}>
        {(Object.keys(MODES) as Mode[]).filter((m) => m !== "self" || how.usesClose).map((m) => <option key={m} value={m}>{MODES[m]}</option>)}
      </select>
      {how.mode === "once" && <Row arg={{ name: "", label: "消えるまでの秒", tip: "最後に叩いてから、消え始めるまで" }}><Slider label="消えるまでの秒" min={0.5} max={30} value={how.seconds} onChange={(seconds) => show({ seconds }, "秒")} /></Row>}
      {how.usesEnd && !how.usesClose && <Row arg={{ name: "", label: "終わりの演出の秒", tip: "消えるときの動きを見せる長さ" }}><Slider label="終わりの演出の秒" min={0.1} max={10} value={how.outSeconds} onChange={(out) => show({ out }, "終わりの秒")} /></Row>}
    </div>
  );
}

/** 打ち終わってから（Enter か、ほかの所を押したとき）決まる名前の欄 */
function NameInput({ label, name, onName }: { label: string; name: string; onName: (name: string) => void }) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const done = () => {
    if (text.trim() && text.trim() !== name) onName(text.trim());
    else setText(name);
  };
  return <input type="text" aria-label={label} maxLength={40} value={text} onChange={(e) => setText(e.target.value)} onBlur={done}
    onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />;
}
/** 打つ手を止めてから、箱に入れるまでのミリ秒 */
const CALM = 400;
/** 箱のコードの欄。行の番号を付け、うまく動かない行を光らせる */
function CodeInput({ code, bad, onCode }: { code: string; bad: number[]; onCode: (code: string) => void }) {
  const [text, setText] = useState(code), [top, setTop] = useState(0), sent = useRef(code), timer = useRef(0), now = useRef({ text, onCode });
  now.current = { text, onCode };
  // 「戻す」などで外から変わったら、合わせる
  useEffect(() => { if (code !== sent.current) { sent.current = code; setText(code); } }, [code]);
  const send = () => {
    clearTimeout(timer.current);
    if (now.current.text === sent.current) return;
    sent.current = now.current.text;
    now.current.onCode(now.current.text);
  };
  useEffect(() => send, []); // ほかの箱に移るときは、書きかけを先に入れる
  const lines = text.split("\n").length;
  return (
    <div className="code">
      <div className="numbers" aria-hidden><div style={{ translate: `0 ${-top}px` }}>{Array.from({ length: lines }, (_, i) => <i key={i} className={bad.includes(i + 1) ? "bad" : undefined}>{i + 1}</i>)}</div></div>
      <textarea aria-label="箱のコード" spellCheck={false} wrap="off" rows={Math.min(lines + 1, 16)} value={text} onScroll={(e) => setTop(e.currentTarget.scrollTop)} onBlur={send}
        onChange={(e) => { setText(e.target.value); clearTimeout(timer.current); timer.current = window.setTimeout(send, CALM); }} />
    </div>
  );
}
function Row({ arg: a, onReset, children }: { arg: { name: string; label: string; tip: string; type?: Arg["type"] }; onReset?: () => void; children: ReactNode }) {
  return (
    <div className="value">
      <div className="head">
        {a.type && a.type !== "text" && <i className={`shape ${a.type}`} />}
        <b>{a.label}</b>{a.tip && <span>{a.tip}</span>}
        {onReset && <button className="small" aria-label={`${a.label}を、初めの値に戻す`} title="初めの値に戻す" onClick={onReset}>↺</button>}
      </div>
      {children}
    </div>
  );
}
function Input({ arg: a, value, onChange }: { arg: Arg; value: string | number; onChange: (v: string | number) => void }) {
  if (a.type === "number") return <Slider label={a.label} min={a.min} max={a.max} value={Number(value)} onChange={onChange} />;
  return <input type={a.type} aria-label={a.label} value={value} onChange={(e) => onChange(e.target.value)} />;
}
function Slider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="slider">
      <input type="range" aria-label={label} min={min} max={max} step="any" value={value} onChange={(e) => onChange(snap(min, max, Number(e.target.value)))} />
      <output>{value}</output>
    </div>
  );
}
