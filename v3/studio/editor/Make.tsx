// 作る画面の、上の帯と右の欄（ADR 0010・ADR 0018 判断1）。真ん中のノードは Nodes.tsx。
import { useRef, type ReactNode } from "react";
import { partOf } from "../../engine/parts";
import { readsSound } from "../../engine/sound";
import { HearSound } from "../common/HearSound";
import { SeeCamera } from "../common/SeeCamera";
import { useView } from "../common/prefs";
import { CATS, groupOf, named } from "./kinds";
import { howOf, MODES, type Mode } from "../../engine/effect";
import { boxOf, liveWires, nodeOf, PHOTO, photoOf, toOf, valueOf, type Arg, type Node, type Value } from "../../engine/graph";
import type { Mine, MyBox } from "../backend";
import { cut, setNode, setTo, setValue } from "./edit";
import { freeName, snap, type Saving } from "../common/effects";
import { ExportMenu, type ExportWays } from "../export/ExportMenu";
import { SAMPLE_PHOTO } from "../../engine/photo";
import { NameInput } from "../common/Name";
import { stateOf } from "./shelf";
import { tr } from "../common/tr";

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
  const state = untouched ? tr("初めから入っている素材です。どこかを変えると、あなたのコピーとして残ります（もとの素材はそのまま）")
    : { saved: tr("保存してあります（変えると、自動で保存されます）"), waiting: tr("保存しています…"), failed: tr("まだ保存できていません") }[saving];
  return (
    <section className="band makebar" aria-label={tr("作る画面")}>
      <NameInput label={tr("エフェクトの名前")} name={name} onName={onName} />
      <span className={saving === "failed" ? "saving bad" : "saving"} role="status">{state}</span>
      <span className="space" />
      {onResetLayout && <button className="quiet" title={tr("枠の大きさと置き場所を、初めの並べ方に戻す")} onClick={onResetLayout}>{tr("並べ方を戻す")}</button>}
      <button title={tr("戻す（Ctrl+Z）")} aria-label={tr("戻す")} disabled={!onUndo} onClick={onUndo}>↶</button>
      <button title={tr("やり直す（Ctrl+Y）")} aria-label={tr("やり直す")} disabled={!onRedo} onClick={onRedo}>↷</button>
      <button title={tr("いまのエフェクトを、生成AI に変えてもらう")} onClick={onAskAi}>{tr("AI に頼む")}</button>
      <button disabled={stopped} title={tr(HOW_TO_TRY)} onClick={onTry}>{tr("画面に出してみる")}</button>
      <ExportMenu {...ways} />
      <button className="yellow" onClick={onAskKey}>{tr("キーに割り当てる")}</button>
    </section>
  );
}

/** 変え方。いまの中身を受け取って、変えたあとのものを返す。mark は、どこを変えたか（続けて変えたぶんを、1回で戻せるようにまとめる印） */
export type Edit = (f: (now: Mine) => Mine, mark: string) => void;

/** 選んだ箱の、名前と変えられる値。コードは BoxCode.tsx */
export function BoxPanel({ effect, node: n, shelf, onEdit, onPick, onKeep, onGive, onPhoto }: { effect: Mine; node: Node; shelf: MyBox[]; onEdit: Edit; onPick: (id: number) => void; /** 道具箱に入れる。old があれば、それと入れ替える */ onKeep: (old?: MyBox) => void; /** 道具箱の箱を、人に渡すファイルにする */ onGive: (b: MyBox) => void; /** 画像を選んだ */ onPhoto: (id: number, f: File) => void }) {
  const kept = stateOf(n, shelf);
  const box = boxOf(n), wires = liveWires(effect).filter((w) => w.to === n.id), mark = (s: string) => `${n.id} ${s}`;
  const set = (a: Arg, v: Value, s = a.name) => onEdit((e) => setValue(e, n.id, a, v), mark(s));
  const rename = (name: string) => onEdit((e) => setNode(e, n.id, { name: freeName(name, e.nodes.filter((x) => x.id !== n.id).map((x) => x.name), "") }), mark("名前"));
  return (
    <div className="box">
      <NameInput label={tr("箱の名前")} name={n.name} onName={rename} />
      {box.about && <p className="about">{box.about.startsWith(`${n.name}：`) ? box.about.slice(n.name.length + 1) : box.about}</p>}
      {readsSound(n.code) && <HearSound effect={effect} node={n} />}
      <SeeCamera effect={effect} node={n} />
      {(box.inputs.length > 0 || box.args.some((a) => a.role === "photo")) && <h2>{tr("変えられる値")}</h2>}
      {box.args.filter((a) => a.role === "photo").map((a) => <Row key={a.name} arg={a}>
        <PhotoInput label={a.label} now={photoOf(n)} onFile={(f) => onPhoto(n.id, f)} onClear={() => onEdit((e) => { const { [PHOTO]: _, ...values } = nodeOf(e, n.id)!.values; return setNode(e, n.id, { values }); }, mark("画像を外す"))} />
      </Row>)}
      {box.inputs.map((a) => {
        const w = wires.find((x) => x.slot === a.name), now = valueOf(n, a);
        if (w) {
          const from = nodeOf(effect, w.from)!, out = boxOf(from).outputs.find((o) => o.name === w.out)!;
          return (
            <Row key={a.name} arg={a}>
              <div className={`from ${a.type}`}><button className="link" onClick={() => onPick(from.id)}>← {from.name}{boxOf(from).outputs.length > 1 && `．${out.label}`}</button>
                <button className="small magenta" aria-label={tr`${a.label}の線を外す`} onClick={() => onEdit((e) => cut(e, w), "線を外す")}>{tr("外す")}</button></div>
              {a.type === "number" && <>
                <div className="ends"><span>{tr("0 のとき")}</span><Slider label={tr`${a.label} 0 のとき`} min={a.min} max={a.max} value={Number(now)} onChange={(v) => set(a, v)} /></div>
                <div className="ends"><span>{tr("1 のとき")}</span><Slider label={tr`${a.label} 1 のとき`} min={a.min} max={a.max} value={toOf(n, a)} onChange={(v) => onEdit((e) => setTo(e, n.id, a.name, v), mark(a.name + " 1"))} /></div>
              </>}
            </Row>
          );
        }
        if (a.type === "image") return <Row key={a.name} arg={a}><div className="from none">{tr("（つながっていません）")}</div></Row>;
        return <Row key={a.name} arg={a} onReset={now === a.def ? undefined : () => set(a, a.def, tr`${a.name} を戻す`)}><Input arg={a} value={now} onChange={(v) => set(a, v)} /></Row>;
      })}
      {/* 値を動かした瞬間に出るので、スライダーがずれないように、下に置く */}
      {kept.is === "in" && <div className="keepbox"><span className="about">{tr("✓ 道具箱に入っています")}</span>
        <button className="small" data-tip={tr("人に渡す\nこの箱だけを、HTML のファイルに書き出します")} onClick={() => onGive(kept.old)}>{tr("箱だけを書き出す")}</button></div>}
      {kept.is === "new" && <div className="keepbox"><button data-tip={tr("道具箱に入れる\nいまの値のまま、ほかのエフェクトでも使えるようになります。箱を道具箱へ引っぱっても、同じです")} onClick={() => onKeep()}>{tr("＋ 道具箱に入れる")}</button></div>}
      {kept.is === "old" && <div className="keepbox">
        <button className="small" data-tip={tr("道具箱に入っている前のものを、いまの箱に替える\n作ったエフェクトは変わりません")} onClick={() => onKeep(kept.old)}>{tr`道具箱の「${kept.old.name}」を、これに替える`}</button>
        <button className="small" onClick={() => onKeep()}>{tr("別の箱として入れる")}</button></div>}
    </div>
  );
}

/** 何も選んでいないとき */
export function Hints() {
  const view = useView(), place = (id: string) => tr(CATS[groupOf(partOf(id)!, view)][1]), name = (id: string) => named(partOf(id)!, view).name;
  return <div className="box">
    <h1>{tr("改造してみよう")}</h1>
    <ol>
      <li>{tr("箱をクリックして、スライダーを動かす")}</li>
      <li>{tr`道具箱の「${place("box:kaleido")}」にある「${name("box:kaleido")}」を引っぱって、太い線の上に落とす`}</li>
      <li>{tr`「${place("box:key")}」にある「${name("box:key")}」を足し、● はじけ を、ほかの箱の ● につないで、キーを叩く`}</li>
    </ol>
    <p className="about">{tr("口（■ ● ◆）から線を引いて、何もない所で放すと、つながる箱だけが並びます。")}</p>
    <p className="about">{tr("「画面」の箱を選ぶと、いつ消えるか（出し方）を変えられます。")}</p>
    <p className="about">{tr("気に入った箱は、道具箱へ引っぱって放すと「わたしの箱」に入り、ほかのエフェクトでも使えます。")}</p>
    <p className="about">{tr("分からない言葉は、マウスを乗せると説明が出ます。")}</p>
    <p className="about">{tr("枠の境目を引っぱると大きさが、「箱のコード」などの見出しを引っぱると置き場所が変わります。")}</p>
  </div>;
}

/** 出し方（ADR 0012 判断1）。「画面」の箱を選んだときに出す（ADR 0022） */
export function ShowPanel({ effect, onEdit }: { effect: Mine; onEdit: Edit }) {
  const how = howOf(effect, effect.show), show = (part: Partial<Mine["show"]>, mark: string) => onEdit((e) => ({ ...e, show: { ...e.show, ...part } }), mark);
  return (
    <div className="box">
      <h1>{tr("画面")}</h1>
      <p className="about">{tr("できあがった絵が、ここから画面に出ます。")}</p>
      <h2>{tr("出し方")}</h2>
      <select aria-label={tr("出し方")} value={how.mode} onChange={(e) => show({ mode: e.target.value as Mode }, "出し方")}>
        {(Object.keys(MODES) as Mode[]).filter((m) => m !== "self" || how.usesClose).map((m) => <option key={m} value={m}>{tr(MODES[m])}</option>)}
      </select>
      {how.mode === "once" && <Row arg={{ name: "", label: tr("消えるまでの秒"), tip: tr("最後に叩いてから、消え始めるまで") }}><Slider label={tr("消えるまでの秒")} min={0.5} max={30} value={how.seconds} onChange={(seconds) => show({ seconds }, "秒")} /></Row>}
      {how.usesEnd && !how.usesClose && <Row arg={{ name: "", label: tr("終わりの演出の秒"), tip: tr("消えるときの動きを見せる長さ") }}><Slider label={tr("終わりの演出の秒")} min={0.1} max={10} value={how.outSeconds} onChange={(out) => show({ out }, "終わりの秒")} /></Row>}
    </div>
  );
}

export function Row({ arg: a, onReset, children }: { arg: { name: string; label: string; tip: string; type?: Arg["type"] }; onReset?: () => void; children: ReactNode }) {
  return (
    <div className="value">
      <div className="head">
        {a.type && a.type !== "text" && <i className={`shape ${a.type}`} />}
        <b>{a.label}</b>{a.tip && <span>{a.tip}</span>}
        {onReset && <button className="small" aria-label={tr`${a.label}を、初めの値に戻す`} title={tr("初めの値に戻す")} onClick={onReset}>↺</button>}
      </div>
      {children}
    </div>
  );
}
function Input({ arg: a, value, onChange }: { arg: Arg; value: string | number; onChange: (v: string | number) => void }) {
  if (a.type === "number") return <Slider label={a.label} min={a.min} max={a.max} value={Number(value)} onChange={onChange} />;
  return <input type={a.type} aria-label={a.label} value={value} onChange={(e) => onChange(e.target.value)} />;
}
/** 使う人の画像を選ぶところ（ADR 0054） */
function PhotoInput({ label, now, onFile, onClear }: { label: string; now: string | null; onFile: (f: File) => void; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="photo">
      <img src={now ?? SAMPLE_PHOTO} alt={now ? tr("選んだ画像") : tr("見本の画像")} draggable={false} />
      <div>
        <button className={now ? "small" : "small yellow"} onClick={() => input.current!.click()}>{now ? tr("別の画像に替える") : tr("画像を選ぶ")}</button>
        {now && <button className="small magenta" onClick={onClear}>{tr("外す")}</button>}
        <span>{now ? tr("ここに放り込んでも、替えられます") : tr("いまは見本です。ここに放り込んでも入ります")}</span>
      </div>
      <input ref={input} type="file" accept="image/*" hidden aria-label={tr`${label}のファイル`} onChange={(e) => { const [f] = e.target.files ?? []; e.target.value = ""; if (f) onFile(f); }} />
    </div>
  );
}
export function Slider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="slider">
      <input type="range" aria-label={label} min={min} max={max} step="any" value={value} onChange={(e) => onChange(snap(min, max, Number(e.target.value)))} />
      <output>{value}</output>
    </div>
  );
}
