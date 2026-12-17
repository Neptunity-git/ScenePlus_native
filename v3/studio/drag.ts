import type { PointerEvent as ReactPointerEvent } from "react";

/** マウスで引っぱる。4px 動くまでは、クリックと見る */
export function drag(e: ReactPointerEvent, onMove: (e: PointerEvent, dx: number, dy: number) => void, onEnd: (e: PointerEvent, moved: boolean) => void) {
  const x = e.clientX, y = e.clientY;
  let moved = false;
  const move = (ev: PointerEvent) => {
    moved ||= Math.hypot(ev.clientX - x, ev.clientY - y) >= 4;
    if (moved) onMove(ev, ev.clientX - x, ev.clientY - y);
  };
  const end = (ev: PointerEvent) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end);
    onEnd(ev, moved && ev.type === "pointerup");
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
}
