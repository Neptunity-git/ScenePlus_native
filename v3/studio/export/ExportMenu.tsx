// 「書き出す」のボタン。押すと、書き出し方を選ぶ小さな窓が出る。パネルと作る画面の両方で使う
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { tr } from "../common/tr";

export type ExportWays = {
  /** HTML ファイルにする */
  onHtml: () => void;
  /** 透明な背景の連番画像にする */
  onFrames: () => void;
  /** Unity に入れるファイル（.unitypackage）にする */
  onUnity: () => void;
  /** Unity のワールドを囲む背景にする */
  onSky: () => void;
};
const WAYS: { label: string; about: string; run: keyof ExportWays }[] = [
  { label: "HTML", about: "人に渡したり、ブラウザで動かしたりできる、1つのファイルにします", run: "onHtml" },
  { label: "画像", about: "背景が透明な連番画像と、コマ割り画像にします。動画編集・Blender・Unity で使えます", run: "onFrames" },
  { label: "Unity", about: "Unity に置ける板にします。押す・なぞる・物をぶつけると反応します。HLSL の箱だけで作ったものに限ります", run: "onUnity" },
  { label: "ワールドの背景", about: "Unity・VRChat のワールドを囲む空にします。書き出す前に、見回して確かめられます", run: "onSky" },
];
const WIDTH = 320;

/** onlyHtml：HTML をまるごとエフェクトにしたもの。ほかの形にはできない */
export function ExportMenu({ className, onlyHtml = false, ...ways }: ExportWays & { className?: string; onlyHtml?: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const close = (back: boolean) => { setAt(null); if (back) button.current?.focus(); };
  const toggle = () => {
    if (at) return close(false);
    // 欄のふちで切れないよう、画面に対して置く。下に場所が無ければ、上に出す
    const r = button.current!.getBoundingClientRect(), up = r.bottom + 330 > innerHeight;
    setAt({ x: Math.max(Math.min(r.left, innerWidth - WIDTH - 10), 10), y: up ? innerHeight - r.top + 4 : r.bottom + 4, up });
  };
  useLayoutEffect(() => { if (at) menu.current?.querySelector("button")?.focus(); }, [at]);
  useEffect(() => {
    if (!at) return;
    const outside = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close(true); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const items = [...(menu.current?.querySelectorAll("button") ?? [])], i = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    };
    const away = () => close(false);
    addEventListener("pointerdown", outside, true);
    addEventListener("keydown", key, true);
    addEventListener("resize", away);
    return () => { removeEventListener("pointerdown", outside, true); removeEventListener("keydown", key, true); removeEventListener("resize", away); };
  }, [at]);
  return <>
    <button ref={button} className={className} aria-label={tr("書き出す")} aria-haspopup="menu" aria-expanded={!!at} title={onlyHtml ? tr("人に渡せる、1つのファイルにする") : tr("HTML・画像・Unity・ワールドの背景のどれかにして、ほかで使えるようにする")} onClick={toggle}>{tr("書き出す ▾")}</button>
    {at && <div ref={menu} className="exportmenu" role="menu" aria-label={tr("書き出し方")} style={{ left: at.x, width: WIDTH, [at.up ? "bottom" : "top"]: at.y }}>
      {WAYS.filter((w) => !onlyHtml || w.run === "onHtml").map((w) => (
        <button key={w.run} role="menuitem" aria-label={tr`${tr(w.label)} に書き出す`} onClick={() => { close(false); ways[w.run](); }}>
          <b>{tr(w.label)}</b><span>{tr(w.about)}</span>
        </button>
      ))}
    </div>}
  </>;
}
