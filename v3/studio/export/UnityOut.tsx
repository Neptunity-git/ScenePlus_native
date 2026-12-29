// Unity の .shader への書き出し（ADR 0033）：書き出したあとの知らせと、JavaScript の箱があって書き出せないときの案内。
import { useEffect, useRef } from "react";
import type { Exported, OpenHow } from "../backend";

export type UnityState = { name: string; made: Exported; fixed: string[]; /** ワールドの背景 */ sky?: boolean } | { name: string; why: string };
type Props = { s: UnityState; onOpen: (how: OpenHow) => void; /** 画像の書き出しへ進む */ onFrames: () => void; onClose: () => void };
export function UnityDialog({ s, onOpen, onFrames, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  const close = () => dialog.current!.close();
  if ("why" in s) return (
    <dialog ref={dialog} className="exported" aria-label="Unity には書き出せません" onClose={onClose}>
      <h1>このエフェクトは、.shader にできません</h1>
      <p>{s.why}。</p>
      <p><b>画像にすれば、Unity に持っていけます。</b>コマ割り画像を Unity の粒（Particle System）に入れると、パラパラ漫画のように動きます。</p>
      <p className="about">.shader にできるのは、HLSL の箱だけで作ったエフェクトです。道具箱の箱の多くは HLSL です。</p>
      <div className="row"><button onClick={close}>やめる</button><span className="space" /><button className="yellow" onClick={() => { close(); onFrames(); }}>画像に書き出す</button></div>
    </dialog>
  );
  return (
    <dialog ref={dialog} className="exported" aria-label="書き出しました" onClose={onClose}>
      <h1>書き出しました</h1>
      <p>「{s.made.folder}」のフォルダに、<b>{s.made.file}</b> を作りました。{s.sky ? "Unity のワールドを囲む、背景のシェーダーです。" : "Unity のシェーダーのファイルです。"}</p>
      <div className="row"><button className="yellow" onClick={() => onOpen("folder")}>入っているフォルダを開く</button></div>
      <h2>{s.sky ? "ワールドの背景にするには" : "Unity で動かすには"}</h2>
      <ol>
        <li>このファイルを、Unity の「Project」の Assets に放り込む</li>
        <li>Assets の中で右クリック →「Create」→「Material」。Material の「Shader」で「ScenePlus/{s.name}」を選ぶ</li>
        {s.sky ? <li>その Material を、Scene の画面の、何も無い空のところへ引っぱって放す。再生（▶）すると動きます</li>
          : <li>「GameObject」→「3D Object」→「Quad」で板を置き、その Material をのせる。再生（▶）すると動きます</li>}
      </ol>
      {s.sky ? <p>Material の「回す向き」で正面を、「動く速さ」で動きを変えられます。背景は画面の広い所を毎コマ計算するので、スマホや Quest では重いことがあります。</p>
      : <p>初めは、叩いたときの動きを自動で繰り返します。Material の「自動で繰り返す」を外すと、「叩いてからの秒」を Unity のアニメーションや VRChat の仕組みから動かせます。</p>}
      {s.fixed.length > 0 && <>
        <h2>Unity にはキーボードやマウスが無いので、決まった値にしました</h2>
        <ul>{s.fixed.map((f) => <li key={f}>{f}</li>)}</ul>
      </>}
      <p className="about">ファイルをメモ帳で開くと、画面で見ていた箱のコードがそのまま読めます。Unity の AI に続きを頼むときの一言も、いちばん上に書きました。</p>
      <div className="row"><span className="space" /><button onClick={close}>閉じる</button></div>
    </dialog>
  );
}
