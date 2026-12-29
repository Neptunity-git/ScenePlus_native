// マウスを乗せると出る説明。data-tip に書いたものが出る（1行目は太字）。画面に1つだけ置く。
import { useEffect, useState } from "react";

const WAIT = 350, WIDTH = 300;
export function Tips() {
  const [tip, setTip] = useState<{ lines: string[]; x: number; y: number; up: boolean } | null>(null);
  useEffect(() => {
    let timer = 0, at: Element | null = null;
    const hide = () => { clearTimeout(timer); at = null; setTip(null); };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.("[data-tip]") ?? null;
      if (el === at) return;
      hide();
      at = el;
      if (!el || e.buttons) return;
      timer = window.setTimeout(() => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect(), up = r.bottom + 160 > innerHeight;
        setTip({ lines: (el.getAttribute("data-tip") ?? "").split("\n").filter(Boolean), x: Math.max(Math.min(r.left, innerWidth - WIDTH - 10), 10), y: up ? innerHeight - r.top + 6 : r.bottom + 6, up });
      }, WAIT);
    };
    addEventListener("pointerover", over);
    addEventListener("pointerdown", hide, true);
    addEventListener("wheel", hide, true);
    addEventListener("keydown", hide, true);
    return () => {
      clearTimeout(timer);
      removeEventListener("pointerover", over);
      removeEventListener("pointerdown", hide, true);
      removeEventListener("wheel", hide, true);
      removeEventListener("keydown", hide, true);
    };
  }, []);
  if (!tip?.lines.length) return null;
  const [title, ...rest] = tip.lines;
  return <div className="tip" role="tooltip" style={{ left: tip.x, width: WIDTH, [tip.up ? "bottom" : "top"]: tip.y }}><b>{title}</b>{rest.map((l, i) => <p key={i}>{l}</p>)}</div>;
}
