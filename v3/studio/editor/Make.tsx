// 作る画面の、上の帯と右の欄（ADR 0010・ADR 0018 判断1）。真ん中のノードは Nodes.tsx。
import type { ReactNode } from "react";
import { howOf, MODES, type Mode } from "../../engine/effect";
import { boxOf, liveWires, nodeOf, toOf, valueOf, type Arg, type Node, type Value } from "../../engine/graph";
import type { Mine, MyBox } from "../backend";
import { cut, setNode, setTo, setValue } from "./edit";
import { freeName, snap, type Saving } from "../common/effects";
import { ExportMenu, type ExportWays } from "../export/ExportMenu";
import { NameInput } from "../common/Name";
import { stateOf } from "./shelf";

/** 「画面に出してみる」の説明 */
export const HOW_TO_TRY = "出たままのときは、どれかのキーをもう一度叩くか、Esc を押すと消えます";

type BarProps = {
  name: string;
  /** まだ何も変えていない見本を開いている */
  untouched: boolean;
  saving: Saving;
  stopped: boolean;
  onName: (name: string) => void;
  /** 無ければ、押せない */
  onUndo?: () => void;
  onRedo?: () => void;
  onAskAi: () => void;
  onTry: () => void;
  onAskKey: () => void;
  /** 枠の並べ方を変えてあれば、戻す */
  onResetLayout?: () => void;
  /** HTML をまるごとエフェクトにしたもの */
  onlyHtml?: boolean;
} & ExportWays;
export function MakeBar({ name, untouched, saving, stopped, onName, onUndo, onRedo, onAskAi, onTry, onAskKey, onResetLayout, ...ways }: BarProps) {
  const state = untouched ? "初めから入っている素材です。どこかを変えると、あなたのコピーとして残ります（もとの素材はそのまま）"
    : { saved: "保存してあります（変えると、自動で保存されます）", waiting: "保存しています…", failed: "まだ保存できていません" }[saving];
  return (
    <section className="band makebar" aria-label="作る画面">
      <NameInput label="エフェクトの名前" name={name} onName={onName} />
      <span className={saving === "failed" ? "saving bad" : "saving"} role="status">{state}</span>
      <span className="space" />
      {onResetLayout && <button className="quiet" title="枠の大きさと置き場所を、初めの並べ方に戻す" onClick={onResetLayout}>並べ方を戻す</button>}
      <button title="戻す（Ctrl+Z）" aria-label="戻す" disabled={!onUndo} onClick={onUndo}>↶</button>
      <button title="やり直す（Ctrl+Y）" aria-label="やり直す" disabled={!onRedo} onClick={onRedo}>↷</button>
      <button title="いまのエフェクトを、生成AI に変えてもらう" onClick={onAskAi}>AI に頼む</button>
      <button disabled={stopped} title={HOW_TO_TRY} onClick={onTry}>画面に出してみる</button>
      <ExportMenu {...ways} />
      <button className="yellow" onClick={onAskKey}>キーに割り当てる</button>
    </section>
  );
}

/** 変え方。いまの中身を受け取って、変えたあとのものを返す。mark は、どこを変えたか（続けて変えたぶんを、1回で戻せるようにまとめる印） */
export type Edit = (f: (now: Mine) => Mine, mark: string) => void;

/** 選んだ箱の、名前と変えられる値。コードは BoxCode.tsx */
export function BoxPanel({ effect, node: n, shelf, simple = false, onEdit, onPick, onKeep, onGive }: { /** 箱が1つだけの簡単な画面。箱の名前と、道具箱のことは出さない */ simple?: boolean; effect: Mine; node: Node; shelf: MyBox[]; onEdit: Edit; onPick: (id: number) => void; /** 道具箱に入れる。old があれば、それと入れ替える */ onKeep: (old?: MyBox) => void; /** 道具箱の箱を、人に渡すファイルにする */ onGive: (b: MyBox) => void }) {
  const kept = simple ? { is: "plain" as const } : stateOf(n, shelf);
  const box = boxOf(n), wires = liveWires(effect).filter((w) => w.to === n.id), mark = (s: string) => `${n.id} ${s}`;
  const set = (a: Arg, v: Value, s = a.name) => onEdit((e) => setValue(e, n.id, a, v), mark(s));
  const rename = (name: string) => onEdit((e) => setNode(e, n.id, { name: freeName(name, e.nodes.filter((x) => x.id !== n.id).map((x) => x.name), "") }), mark("名前"));
  return (
    <div className="box">
      {!simple && <NameInput label="箱の名前" name={n.name} onName={rename} />}
      {box.about && <p className="about">{box.about}</p>}
      {!simple && box.inputs.length > 0 && <h2>変えられる値</h2>}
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
      {/* 値を動かした瞬間に出るので、スライダーがずれないように、下に置く */}
      {kept.is === "in" && <div className="keepbox"><span className="about">✓ 道具箱に入っています</span>
        <button className="small" data-tip={"人に渡す\nこの箱だけを、HTML のファイルに書き出します"} onClick={() => onGive(kept.old)}>箱だけを書き出す</button></div>}
      {kept.is === "new" && <div className="keepbox"><button className="small" data-tip={"道具箱に入れる\nいまの値のまま、ほかのエフェクトでも使えるようになります"} onClick={() => onKeep()}>＋ 道具箱に入れる</button></div>}
      {kept.is === "old" && <div className="keepbox">
        <button className="small" data-tip={"道具箱に入っている前のものを、いまの箱に替える\n作ったエフェクトは変わりません"} onClick={() => onKeep(kept.old)}>道具箱の「{kept.old.name}」を、これに替える</button>
        <button className="small" onClick={() => onKeep()}>別の箱として入れる</button></div>}
    </div>
  );
}
/** 簡単な画面と、箱をつなぐ画面を、行き来するボタン（ADR 0034 判断7） */
export const Switch = ({ simple, onSwitch }: { simple: boolean; onSwitch: () => void }) => (
  <div className="keepbox switch">{simple ? <button data-tip={"ほかの箱とつなぐ\nぼかす・重ねる・叩くたびに色を変える、など。箱を線でつないで、組み合わせる画面に変わります"} onClick={onSwitch}>ほかの箱とつなぐ</button>
    : <button className="small" onClick={onSwitch}>簡単な画面に戻す</button>}</div>
);
/** 何も選んでいないとき */
export const Hints = () => (
  <div className="box">
    <h1>改造してみよう</h1>
    <ol>
      <li>箱をクリックして、スライダーを動かす</li>
      <li>道具箱の「変える」にある「万華鏡」を引っぱって、太い線の上に落とす</li>
      <li>「数」にある「キー」を足し、● はじけ を、ほかの箱の ● につないで、キーを叩く</li>
    </ol>
    <p className="about">口（■ ● ◆）から線を引いて、何もない所で放すと、つながる箱だけが並びます。</p>
    <p className="about">「画面」の箱を選ぶと、いつ消えるか（出し方）を変えられます。</p>
    <p className="about">分からない言葉は、マウスを乗せると説明が出ます。</p>
    <p className="about">枠の境目を引っぱると大きさが、「箱のコード」などの見出しを引っぱると置き場所が変わります。</p>
  </div>
);

/** 出し方（ADR 0012 判断1）。「画面」の箱を選んだときに出す（ADR 0022） */
export function ShowPanel({ effect, onEdit }: { effect: Mine; onEdit: Edit }) {
  const how = howOf(effect, effect.show), show = (part: Partial<Mine["show"]>, mark: string) => onEdit((e) => ({ ...e, show: { ...e.show, ...part } }), mark);
  return (
    <div className="box">
      <h1>画面</h1>
      <p className="about">できあがった絵が、ここから画面に出ます。</p>
      <h2>出し方</h2>
      <select aria-label="出し方" value={how.mode} onChange={(e) => show({ mode: e.target.value as Mode }, "出し方")}>
        {(Object.keys(MODES) as Mode[]).filter((m) => m !== "self" || how.usesClose).map((m) => <option key={m} value={m}>{MODES[m]}</option>)}
      </select>
      {how.mode === "once" && <Row arg={{ name: "", label: "消えるまでの秒", tip: "最後に叩いてから、消え始めるまで" }}><Slider label="消えるまでの秒" min={0.5} max={30} value={how.seconds} onChange={(seconds) => show({ seconds }, "秒")} /></Row>}
      {how.usesEnd && !how.usesClose && <Row arg={{ name: "", label: "終わりの演出の秒", tip: "消えるときの動きを見せる長さ" }}><Slider label="終わりの演出の秒" min={0.1} max={10} value={how.outSeconds} onChange={(out) => show({ out }, "終わりの秒")} /></Row>}
    </div>
  );
}

export function Row({ arg: a, onReset, children }: { arg: { name: string; label: string; tip: string; type?: Arg["type"] }; onReset?: () => void; children: ReactNode }) {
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
export function Slider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="slider">
      <input type="range" aria-label={label} min={min} max={max} step="any" value={value} onChange={(e) => onChange(snap(min, max, Number(e.target.value)))} />
      <output>{value}</output>
    </div>
  );
}
