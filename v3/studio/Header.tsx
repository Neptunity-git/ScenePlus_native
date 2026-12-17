// 上の帯：エンジンのレバー・いまキーがどこへ行くか・見分けを直すボタン（ADR 0018 判断3）。
import type { Backend, EngineState, Settings } from "./backend";

const WHY: Record<EngineState["why"], string> = {
  ready: "いまキーを叩くと、画面にエフェクトが出ます",
  stopped: "エンジンを止めています。どのキーも、ふつうに文字を打てます",
  typing: "いまキーは、ふつうに文字を打てます",
  unknown: "いまキーは、ふつうに文字を打てます（アプリを見分けています）",
  picking: "割り当てるキーを待っています",
  making: "いまキーを叩くと、MONITOR で動きます",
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
export function Header({ backend, engine: { on, why, app }, full, toggleKey, making, next, onJump, onSettings }: Props) {
  const stopped = why === "stopped", hide = toggleKey === "none" ? "隠す" : "隠す（出し入れのキーでも）";
  return (
    <header>
      <span className="logo">ScenePlus+</span>
      <nav className="pages" aria-label="画面の切り替え">
        <button aria-pressed={!making} title="コントロールパネル（Ctrl+Tab）" onClick={() => making && onJump()}>パネル</button>
        <button aria-pressed={making} title={`「${next}」を、エディターで開く（Ctrl+Tab）`} onClick={() => making || onJump()}>エディター</button>
      </nav>
      <button className="lever" role="switch" aria-checked={!stopped} aria-label="エンジン（切ると、強制的に止まる）" onClick={() => backend.setStopped(!stopped)}
        title="止めると、どのアプリでもキーを受け取らず、出ているものも消えます">
        <span>エンジン</span><i /><b>{stopped ? "強制オフ" : "自動"}</b>
      </button>
      <span className={on ? "status" : "status off"} role="status">{WHY[why]}</span>
      {app && !stopped && (
        <span className="fix">
          <span>「{app.name}」では、{app.on ? "エフェクトが出ます" : "文字を打てます"}{app.fixed && "（あなたが直しました）"}</span>
          <button className="small" onClick={() => backend.fixLastApp()}>{app.on ? "違う。文字を打ちたい" : "違う。エフェクトを出したい"}</button>
        </span>
      )}
      <span className="space" />
      <button className="small" onClick={onSettings}>設定</button>
      <span className="win">
        <button title={full ? "窓に戻す" : "全画面にする"} aria-label={full ? "窓に戻す" : "全画面にする"} onClick={() => backend.act("toggleFullScreen")}>{full ? "❐" : "⛶"}</button>
        {full && <>
          <button title={hide} aria-label={hide} onClick={() => backend.act("hide")}>－</button>
          <button title="閉じて終わる" aria-label="閉じて終わる" onClick={() => backend.act("close")}>×</button>
        </>}
      </span>
    </header>
  );
}
