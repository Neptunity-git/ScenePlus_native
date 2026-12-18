// 右下の欄：選んだキー、または選んだエフェクトについて、できること。
import { useContext } from "react";
import type { Chosen } from "./App";
import type { Board, Folders } from "./backend";
import { effectsOn, keysOf, layersOn } from "./board";
import { EffectOf, isMine } from "./effects";
import { folderOf } from "./folders";
import { ORDER } from "./keys";
import { Layers } from "./Layers";
import { Name } from "./Name";

type Props = {
  board: Board;
  thumbs: ReadonlyMap<string, string>;
  chosen: Chosen;
  name: (code: string) => string;
  stopped: boolean;
  onTry: (ids: string[]) => void;
  /** 次に押したキーに割り当てる */
  onAskKey: (id: string) => void;
  /** 次に選んだエフェクトを、このキーに入れる。swap なら、いまのものと替える */
  onAskEffect: (code: string, swap: boolean) => void;
  /** 重なりの順番を変える。ids は、手前のものから順 */
  onOrder: (code: string, ids: string[]) => void;
  onRemove: (code: string, id: string) => void;
  /** 作る画面で開く。キーから開いたら、変えたときに、そのキーも変えたほうに替わる */
  onMake: (id: string, code: string | null) => void;
  /** HTML ファイルにする */
  onExport: (id: string) => void;
  /** 透明な背景の連番画像にする */
  onFrames: (id: string) => void;
  /** Unity の .shader にする */
  onUnity: (id: string) => void;
  /** 作ったものの名前を変える */
  onRename: (id: string, name: string) => void;
  /** 作ったものを消す */
  onDelete: (id: string) => void;
  /** 作ったものを、もう1つ作る */
  onCopy: (id: string) => void;
  folders: Folders;
  onMove: (id: string, folder: string | null) => void;
};
export function Detail({ board, thumbs, chosen, name, stopped, onTry, onAskKey, onAskEffect, onOrder, onRemove, onMake, onExport, onFrames, onUnity, onRename, onDelete, onCopy, folders, onMove }: Props) {
  const effectOf = useContext(EffectOf);
  if (!chosen) return (
    <div className="detail">
      <h1>キーか、エフェクトを選んでください</h1>
      <p>キーを選ぶと、そのキーで出るものを変えられます。エフェクトを選ぶと、上の MONITOR で動きます。</p>
    </div>
  );
  const tryButton = (ids: string[]) => <button className="big" disabled={stopped} onClick={() => onTry(ids)}>画面に出してみる</button>;
  if ("id" in chosen) {
    const keys = keysOf(board, chosen.id, ORDER), effect = effectOf(chosen.id);
    if (!effect) return null;
    return (
      <div className="detail">
        <h1><Name key={effect.id} name={effect.name} onName={isMine(effect) ? (n) => onRename(effect.id, n) : undefined} /></h1>
        <p>{keys.length ? `出るキー：${keys.map(name).join("・")}` : "まだ、どのキーにも割り当てていません。"}</p>
        <button className="yellow big" onClick={() => onAskKey(chosen.id)}>キーに割り当てる</button>
        <button className="yellow big" onClick={() => onMake(chosen.id, null)}>{isMine(effect) ? "中身を変える" : "中身を変えて、自分のものにする"}</button>
        {tryButton([chosen.id])}
        <button className="big" data-tip={"HTML に書き出す\n人に渡したり、ブラウザで動かしたりできる、1つのファイルにします"} onClick={() => onExport(chosen.id)}>HTML に書き出す</button>
        <button className="big" data-tip={"画像に書き出す\n背景が透明な連番画像と、コマ割り画像にします。動画編集・Blender・Unity で使えます"} onClick={() => onFrames(chosen.id)}>画像に書き出す</button>
        <button className="big" data-tip={"Unity に書き出す\nUnity・VRChat で使えるシェーダー（.shader）にします。HLSL の箱だけで作ったものに限ります"} onClick={() => onUnity(chosen.id)}>Unity に書き出す</button>
        {isMine(effect) && <>
          {folders.list.length > 0 && <label className="place">フォルダ
            <select value={folderOf(folders, effect.id)?.id ?? ""} onChange={(e) => { onMove(effect.id, e.target.value || null); e.target.blur(); }}>
              <option value="">入れていない</option>
              {folders.list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>}
          <div className="row">
            <button className="small" onClick={() => onCopy(effect.id)}>コピーを作る</button>
            <button className="small magenta" onClick={() => onDelete(effect.id)}>このエフェクトを消す</button>
          </div>
        </>}
      </div>
    );
  }
  const { code } = chosen, ids = effectsOn(board, code);
  return (
    <div className="detail">
      <h1>「{name(code)}」のキー</h1>
      {!ids.length ? <>
        <p>まだ何も割り当てていません。このキーは、ほかのアプリにふつうに届きます。</p>
        <button className="yellow big" onClick={() => onAskEffect(code, true)}>エフェクトを選ぶ</button>
      </> : <>
        {ids.length > 1 && <p className="order">全部が一緒に出ます。上のものほど手前です。つかんで動かすと、順番が変わります。</p>}
        <Layers key={code} ids={layersOn(board, code)} thumbs={thumbs} onOrder={(next) => onOrder(code, next)} onMake={(id) => onMake(id, code)} onRemove={(id) => onRemove(code, id)} onRename={onRename} />
        {tryButton(ids)}
        <div className="row">
          <button onClick={() => onAskEffect(code, true)}>ほかのものに替える</button>
          <button onClick={() => onAskEffect(code, false)}>＋ 重ねて出す</button>
        </div>
      </>}
    </div>
  );
}
