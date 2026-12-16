// 作る画面（ADR 0010・ADR 0018 判断1）。いまは、変えられる値と、出し方だけ。ノードとコードは次に作る。
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { howOf, readArgs, type Arg, type Mode } from "../engine/effect";
import type { Mine } from "./backend";
import { setValue, snap, valueOf, type Saving } from "./effects";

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
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const done = () => {
    if (text.trim() && text.trim() !== name) onName(text.trim());
    else setText(name);
  };
  const state = untouched ? "見本です。どこかを変えると、あなたのコピーとして残ります（見本はそのまま）"
    : { saved: "保存してあります（変えると、自動で保存されます）", waiting: "保存しています…", failed: "まだ保存できていません" }[saving];
  return (
    <section className="makebar" aria-label="作る画面">
      <button onClick={onHome}>◀ コントロールパネル</button>
      <input type="text" aria-label="エフェクトの名前" maxLength={40} value={text} onChange={(e) => setText(e.target.value)} onBlur={done}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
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

/** 変えられる値の欄。mark は、どこを変えたか（続けて変えたぶんを、1回で戻せるようにまとめる印） */
export function Values({ effect, onChange }: { effect: Mine; onChange: (next: Mine, mark: string) => void }) {
  const args = useMemo(() => readArgs(effect.code) ?? [], [effect.code]), how = howOf(args, effect.show);
  const show = (part: Partial<Mine["show"]>, mark: string) => onChange({ ...effect, show: { ...effect.show, ...part } }, mark);
  return (
    <div className="values">
      <h2>変えられる値</h2>
      {args.filter((a) => !a.given).map((a) => {
        const now = valueOf(effect, a), set = (v: Mine["values"][string]) => onChange(setValue(effect, a, v), a.name);
        return (
          <Row key={a.name} label={a.label} tip={a.tip} onReset={now === a.def ? undefined : () => onChange(setValue(effect, a, a.def), `${a.name} を戻す`)}>
            <Input arg={a} value={now} onChange={set} />
          </Row>
        );
      })}
      <h2>出し方</h2>
      <select aria-label="出し方" value={how.mode} onChange={(e) => show({ mode: e.target.value as Mode }, "出し方")}>
        {(Object.keys(MODES) as Mode[]).filter((m) => m !== "self" || how.usesClose).map((m) => <option key={m} value={m}>{MODES[m]}</option>)}
      </select>
      {how.mode === "once" && <Row label="消えるまでの秒" tip="最後に叩いてから、消え始めるまで"><Slider label="消えるまでの秒" min={0.5} max={30} value={how.seconds} onChange={(seconds) => show({ seconds }, "秒")} /></Row>}
      {how.usesEnd && !how.usesClose && <Row label="終わりの演出の秒" tip="消えるときの動きを見せる長さ"><Slider label="終わりの演出の秒" min={0.1} max={10} value={how.outSeconds} onChange={(out) => show({ out }, "終わりの秒")} /></Row>}
    </div>
  );
}
function Row({ label, tip, onReset, children }: { label: string; tip: string; onReset?: () => void; children: ReactNode }) {
  return (
    <div className="value">
      <div className="head">
        <b>{label}</b>{tip && <span>{tip}</span>}
        {onReset && <button className="small" aria-label={`${label}を、初めの値に戻す`} title="初めの値に戻す" onClick={onReset}>↺</button>}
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
