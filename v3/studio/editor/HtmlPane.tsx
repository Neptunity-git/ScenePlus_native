// HTML をまるごとエフェクトにしたものを、作る画面で開いたときの欄（ADR 0036）：コードと、設定。道具を取り込む流れも、ここにある。
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { howOf, MODES, type Effect, type Mode } from "../../engine/effect";
import type { PageNote } from "../../engine/page-messages";
import type { Backend, Mine } from "../backend";
import { CodeArea, isKeyword } from "../code/CodeArea";
import { shortUrl, toolsIn } from "../ask/html";
import { Row, Slider, type Edit } from "./Make";
import type { MonitorHandle } from "../common/Monitor";
import { tr } from "../common/tr";

/** 足りない道具を調べ直す回数 */
const ROUNDS = 6;
/** ページが使う道具（three.js など）を、この PC にしまう。ページからは、しまってあるものしか読めない。
 * 書いてある住所を取り込んでから、見えない所で開いてみて、足りなかったものを足していく */
export function useTools(backend: Backend, monitor: RefObject<MonitorHandle | null>, say: (text: string) => void, onDone: (e: Effect) => void) {
  const [taking, setTaking] = useState<string | null>(null), line = useRef(Promise.resolve()), told = useRef(onDone);
  told.current = onDone;
  const bring = useCallback(async (e: Effect) => {
    setTaking(e.id);
    say(tr("道具（three.js など）を、この PC に取り込んでいます…"));
    const got = new Set<string>(), failed = new Map<string, string>(), take = async (html: string | null) => {
      const t = await backend.takeTools(html);
      t.got.forEach((u) => { got.add(u); failed.delete(u); });
      t.failed.forEach((f) => failed.set(f.url, f.why));
      return t.got.length;
    };
    try {
      await take(e.html!.text);
      await backend.watchTools(true);
      for (let i = 0; i < ROUNDS; i++) {
        await monitor.current?.visit(e, 1.5);
        if (!(await take(null))) break;
      }
      const [first] = failed;
      say(first ? tr`取り込めない道具がありました：${shortUrl(first[0])}（${first[1]}）` : got.size ? tr`道具を取り込みました（ファイル ${got.size}つ）。もう、ネットが無くても動きます` : tr("道具は、もう全部取り込んであります"));
    } catch (why) {
      say(tr`道具を取り込めませんでした：${(why as Error).message}`);
    } finally {
      await backend.watchTools(false).catch(() => {});
      setTaking(null);
    }
    monitor.current?.reopen(e.id);
    told.current(e);
  }, [backend, monitor, say]);
  /** 1つずつ、順に取り込む */
  return { taking, bring: useCallback((e: Effect) => { line.current = line.current.then(() => bring(e)); }, [bring]) };
}

/** これより長いと、色を付けると重くなるので、ふつうの欄にする（文字の数） */
const LONG = 60_000;
/** 打つ手を止めてから、動かすまで（ミリ秒） */
const CALM = 700;

export function HtmlCode({ effect, notes, onText }: { effect: Mine; notes: PageNote[]; onText: (text: string) => void }) {
  const code = effect.html!.text, [text, setText] = useState(code), sent = useRef(code), timer = useRef(0);
  useEffect(() => { if (code !== sent.current) { sent.current = code; setText(code); } }, [code]);
  const send = (s: string) => { clearTimeout(timer.current); if (s === sent.current) return; sent.current = s; onText(s); };
  const now = useRef(text);
  now.current = text;
  useEffect(() => () => send(now.current), []);
  const bad = new Set(notes.filter((n) => n.is === "error" && n.line > 0).map((n) => n.line));
  return <>
    <div className="codehead"><b>HTML</b><span>{tr("書き換えると、すぐに開き直します（")}{text.split("\n").length}{tr("行）")}</span></div>
    {text.length <= LONG ? <CodeArea label="HTML" text={text} bad={bad} paint={(t) => (isKeyword(t.text) ? "word" : undefined)} suggest={() => null} onType={setText} onCalm={() => send(now.current)} />
      : <textarea className="longcode" aria-label="HTML" spellCheck={false} wrap="off" value={text} onBlur={() => send(text)}
        onChange={(e) => { const s = e.target.value; setText(s); clearTimeout(timer.current); timer.current = window.setTimeout(() => send(s), CALM); }} />}
  </>;
}

type Props = {
  effect: Mine;
  notes: PageNote[];
  /** 道具を取り込んでいるところ */
  taking: boolean;
  onEdit: Edit;
  onTakeTools: () => void;
};
export function HtmlPanel({ effect, notes, taking, onEdit, onTakeTools }: Props) {
  const how = howOf(effect, effect.show), tools = toolsIn(effect.html!.text), show = (part: Partial<Mine["show"]>, mark: string) => onEdit((e) => ({ ...e, show: { ...e.show, ...part } }), mark);
  // 止めた通信は、読めなかったファイルとしても届くので、片方だけに出す
  const host = (n: PageNote) => { try { return new URL(n.text).hostname; } catch { return n.text; } }, blocked = [...new Set(notes.filter((n) => n.is === "blocked").map(host))];
  const missing = notes.filter((n) => n.is === "missing" && !blocked.includes(host(n))), wrong = notes.filter((n) => n.is === "error");
  return (
    <div className="box htmlpanel">
      <h2>{tr("出し方")}</h2>
      <select aria-label={tr("出し方")} value={how.mode} onChange={(e) => show({ mode: e.target.value as Mode }, "出し方")}>
        {(Object.keys(MODES) as Mode[]).filter((m) => m !== "self" || how.usesClose).map((m) => <option key={m} value={m}>{tr(MODES[m])}</option>)}
      </select>
      {how.mode === "once" && <Row arg={{ name: "", label: tr("消えるまでの秒"), tip: tr("最後に叩いてから、消え始めるまで") }}><Slider label={tr("消えるまでの秒")} min={0.5} max={60} value={how.seconds} onChange={(seconds) => show({ seconds }, "秒")} /></Row>}
      <label className="check"><input type="checkbox" checked={effect.html!.clear} onChange={(e) => onEdit((now) => ({ ...now, html: { ...now.html!, clear: e.target.checked } }), "背景")} />
        <span><b>{tr("ページの背景を透明にする")}</b>{tr("うしろのデスクトップが見えます。canvas で塗ってある背景は、消えません")}</span></label>
      {wrong.length > 0 && <><h2>{tr("うまく動かないところ")}</h2>{wrong.slice(0, 4).map((n, i) => <p key={i} className="trouble">{n.line > 0 && tr`${n.line}行目：`}{n.text}</p>)}</>}
      {blocked.length > 0 && <p className="about">{tr`外と通信しようとしたので、止めました（${blocked.slice(0, 3).join("、")}）。エフェクトは、外と通信できません。何もしなくて大丈夫です。`}</p>}
      {(tools.length > 0 || taking || missing.length > 0) && <>
        <h2>{tr("取り込んだ道具")}</h2>
        {taking ? <p className="about" role="status">{tr("道具を取り込んでいます…")}</p> : <>
          <ul>{tools.slice(0, 8).map((u) => <li key={u}>{shortUrl(u)}</li>)}</ul>
          {missing.length > 0 ? <p className="trouble">{tr`読めなかったもの：${missing.slice(0, 4).map((n) => shortUrl(n.text)).join("、")}`}</p> : <p className="about">{tr("この PC にしまってあるので、ネットが無くても動きます。")}</p>}
          <button className="small" onClick={onTakeTools}>{tr("もう一度取り込む")}</button></>}
      </>}
      <p className="about">{tr("叩くと ")}<code>keydown</code>{tr("、離すと ")}<code>keyup</code>{tr(" がページに届きます。")}<code>close()</code>{tr(" を呼ぶと消えます。")}</p>
    </div>
  );
}
