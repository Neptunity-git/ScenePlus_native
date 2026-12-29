// 補完の候補の一覧。カーソルのすぐ下（入らなければ上）に出す。
import { useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Found, Suggestion } from "./suggest";
import { tr } from "../common/tr";

/** 文字 at の場所。色を付けた文字（.ink）は打つ欄とぴったり重なっているので、そこで測る */
function spotOf(ink: HTMLElement, text: string, at: number): DOMRect | null {
  const lines = text.slice(0, at).split("\n"), line = ink.children[lines.length - 1], range = document.createRange();
  if (!line) return null;
  const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let left = lines.at(-1)!.length;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const size = n.nodeValue!.length;
    if (left <= size) {
      range.setStart(n, left);
      return range.getClientRects()[0] ?? range.getBoundingClientRect();
    }
    left -= size;
  }
  return null;
}

type Props = { text: string; found: Found; pick: number; ink: RefObject<HTMLElement | null>; onChoose: (s: Suggestion) => void };
export function SuggestList({ text, found, pick, ink, onChoose }: Props) {
  const box = useRef<HTMLDivElement>(null), picked = found.list[pick];
  useLayoutEffect(() => {
    const b = box.current!, r = ink.current && spotOf(ink.current, text, found.from);
    if (!r) return;
    const { offsetWidth: w, offsetHeight: h } = b, up = r.bottom + h + 8 > innerHeight && r.top > h + 8;
    b.style.left = `${Math.max(8, Math.min(r.left - 8, innerWidth - w - 8))}px`;
    b.style.top = `${up ? r.top - h - 4 : r.bottom + 4}px`;
    b.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  });
  return createPortal(
    <div className="suggest" ref={box} onMouseDown={(e) => e.preventDefault() /* 打つ欄から、カーソルを動かさない */}>
      <div id="suggest" role="listbox" aria-label={tr("書けるもの")}>
        {found.list.map((s, i) => (
          <div key={s.label + i} id={`suggest-${i}`} role="option" aria-selected={i === pick} onClick={() => onChoose(s)}>
            {s.type === "string" && /^"#[0-9a-f]{6}"$/i.test(s.label) && <i style={{ background: s.label.slice(1, -1) }} />}
            <b className={s.type && `t-${s.type}`}>{s.label}</b><span>{s.detail}</span>
          </div>
        ))}
      </div>
      <p>{picked?.tip || (picked ? "" : tr("↓ か Tab で選ぶ"))}<small>{picked ? tr("Enter か Tab で入れる・Esc で閉じる") : tr("Esc で閉じる")}</small></p>
    </div>,
    document.body,
  );
}
