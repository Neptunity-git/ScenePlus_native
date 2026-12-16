// 設定：エフェクトを出す画面・パネルを出し入れするキー・割り当てを最初に戻す。変えるとすぐに保存される。
import { useEffect, useRef, useState } from "react";
import type { Backend, Screen, Settings, ToggleKey } from "./backend";

const TOGGLES: Record<ToggleKey, string> = { ctrl: "Ctrl を2回（左右どちらでも）", rightCtrl: "右の Ctrl を2回", ctrlAltSpace: "Ctrl+Alt+スペース", none: "使わない（タスクバーから出す）" };
type Props = { backend: Backend; settings: Settings; onSave: (s: Settings) => void; onReset: () => void; onClose: () => void };
export function SettingsDialog({ backend, settings, onSave, onReset, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  useEffect(() => {
    box.current!.showModal();
    void backend.screens().then(setScreens);
  }, [backend]);
  const gone = settings.screen && screens.length > 0 && !screens.some((s) => s.id === settings.screen);
  return (
    <dialog ref={box} aria-label="設定" onClose={onClose}>
      <h1>設定</h1>
      <label>エフェクトを出す画面
        <select value={settings.screen ?? ""} onChange={(e) => onSave({ ...settings, screen: e.target.value || null })}>
          <option value="">主の画面（自動）</option>
          {screens.map((s, i) => <option key={s.id} value={s.id}>画面 {i + 1}（{s.width}×{s.height}{s.primary && "・主の画面"}）</option>)}
          {gone && <option value={settings.screen!}>前に選んだ画面（いまは、つながっていません）</option>}
        </select>
      </label>
      <label>この画面を出し入れするキー
        <select value={settings.toggleKey} onChange={(e) => onSave({ ...settings, toggleKey: e.target.value as ToggleKey })}>
          {Object.entries(TOGGLES).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
        </select>
      </label>
      <div className="row">
        <button className="magenta" onClick={onReset}>割り当てを最初に戻す</button>
        <span className="space" />
        <button onClick={() => box.current!.close()}>閉じる</button>
      </div>
    </dialog>
  );
}
