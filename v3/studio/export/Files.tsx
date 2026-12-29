// 人に渡すファイル（ADR 0014・0030・0031）：書き出したあとの知らせと、もらったファイルの入れ口。
import { useEffect, useRef, useState } from "react";
import type { Secret } from "../../engine/secrets";
import type { Exported, OpenHow } from "../backend";
import { tr } from "../common/tr";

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
    <dialog ref={dialog} className="exported" aria-label={tr("書き出しました")} onClose={onClose}>
      <h1>{tr("書き出しました")}</h1>
      <p>{tr`「${made.folder}」のフォルダに、`}<b>{made.file}</b>{tr(" を作りました。このファイル1つだけで動きます。")}</p>
      <div className="row">
        <button className="yellow" onClick={() => onOpen("browser")}>{tr("ブラウザで開く")}</button>
        <button onClick={() => onOpen("folder")}>{tr("入っているフォルダを開く")}</button>
      </div>
      {secrets.length > 0 && <div className="keysout">
        <p><b>{tr`鍵（API キー）らしい文字を、${secrets.length}つ抜いておきました。`}</b>{tr("何もしなくて大丈夫です。手元の")}{box ? tr("箱") : tr("エフェクト")}{tr("は変わっていません。もらった人には、自分の鍵が要ることを知らせます。")}</p>
        <ul>{secrets.map((s) => <li key={s.text}>{s.name}{s.service && !s.name.includes(s.service) && `（${s.service}）`}：{shorten(s.text)} <button className="small" onClick={() => onKeep(s)}>{tr("これは鍵ではない。入れて書き出し直す")}</button></li>)}</ul>
      </div>}
      <h2>{tr("このファイルでできること")}</h2>
      <ul>
        <li><b>{tr("人に渡す")}</b>{tr("：ダブルクリックするとブラウザで")}{box ? tr("、見本が動いて、コードが読めます") : tr("動きます")}{tr("。ScenePlus+ は要りません")}</li>
        <li><b>{tr("中身を見る・変える")}</b>{tr("：メモ帳で開くと、コードが読めます。")}{!html && tr("上のほうの「変えて遊べる値」を書き換えて保存すると、変わります")}</li>
        {html ? <li><b>{tr("ScenePlus+ に入れる")}</b>{tr("：画面に放り込むと、同じエフェクトになります")}</li> : box ? <li><b>{tr("道具箱に入れる")}</b>{tr("：ScenePlus+ の画面に放り込むと、道具箱の「わたしの箱」に入って、自分のエフェクトに使えます")}</li>
          : <li><b>{tr("箱に戻す")}</b>{tr("：ScenePlus+ の画面に放り込むと、箱に戻って続きを作れます")}</li>}
      </ul>
      <div className="row"><span className="space" /><button onClick={() => dialog.current!.close()}>{tr("閉じる")}</button></div>
    </dialog>
  );
}

/** 値のほかも、手で直してあるファイルを開いたとき。onPlain：直したままの HTML として動かす（ADR 0014 判断2） */
export function TouchedDialog({ name, box, onTake, onPlain, onClose }: { name: string; box: boolean; onTake: () => void; onPlain: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} aria-label={tr("手で直したファイル")} onClose={onClose}>
      <h1>{tr("手で直してあるファイルです")}</h1>
      {box ? <>
        <p>{tr`「${name}」は、書き出したあとに、コードなどが直されています。道具箱に入れると、`}<b>{tr("「変えて遊べる値」は残りますが、ほかに直したところは消えて")}</b>{tr("、書き出したときの箱になります。")}</p>
        <p className="about">{tr("ファイルはそのまま残ります。直したところを残したいときは、直したコードを、箱のコードに貼ってください。")}</p>
      </> : <>
        <p>{tr`「${name}」は、書き出したあとに、コードなどが直されています。どちらかを選んでください。ファイルはそのまま残ります。`}</p>
        <ul>
          <li><b>{tr("直したまま動かす")}</b>{tr("：いまの見た目のまま使えます。箱をつなぎ替えることは、できません")}</li>
          <li><b>{tr("箱に戻す")}</b>{tr("：つなぎ替えて改造できます。「変えて遊べる値」は残りますが、ほかに直したところは消えます")}</li>
        </ul>
      </>}
      <div className="row"><button onClick={() => dialog.current!.close()}>{tr("やめる")}</button><span className="space" />
        {!box && <button onClick={onTake}>{tr("箱に戻す")}</button>}<button className="yellow" onClick={box ? onTake : onPlain}>{box ? tr("道具箱に入れる") : tr("直したまま動かす")}</button></div>
    </dialog>
  );
}

/** 道具箱に入れたい箱と同じ名前で、中身の違う箱が、もうあるとき（ADR 0031 判断3・0044 判断2）。given：人にもらった箱 */
export function SameNameDialog({ name, given, onReplace, onBoth, onClose }: { name: string; given: boolean; onReplace: () => void; onBoth: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} aria-label={tr("同じ名前の箱")} onClose={onClose}>
      <h1>{tr("同じ名前の箱があります")}</h1>
      <p>{tr`道具箱に、中身の違う「${name}」がもうあります。どちらを選んでも、作ったエフェクトは変わりません。`}</p>
      <div className="row"><button onClick={() => dialog.current!.close()}>{tr("やめる")}</button><span className="space" /><button onClick={onReplace}>{given ? tr("もらった箱") : tr("いまの箱")}{tr("に替える")}</button><button className="yellow" onClick={onBoth}>{tr("別の箱として入れる")}</button></div>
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
    <button className="small" data-tip={tr("もらったファイルを入れる\nScenePlus+ で書き出した HTML は、箱に戻ります。ふつうの HTML（ゲームや AI の作ったページなど）は、まるごと1つのエフェクトになります。画像は、画像を出すエフェクトになります。画面に放り込んでも入ります")} onClick={() => input.current!.click()}>{tr("もらったファイルを入れる")}</button>
    <input ref={input} type="file" accept=".html,.htm,image/*" hidden aria-label={tr("もらったファイル")} onChange={(e) => { const [f] = e.target.files ?? []; e.target.value = ""; if (f) onFile(f); }} />
  </>;
}
