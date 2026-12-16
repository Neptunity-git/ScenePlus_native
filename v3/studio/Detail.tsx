// 右下の欄：選んだキー、または選んだエフェクトについて、できること。
import { effectOf, type Chosen } from "./App";
import type { Board } from "./backend";
import { effectsOn, keysOf, layersOn } from "./board";
import { ORDER } from "./keys";
import { Layers } from "./Layers";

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
};
export function Detail({ board, thumbs, chosen, name, stopped, onTry, onAskKey, onAskEffect, onOrder, onRemove }: Props) {
  if (!chosen) return (
    <div className="detail">
      <h1>キーか、エフェクトを選んでください</h1>
      <p>キーを選ぶと、そのキーで出るものを変えられます。エフェクトを選ぶと、上の MONITOR で動きます。</p>
    </div>
  );
  const tryButton = (ids: string[]) => <button className="big" disabled={stopped} onClick={() => onTry(ids)}>画面に出してみる</button>;
  if ("id" in chosen) {
    const keys = keysOf(board, chosen.id, ORDER);
    return (
      <div className="detail">
        <h1>{effectOf(chosen.id)?.name}</h1>
        <p>{keys.length ? `出るキー：${keys.map(name).join("・")}` : "まだ、どのキーにも割り当てていません。"}</p>
        <button className="yellow big" onClick={() => onAskKey(chosen.id)}>キーに割り当てる</button>
        {tryButton([chosen.id])}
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
        {tryButton(ids)}
        {ids.length > 1 && <p className="order">全部が一緒に出ます。上のものほど手前です。つかんで動かすと、順番が変わります。</p>}
        <Layers key={code} ids={layersOn(board, code)} thumbs={thumbs} onOrder={(next) => onOrder(code, next)} onRemove={(id) => onRemove(code, id)} />
        <div className="row">
          <button onClick={() => onAskEffect(code, true)}>ほかのものに替える</button>
          <button onClick={() => onAskEffect(code, false)}>＋ 重ねて出す</button>
        </div>
      </>}
    </div>
  );
}
