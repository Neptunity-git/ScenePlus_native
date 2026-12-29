// 上の帯：エンジンのレバー・いまキーがどこへ行くか（ADR 0018 判断3）。
import type { Backend, EngineState, Settings } from "../backend";
import { tr } from "./tr";

const WHY: Record<EngineState["why"], string> = {
  ready: "いまキーを叩くと、画面にエフェクトが出ます",
  stopped: "エンジンを止めています。どのキーも、ふつうに文字を打てます",
  typing: "いまキーは、ふつうに文字を打てます",
  unknown: "いまキーは、ふつうに文字を打てます（アプリを見分けています）",
  picking: "割り当てるキーを待っています",
  making: "どのキーを叩いても、このエフェクトが画面に出ます",
};
type Props = {
  backend: Backend;
  engine: EngineState;
  full: boolean;
  toggleKey: Settings["toggleKey"];
  /** エディター（作る画面）を開いている */
  making: boolean;
  /** エディターで開くものの名前 */
  next: string;
  /** パネルとエディターを入れ替える */
  onJump: () => void;
  onSettings: () => void;
};
export function Header({ backend, engine: { on, why }, full, toggleKey, making, next, onJump, onSettings }: Props) {
  const stopped = why === "stopped", hide = toggleKey === "none" ? tr("隠す") : tr("隠す（出し入れのキーでも）");
  return (
    <header>
      <span className="logo">ScenePlus+</span>
      <nav className="pages" aria-label={tr("画面の切り替え")}>
        <button aria-pressed={!making} title={tr("コントロールパネル（Ctrl+Tab）")} onClick={() => making && onJump()}>{tr("パネル")}</button>
        <button aria-pressed={making} title={tr`「${next}」を、エディターで開く（Ctrl+Tab）`} onClick={() => making || onJump()}>{tr("エディター")}</button>
      </nav>
      <button className="lever" role="switch" aria-checked={!stopped} aria-label={tr("エンジン（切ると、強制的に止まる）")} onClick={() => backend.setStopped(!stopped)}
        title={tr("止めると、どのアプリでもキーを受け取らず、出ているものも消えます")}>
        <span>{tr("エンジン")}</span><i /><b>{stopped ? tr("強制オフ") : tr("自動")}</b>
      </button>
      <span className={on || why === "making" ? "status" : "status off"} role="status">{tr(WHY[why])}</span>
      <span className="space" />
      <button className="small" onClick={onSettings}>{tr("設定")}</button>
      <span className="win">
        <button title={full ? tr("窓に戻す") : tr("全画面にする")} aria-label={full ? tr("窓に戻す") : tr("全画面にする")} onClick={() => backend.act("toggleFullScreen")}>{full ? "❐" : "⛶"}</button>
        {full && <>
          <button title={hide} aria-label={hide} onClick={() => backend.act("hide")}>－</button>
          <button title={tr("閉じて終わる")} aria-label={tr("閉じて終わる")} onClick={() => backend.act("close")}>×</button>
        </>}
      </span>
    </header>
  );
}
