// コントロールパネル（ADR 0018）。上にキーボード、下にエフェクトの一覧。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Effect } from "../engine/effect";
import { SAMPLES } from "../engine/samples";
import type { Backend, Board, Busy, PanelStart, Settings } from "./backend";
import * as b from "./board";
import { Detail } from "./Detail";
import { Header } from "./Header";
import { Keyboard } from "./Keyboard";
import { nameOf, ORDER } from "./keys";
import { Monitor, type MonitorHandle } from "./Monitor";
import { SetBar } from "./SetBar";
import { SettingsDialog } from "./SettingsDialog";
import { Toast, type Note } from "./Toast";

/** 次の操作を待っている。key：割り当てるキー / effect：キーに入れるエフェクト（swap なら、いまのものと替える） */
export type Wait = { for: "key"; id: string } | { for: "effect"; code: string; swap: boolean } | null;
/** 右の欄に出しているもの */
export type Chosen = { code: string } | { id: string } | null;

const EFFECTS: Effect[] = SAMPLES;
export const effectOf = (id: string) => EFFECTS.find((e) => e.id === id);

export function App({ backend, start }: { backend: Backend; start: PanelStart }) {
  const [board, setBoard] = useState(start.board);
  const [settings, setSettings] = useState(start.settings);
  const [engine, setEngine] = useState(start.state);
  const [chosen, setChosen] = useState<Chosen>(null);
  const [wait, setWait] = useState<Wait>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [lit, setLit] = useState<ReadonlySet<string>>(new Set());
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, string>>(new Map());
  const [dialog, setDialog] = useState(false);
  const monitor = useRef<MonitorHandle>(null);

  const labels = useMemo(() => new Map(start.labels.map((l) => [l.code, l.label])), [start.labels]);
  const name = useCallback((code: string) => nameOf(code, labels.get(code) ?? code), [labels]);
  const say = useCallback((text: string, undo?: () => void) => setNote({ text, undo, n: Date.now() }), []);

  // ───── 割り当てを変える。変えるたびに保存される ─────
  const keep = useCallback((next: Board) => {
    setBoard(next);
    backend.setBoard(next).catch((e: Error) => say(`保存できませんでした：${e.message}`));
  }, [backend, say]);
  /** キーに置く。もう入っているキーなら、重なる（v2 と同じ）。swap なら、いまのものと替える。キーで出るものを返す */
  const put = (code: string, id: string, swap = false) => {
    const old = b.effectsOn(board, code), next = swap ? b.assign(board, code, [id]) : b.stack(board, code, id), ids = b.effectsOn(next, code);
    setWait(null);
    setChosen({ code });
    const key = `「${name(code)}」のキー`, effect = `「${effectOf(id)?.name}」`;
    if (next === board) say(`${effect}は、もう${key}に入っています`);
    else if (!old.length) { keep(next); say(`${key}に${effect}を割り当てました`); }
    else keepWithUndo(next, swap ? `${key}を${effect}に替えました` : `${key}に${effect}を重ねました（${ids.length}つ一緒に出ます）`);
    return ids;
  };
  /** 変えて、元に戻すボタンを出す */
  const keepWithUndo = (next: Board, text: string) => {
    const before = board;
    keep(next);
    say(text, () => keep(before));
  };
  const tryOut = (ids: string[]) => {
    backend.tryOut(ids, true);
    setTimeout(() => backend.tryOut(ids, false), 450);
  };

  // ───── 本体からの知らせ ─────
  useEffect(() => backend.listen({
    state: setEngine,
    key: (code, down) => setLit((l) => {
      const next = new Set(l);
      if (down) next.add(code); else next.delete(code);
      return next;
    }),
    problem: (p) => say(`「${effectOf(p.id)?.name ?? p.id}」が止まりました：${p.line ? `${p.line}行目 ` : ""}${p.text}`),
    full: (fullScreen) => setSettings((s) => ({ ...s, fullScreen })),
  }), [backend, say]);

  // ───── パネルの中でキーを使うときは、本体に知らせて、エフェクトを出さないようにする ─────
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const look = () => setTyping(!!document.activeElement?.matches("input, select, textarea"));
    const later = () => setTimeout(look);
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", later);
    };
  }, []);
  const busy: Busy = wait?.for === "key" ? "picking" : typing || dialog ? "typing" : "no";
  useEffect(() => backend.setBusy(busy), [backend, busy]);
  useEffect(() => {
    if (!wait) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setWait(null);
      if (wait.for !== "key" || e.ctrlKey || e.altKey || e.metaKey || e.repeat || !labels.has(e.code)) return;
      e.preventDefault();
      tryOut(put(e.code, wait.id)); // 割り当てたものが、そのまま画面に出る
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  });

  // 一覧の小さな絵は、隔離した小窓の中で1枚ずつ作る
  const makeThumbs = useCallback(async (m: MonitorHandle) => {
    for (const e of EFFECTS) {
      const png = await m.shot(e);
      if (png) setThumbs((t) => new Map(t).set(e.id, URL.createObjectURL(new Blob([png], { type: "image/png" }))));
    }
  }, []);

  const pickKey = (code: string) => {
    if (wait?.for === "key") return void put(code, wait.id);
    setWait(null);
    setChosen({ code });
  };
  const pickEffect = (id: string) => {
    if (wait?.for === "effect") return void put(wait.code, id, wait.swap);
    setWait(null);
    setChosen({ id });
  };
  const shown = !chosen ? [] : "id" in chosen ? [chosen.id] : b.effectsOn(board, chosen.code);
  const saveSettings = (s: Settings) => {
    setSettings(s);
    backend.setSettings(s).catch((e: Error) => say(`保存できませんでした：${e.message}`));
  };

  return (
    <div className="panel">
      <Header backend={backend} engine={engine} full={settings.fullScreen} toggleKey={settings.toggleKey} onSettings={() => setDialog(true)} />
      <section className="desk">
        <SetBar board={board} onGo={(i) => { setWait(null); setChosen(null); keep(b.goSet(board, i)); }} onAdd={() => { setWait(null); setChosen(null); keep(b.addSet(board)); }}
          onRename={(n) => keep(b.rename(board, n))} onClear={() => keepWithUndo(b.clearKeys(board), `「${b.setNow(board).name}」のキーを、全部外しました`)}
          onDrop={() => { setChosen(null); keepWithUndo(b.dropSet(board), `「${b.setNow(board).name}」を消しました`); }} />
        <p className={wait ? "say wait" : "say"} role="status">
          {!wait && <>絵の付いたキーを叩くと、画面に出ます。エフェクトをキーに引っぱると割り当てられ、同じキーに置くほど重なります。{HOW_TO_HIDE[settings.toggleKey]}</>}
          {wait?.for === "key" && <>「{effectOf(wait.id)?.name}」を出したいキーを、押してください（下のキーをクリックしても OK）</>}
          {wait?.for === "effect" && <>「{name(wait.code)}」のキーに{wait.swap ? "入れる" : "重ねる"}エフェクトを、下の一覧から選んでください</>}
          {wait && <button className="small" onClick={() => setWait(null)}>やめる</button>}
        </p>
        <Keyboard board={board} labels={labels} thumbs={thumbs} lit={lit} chosen={chosen && "code" in chosen ? chosen.code : null} stopped={engine.why === "stopped"}
          onPick={pickKey} onDropEffect={(code, id) => void put(code, id)} onDropKey={(from, to) => { setWait(null); setChosen({ code: to }); keep(b.swap(board, from, to)); }} />
      </section>
      <main className="list" aria-label="エフェクト">
        <h2>見本</h2>
        <div className="cards">
          {EFFECTS.map((e) => {
            const keys = b.keysOf(board, e.id, ORDER).map((c) => labels.get(c) ?? c);
            return (
              <button key={e.id} className={chosen && "id" in chosen && chosen.id === e.id ? "card chosen" : "card"} draggable onClick={() => pickEffect(e.id)}
                onDragStart={(ev) => ev.dataTransfer.setData("text/x-effect", e.id)}>
                <span className="face" style={{ backgroundImage: thumbs.has(e.id) ? `url(${thumbs.get(e.id)})` : undefined }}>
                  {keys.length > 0 && <span className="keys">{keys.slice(0, 5).join(" ")}{keys.length > 5 && " …"}</span>}
                </span>
                <span className="name">{e.name}</span>
              </button>
            );
          })}
        </div>
      </main>
      <aside className="side">
        <Monitor ref={monitor} page={backend.boxes} effects={EFFECTS} shown={shown} onReady={makeThumbs} />
        <Detail board={board} thumbs={thumbs} chosen={chosen} name={name} stopped={engine.why === "stopped"} onTry={tryOut}
          onAskKey={(id) => { (document.activeElement as HTMLElement | null)?.blur(); setWait({ for: "key", id }); }}
          onAskEffect={(code, swap) => setWait({ for: "effect", code, swap })}
          onOrder={(code, ids) => keepWithUndo(b.setLayers(board, code, ids), `「${effectOf(ids[0]!)?.name}」が一番手前になりました`)}
          onRemove={(code, id) => keepWithUndo(b.assign(board, code, b.effectsOn(board, code).filter((x) => x !== id)), `「${name(code)}」から「${effectOf(id)?.name}」を外しました`)} />
      </aside>
      {dialog && <SettingsDialog backend={backend} settings={settings} onSave={saveSettings} onClose={() => setDialog(false)}
        onReset={async () => { keepWithUndo(await backend.firstBoard(), "割り当てを、最初に戻しました"); setChosen(null); setDialog(false); }} />}
      <Toast note={note} onClose={() => setNote(null)} />
    </div>
  );
}

export const HOW_TO_HIDE: Record<Settings["toggleKey"], string> = {
  ctrl: "Ctrl を2回続けて押すと、この画面を出し入れできます。",
  rightCtrl: "右の Ctrl を2回続けて押すと、この画面を出し入れできます。",
  ctrlAltSpace: "Ctrl+Alt+スペースで、この画面を出し入れできます。",
  none: "",
};
