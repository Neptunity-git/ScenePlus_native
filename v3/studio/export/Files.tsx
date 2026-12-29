// 人に渡すファイル（ADR 0014・0030・0031）：書き出したあとの知らせと、もらったファイルの入れ口。
import { useEffect, useRef, useState } from "react";
import type { Secret } from "../../engine/secrets";
import type { Exported, OpenHow } from "../backend";

const shorten = (s: string) => `${s.slice(0, 4)}…${s.slice(-2)}`;
type OutProps = {
  made: Exported;
  /** 箱1つを書き出した */
  box: boolean;
  /** HTML をまるごとエフェクトにしたもの。値の表も、箱も無い */
  html: boolean;
  /** 抜いた鍵 */
  secrets: Secret[];
  onOpen: (how: OpenHow) => void;
  /** これは鍵ではないので、入れて書き出し直す */
  onKeep: (s: Secret) => void;
  onClose: () => void;
};
export function ExportedDialog({ made, box, html, secrets, onOpen, onKeep, onClose }: OutProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} className="exported" aria-label="書き出しました" onClose={onClose}>
      <h1>書き出しました</h1>
      <p>「{made.folder}」のフォルダに、<b>{made.file}</b> を作りました。このファイル1つだけで動きます。</p>
      <div className="row">
        <button className="yellow" onClick={() => onOpen("browser")}>ブラウザで開く</button>
        <button onClick={() => onOpen("folder")}>入っているフォルダを開く</button>
      </div>
      {secrets.length > 0 && <div className="keysout">
        <p><b>鍵（API キー）らしい文字を、{secrets.length}つ抜いておきました。</b>何もしなくて大丈夫です。手元の{box ? "箱" : "エフェクト"}は変わっていません。もらった人には、自分の鍵が要ることを知らせます。</p>
        <ul>{secrets.map((s) => <li key={s.text}>{s.name}{s.service && !s.name.includes(s.service) && `（${s.service}）`}：{shorten(s.text)} <button className="small" onClick={() => onKeep(s)}>これは鍵ではない。入れて書き出し直す</button></li>)}</ul>
      </div>}
      <h2>このファイルでできること</h2>
      <ul>
        <li><b>人に渡す</b>：ダブルクリックするとブラウザで{box ? "、見本が動いて、コードが読めます" : "動きます"}。ScenePlus+ は要りません</li>
        <li><b>中身を見る・変える</b>：メモ帳で開くと、コードが読めます。{!html && "上のほうの「変えて遊べる値」を書き換えて保存すると、変わります"}</li>
        {html ? <li><b>ScenePlus+ に入れる</b>：画面に放り込むと、同じエフェクトになります</li> : box ? <li><b>道具箱に入れる</b>：ScenePlus+ の画面に放り込むと、道具箱の「わたしの箱」に入って、自分のエフェクトに使えます</li>
          : <li><b>箱に戻す</b>：ScenePlus+ の画面に放り込むと、箱に戻って続きを作れます</li>}
      </ul>
      <div className="row"><span className="space" /><button onClick={() => dialog.current!.close()}>閉じる</button></div>
    </dialog>
  );
}

/** 値のほかも、手で直してあるファイルを開いたとき。onPlain：直したままの HTML として動かす（ADR 0014 判断2） */
export function TouchedDialog({ name, box, onTake, onPlain, onClose }: { name: string; box: boolean; onTake: () => void; onPlain: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} aria-label="手で直したファイル" onClose={onClose}>
      <h1>手で直してあるファイルです</h1>
      {box ? <>
        <p>「{name}」は、書き出したあとに、コードなどが直されています。道具箱に入れると、<b>「変えて遊べる値」は残りますが、ほかに直したところは消えて</b>、書き出したときの箱になります。</p>
        <p className="about">ファイルはそのまま残ります。直したところを残したいときは、直したコードを、箱のコードに貼ってください。</p>
      </> : <>
        <p>「{name}」は、書き出したあとに、コードなどが直されています。どちらかを選んでください。ファイルはそのまま残ります。</p>
        <ul>
          <li><b>直したまま動かす</b>：いまの見た目のまま使えます。箱をつなぎ替えることは、できません</li>
          <li><b>箱に戻す</b>：つなぎ替えて改造できます。「変えて遊べる値」は残りますが、ほかに直したところは消えます</li>
        </ul>
      </>}
      <div className="row"><button onClick={() => dialog.current!.close()}>やめる</button><span className="space" />
        {!box && <button onClick={onTake}>箱に戻す</button>}<button className="yellow" onClick={box ? onTake : onPlain}>{box ? "道具箱に入れる" : "直したまま動かす"}</button></div>
    </dialog>
  );
}

/** 道具箱に入れたい箱と同じ名前で、中身の違う箱が、もうあるとき（ADR 0031 判断3・0044 判断2）。given：人にもらった箱 */
export function SameNameDialog({ name, given, onReplace, onBoth, onClose }: { name: string; given: boolean; onReplace: () => void; onBoth: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} aria-label="同じ名前の箱" onClose={onClose}>
      <h1>同じ名前の箱があります</h1>
      <p>道具箱に、中身の違う「{name}」がもうあります。どちらを選んでも、作ったエフェクトは変わりません。</p>
      <div className="row"><button onClick={() => dialog.current!.close()}>やめる</button><span className="space" /><button onClick={onReplace}>{given ? "もらった箱" : "いまの箱"}に替える</button><button className="yellow" onClick={onBoth}>別の箱として入れる</button></div>
    </dialog>
  );
}

/** 画面のどこに放り込んでも、ファイルを受け取る。受け取らないと、画面がそのファイルに移ってしまう。戻り値は、いま上に持ってきているか */
export function useFileDrop(onFile: (f: File) => void): boolean {
  const [over, setOver] = useState(false), take = useRef(onFile);
  take.current = onFile;
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files"), free = () => !document.querySelector("dialog[open]");
    const onOver = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = free() ? "copy" : "none";
      setOver(free());
    };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const onDrop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      setOver(false);
      const [file] = e.dataTransfer!.files;
      if (file && free()) take.current(file);
    };
    addEventListener("dragover", onOver, true);
    addEventListener("dragleave", onLeave);
    addEventListener("drop", onDrop, true);
    return () => {
      removeEventListener("dragover", onOver, true);
      removeEventListener("dragleave", onLeave);
      removeEventListener("drop", onDrop, true);
    };
  }, []);
  return over;
}

/** もらったファイルを選ぶボタン */
export function OpenFile({ onFile }: { onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <button className="small" data-tip={"もらったファイルを入れる\nScenePlus+ で書き出した HTML は、箱に戻ります。ふつうの HTML（ゲームや AI の作ったページなど）は、まるごと1つのエフェクトになります。画像は、画像を出すエフェクトになります。画面に放り込んでも入ります"} onClick={() => input.current!.click()}>もらったファイルを入れる</button>
    <input ref={input} type="file" accept=".html,.htm,image/*" hidden aria-label="もらったファイル" onChange={(e) => { const [f] = e.target.files ?? []; e.target.value = ""; if (f) onFile(f); }} />
  </>;
}
