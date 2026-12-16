// 右下の欄：選んだキー、または選んだエフェクトについて、できること。
import { effectOf, type Chosen } from "./App";
import type { Board } from "./backend";
import { effectsOn, keysOf } from "./board";
import { ORDER } from "./keys";

type Props = {
  board: Board;
  chosen: Chosen;
  name: (code: string) => string;
  stopped: boolean;
  onTry: (ids: string[]) => void;
  /** 次に押したキーに割り当てる */
  onAskKey: (id: string) => void;
  /** 次に選んだエフェクトを、このキーに入れる。swap なら、いまのものと替える */
  onAskEffect: (code: string, swap: boolean) => void;
  onRemove: (code: string, id: string) => void;
};
export function Detail({ board, chosen, name, stopped, onTry, onAskKey, onAskEffect, onRemove }: Props) {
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
        {ids.map((id) => (
          <div key={id} className="on"><b>{effectOf(id)?.name ?? "見つからないエフェクト"}</b><button className="small magenta" onClick={() => onRemove(code, id)}>外す</button></div>
        ))}
        {ids.length > 1 && <p className="order">全部が一緒に出ます。下のものほど、手前に見えます。</p>}
        <div className="row">
          <button onClick={() => onAskEffect(code, true)}>ほかのものに替える</button>
          <button onClick={() => onAskEffect(code, false)}>＋ 重ねて出す</button>
        </div>
      </>}
    </div>
  );
}
