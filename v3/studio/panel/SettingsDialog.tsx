// 設定：エフェクトを出す画面・パネルを出し入れするキー・道具箱の分け方・音を使ってよいか・割り当てを最初に戻す。変えるとすぐに保存される。
import { useEffect, useRef, useState } from "react";
import type { Backend, Link, Screen, Settings, ToggleKey, ToolboxView } from "../backend";
import { MicPick } from "../common/HearSound";
import { CamPick } from "../common/SeeCamera";
import { VIEWS } from "../editor/kinds";
import { tr } from "../common/tr";

const TOGGLES: Record<ToggleKey, string> = { ctrl: "Ctrl を2回（左右どちらでも）", rightCtrl: "右の Ctrl を2回", ctrlAltSpace: "Ctrl+Alt+スペース", none: "使わない（タスクバーから出す）" };
type Props = { backend: Backend; version: string; /** ブラウザを開けなかったとき */ onFail: (why: string) => void; settings: Settings; onSave: (s: Settings) => void; onReset: () => void; onClose: () => void };
export function SettingsDialog({ backend, version, onFail, settings, onSave, onReset, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  useEffect(() => {
    box.current!.showModal();
    void backend.screens().then(setScreens);
  }, [backend]);
  const gone = settings.screen && screens.length > 0 && !screens.some((s) => s.id === settings.screen);
  const open = (link: Link) => void backend.openLink(link).catch((e: Error) => onFail(e.message));
  return (
    <dialog ref={box} aria-label={tr("設定")} onClose={onClose}>
      <h1>{tr("設定")}</h1>
      <label>{tr("エフェクトを出す画面")}<select value={settings.screen ?? ""} onChange={(e) => onSave({ ...settings, screen: e.target.value || null })}>
          <option value="">{tr("主の画面（自動）")}</option>
          {screens.map((s, i) => <option key={s.id} value={s.id}>{tr("画面 ")}{i + 1}（{s.width}×{s.height}{s.primary && tr("・主の画面")}）</option>)}
          {gone && <option value={settings.screen!}>{tr("前に選んだ画面（いまは、つながっていません）")}</option>}
        </select>
      </label>
      <label>{tr("この画面を出し入れするキー")}<select value={settings.toggleKey} onChange={(e) => onSave({ ...settings, toggleKey: e.target.value as ToggleKey })}>
          {Object.entries(TOGGLES).map(([k, text]) => <option key={k} value={k}>{tr(text)}</option>)}
        </select>
      </label>
      <label>{tr("画面の言葉と、道具箱の分け方")}<select value={settings.toolbox ?? "beginner"} onChange={(e) => onSave({ ...settings, toolbox: e.target.value as ToolboxView })}>
          {Object.entries(VIEWS).map(([k, text]) => <option key={k} value={k}>{tr(text)}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>{tr("音に合わせて動くエフェクトに使ってよい音")}</legend>
        <label className="check"><input type="checkbox" checked={!!settings.hearPc} onChange={(e) => onSave({ ...settings, hearPc: e.target.checked })} />{tr("PC で鳴っている音")}</label>
        <label className="check"><input type="checkbox" checked={!!settings.hearMic} onChange={(e) => onSave({ ...settings, hearMic: e.target.checked })} />{tr("マイクの音")}</label>
        {settings.hearMic && <MicPick />}
        <p>{tr("使うのは、大きさ・低い音・高い音の3つの数だけです。録音も、送信もしません。聞くのは、音を使うエフェクトが動いている間と、この設定を開いている間だけです。")}</p>
      </fieldset>
      <fieldset>
        <legend>{tr("カメラに映ったもので動くエフェクト")}</legend>
        <label className="check"><input type="checkbox" checked={!!settings.seeCamera} onChange={(e) => onSave({ ...settings, seeCamera: e.target.checked })} />{tr("カメラを使ってよい")}</label>
        {settings.seeCamera && <CamPick />}
        <p>{tr("録画も、送信もしません。カメラを開くのは、カメラを使うエフェクトが動いている間と、この設定を開いている間だけです。")}</p>
      </fieldset>
      <div className="row">
        <button className="magenta" onClick={onReset}>{tr("割り当てを最初に戻す")}</button>
        <span className="space" />
        <button onClick={() => box.current!.close()}>{tr("閉じる")}</button>
      </div>
      <div className="aboutapp">
        <p>ScenePlus+ {version}{version.includes("beta") && tr("（テスト版）")}</p>
        <button className="small" onClick={() => open("guide")}>{tr("説明書")}</button>
        <button className="small yellow" onClick={() => open("issues")}>{tr("感想・不具合を書く")}</button>
        <p className="about">{tr("はじめから入っている素材と、ここで作ったもの・書き出したものは、お金をもらう作品にも、改造にも、自由に使えます。名前を書く必要もありません。")}</p>
      </div>
    </dialog>
  );
}
