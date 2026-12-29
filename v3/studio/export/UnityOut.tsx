// Unity への書き出し（ADR 0033・0053）：書き出したあとの知らせと、JavaScript の箱があって書き出せないときの案内。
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
      <h1>このエフェクトは、Unity のシェーダーにできません</h1>
      <p>{s.why}。</p>
      <p><b>画像にすれば、Unity に持っていけます。</b>コマ割り画像を Unity の粒（Particle System）に入れると、パラパラ漫画のように動きます。</p>
      <p className="about">シェーダーにできるのは、HLSL の箱だけで作ったエフェクトです。道具箱の箱の多くは HLSL です。</p>
      <div className="row"><button onClick={close}>やめる</button><span className="space" /><button className="yellow" onClick={() => { close(); onFrames(); }}>画像に書き出す</button></div>
    </dialog>
  );
  return (
    <dialog ref={dialog} className="exported" aria-label="書き出しました" onClose={onClose}>
      <h1>書き出しました</h1>
      <p>「{s.made.folder}」のフォルダに、<b>{s.made.file}</b> を作りました。{s.sky ? "Unity のワールドを囲む、背景のシェーダーです。" : "Unity に入れるファイルです。"}</p>
      <div className="row"><button className="yellow" onClick={() => onOpen("folder")}>入っているフォルダを開く</button></div>
      <h2>{s.sky ? "ワールドの背景にするには" : "Unity で動かすには"}</h2>
      {s.sky ? <ol>
        <li>このファイルを、Unity の「Project」の Assets に放り込む</li>
        <li>Assets の中で右クリック →「Create」→「Material」。Material の「Shader」で「ScenePlus/{s.name}」を選ぶ</li>
        <li>その Material を、Scene の画面の、何も無い空のところへ引っぱって放す。再生（▶）すると動きます</li>
      </ol> : <ol>
        <li>Unity でプロジェクトを開いたまま、このファイルをダブルクリックする。出てきた窓の「Import」を押す</li>
        <li>「Project」の Assets →「ScenePlus」→「{s.name}」のフォルダを開き、青い箱の印の「{s.name}」を、Scene の画面へ引っぱって放す</li>
        <li>再生（▶）して、Game の画面で、板を押す・なぞる。物をぶつけても反応します（ぶつける物に Rigidbody を付ける）</li>
      </ol>}
      {s.sky ? <p>Material の「回す向き」で正面を、「動く速さ」で動きを変えられます。背景は画面の広い所を毎コマ計算するので、スマホや Quest では重いことがあります。</p>
      : <p>何に反応するかは、板を選んで、右の「Scene Plus Touch」で変えられます。色や大きさは、フォルダの中の Material で変えられます。VRChat のワールドでは、まだ見た目だけです（スクリプトは、これから対応します）。</p>}
      {s.fixed.length > 0 && <>
        <h2>Unity に無いので、決まった値にしました</h2>
        <ul>{s.fixed.map((f) => <li key={f}>{f}</li>)}</ul>
      </>}
      <p className="about">{s.sky ? "ファイルをメモ帳で開くと" : "フォルダの中のシェーダーを開くと"}、画面で見ていた箱のコードがそのまま読めます。Unity の AI に続きを頼むときの一言も、いちばん上に書きました。</p>
      <div className="row"><span className="space" /><button onClick={close}>閉じる</button></div>
    </dialog>
  );
}
