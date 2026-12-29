// 箱ごとの小さな絵の係（engine/lab.ts）との話し口。係は、MONITOR と同じ隔離した小窓の中にいる。
import { createContext } from "react";
import type { FromLab, ToLab } from "../../engine/messages";

export type LabLine = {
  send: (m: ToLab | { t: "close" }) => void;
  /** 戻り値を呼ぶと、聞くのをやめる */
  hear: (ear: (m: FromLab) => void) => () => void;
  /** 届いたものを、聞いている所へ配る */
  tell: (m: FromLab) => void;
};
export function openLine(send: LabLine["send"]): LabLine {
  const ears = new Set<(m: FromLab) => void>();
  return { send, hear: (ear) => { ears.add(ear); return () => void ears.delete(ear); }, tell: (m) => ears.forEach((ear) => ear(m)) };
}
export const Lab = createContext<LabLine>(openLine(() => {}));
