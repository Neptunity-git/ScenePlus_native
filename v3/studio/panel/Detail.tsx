// 右下の欄：選んだキー、または選んだエフェクトについて、できること。
import { useContext } from "react";
import { CATCHES, catchesOf } from "../../engine/effect";
import { usesDesktop } from "../../engine/desktop";
import { pilesUp, usesWindows } from "../../engine/windows";
import type { Chosen } from "../App";
import type { Board, Folders } from "../backend";
import { effectsOn, keysOf, layersOn } from "./board";
import { EffectOf, isMine } from "../common/effects";
import { ExportMenu } from "../export/ExportMenu";
import { folderOf } from "./folders";
import { ORDER } from "./keys";
import { Layers } from "./Layers";
import { HOW_TO_TRY } from "../editor/Make";
import { Name } from "../common/Name";
import { HearSound } from "../common/HearSound";
import { SeeCamera } from "../common/SeeCamera";
import { tr } from "../common/tr";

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
  /** Unity に入れるファイルにする */
  onUnity: (id: string) => void;
  /** ワールドの背景にする */
  onSky: (id: string) => void;
  /** 作ったものの名前を変える */
  onRename: (id: string, name: string) => void;
  /** 作ったものを消す */
  onDelete: (id: string) => void;
  /** 作ったものを、もう1つ作る */
  onCopy: (id: string) => void;
  folders: Folders;
  onMove: (id: string, folder: string | null) => void;
};
export function Detail({ board, thumbs, chosen, name, stopped, onTry, onAskKey, onAskEffect, onOrder, onRemove, onMake, onExport, onFrames, onUnity, onSky, onRename, onDelete, onCopy, folders, onMove }: Props) {
  const effectOf = useContext(EffectOf);
  if (!chosen) return (
    <div className="detail">
      <h1>{tr("キーか、エフェクトを選んでください")}</h1>
      <p>{tr("キーを選ぶと、そのキーで出るものを変えられます。エフェクトを選ぶと、上の MONITOR で動きます。")}</p>
    </div>
  );
  const tryButton = (ids: string[]) => <button className="big" disabled={stopped} title={tr(HOW_TO_TRY)} onClick={() => onTry(ids)}>{tr("画面に出してみる")}</button>;
  if ("id" in chosen) {
    const keys = keysOf(board, chosen.id, ORDER), effect = effectOf(chosen.id);
    if (!effect) return null;
    const caught = catchesOf(effect), plays = caught.flatMap((c) => (c.by !== "left" && c.label) || []);
    return (
      <div className="detail">
        <h1><Name key={effect.id} name={effect.name} onName={isMine(effect) ? (n) => onRename(effect.id, n) : undefined} /></h1>
        <p>{keys.length ? tr`出るキー：${keys.map(name).join("・")}` : tr("まだ、どのキーにも割り当てていません。")}</p>
        <button className="yellow big" onClick={() => onAskKey(chosen.id)}>{tr("キーに割り当てる")}</button>
        <button className="yellow big" onClick={() => onMake(chosen.id, null)}>{isMine(effect) ? tr("中身を変える") : tr("中身を変えて、自分のものにする")}</button>
        {tryButton([chosen.id])}
        {plays.length > 0 && <p>{tr`遊び方：${plays.join("／")}`}</p>}
        <HearSound effect={effect} />
        <SeeCamera effect={effect} />
        {usesWindows(effect) && <p>{pilesUp(effect) ? tr("画面に出すと、開いているウィンドウの上に積もります。ウィンドウと一緒に動き、急に動かすと振り落とされます。マウスでなぞると払えます。") : tr("画面に出すと、開いているウィンドウの場所に合わせて動きます。")}{tr("読み取るのは、ウィンドウの場所と大きさだけです（題名や中身は読みません）。")}</p>}
        {usesDesktop(effect) && <p>{tr("画面に出すと、いま映っている画面が、そのまま変わります。画面の絵は、保存も送信もしません。")}{tr("出ている間は、ScenePlus+ のエフェクトが全部、録画・配信・画面共有に映りません（自分のエフェクトを撮り続けないため）。")}</p>}
        {caught.length > 0 && <p>{tr`出ている間の${caught.map((c) => tr(CATCHES[c.by])).join("・")}は、エフェクトが受け取ります（下のアプリには届きません。このパネルの上では、パネルの操作もできます）。スライドは、矢印キーでめくれます。`}</p>}
        <ExportMenu className="big" onlyHtml={!!effect.html} onHtml={() => onExport(chosen.id)} onFrames={() => onFrames(chosen.id)} onUnity={() => onUnity(chosen.id)} onSky={() => onSky(chosen.id)} />
        {isMine(effect) && <>
          {folders.list.length > 0 && <label className="place">{tr("フォルダ")}<select value={folderOf(folders, effect.id)?.id ?? ""} onChange={(e) => { onMove(effect.id, e.target.value || null); e.target.blur(); }}>
              <option value="">{tr("入れていない")}</option>
              {folders.list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>}
          <div className="row">
            <button className="small" onClick={() => onCopy(effect.id)}>{tr("コピーを作る")}</button>
            <button className="small magenta" onClick={() => onDelete(effect.id)}>{tr("このエフェクトを消す")}</button>
          </div>
        </>}
      </div>
    );
  }
  const { code } = chosen, ids = effectsOn(board, code);
  return (
    <div className="detail">
      <h1>{tr`「${name(code)}」のキー`}</h1>
      {!ids.length ? <>
        <p>{tr("まだ何も割り当てていません。このキーは、ほかのアプリにふつうに届きます。")}</p>
        <button className="yellow big" onClick={() => onAskEffect(code, true)}>{tr("エフェクトを選ぶ")}</button>
      </> : <>
        {ids.length > 1 && <p className="order">{tr("全部が一緒に出ます。上のものほど手前です。つかんで動かすと、順番が変わります。")}</p>}
        <Layers key={code} ids={layersOn(board, code)} thumbs={thumbs} onOrder={(next) => onOrder(code, next)} onMake={(id) => onMake(id, code)} onRemove={(id) => onRemove(code, id)} onRename={onRename} />
        {tryButton(ids)}
        <div className="row">
          <button onClick={() => onAskEffect(code, true)}>{tr("ほかのものに替える")}</button>
          <button onClick={() => onAskEffect(code, false)}>{tr("＋ 重ねて出す")}</button>
        </div>
      </>}
    </div>
  );
}
