// 連番画像のフォルダに添える「使い方.txt」の文（ADR 0028 判断1の弱み・ADR 0032）。
import type { How } from "../../engine/effect";
import { cellOf, FILM, LONGEST } from "../../engine/film";

export type Filmed = { name: string; how: How; frames: number; cut: boolean; sheet: { cols: number; rows: number; count: number } | null };

const pad = (n: number) => String(n).padStart(4, "0");
const sec = (n: number) => String(Math.round(n * 10) / 10);

/** メモ帳で開くので、改行は Windows の形にする */
export function guideText({ name, how, frames, cut, sheet }: Filmed): string {
  const { width, height, fps } = FILM, cell = cellOf(width, height);
  const tap = how.mode === "hold" ? `「押している間だけ出る」ものなので、${sec(how.seconds)}秒押した分です。` : how.mode === "toggle" ? `「もう一度叩くまで出る」ものなので、${sec(how.seconds)}秒後にもう一度叩いた分です。` : "";
  return [
    `「${name}」の画像（ScenePlus+ で書き出しました）`,
    "",
    `背景が透明な PNG です。キーを1回叩いたときの分が入っています。${tap}${cut ? `長いので、${LONGEST}秒で切りました。` : ""}`,
    "",
    "■ 入っているもの",
    `・${name}_0001.png 〜 ${name}_${pad(frames)}.png`,
    `　連番画像。${frames}枚（1秒に${fps}コマで、${sec(frames / fps)}秒）。大きさは ${width}×${height}`,
    ...(sheet ? [`・${name}_コマ割り_${sheet.cols}x${sheet.rows}.png`, `　コマを${sheet.count}枚に間引いて、横${sheet.cols}×縦${sheet.rows}に並べた1枚の画像。1マスは ${cell.width}×${cell.height}`] : []),
    "",
    "■ 動画に重ねる（DaVinci Resolve などの動画編集ソフト）",
    "多くのソフトは、番号の続く画像を、1本の動画として読み込めます。",
    "DaVinci Resolve では、このフォルダをメディアプールに放り込みます。",
    "ほかの映像より上の段（トラック）に置くと、透明なところから下の映像が見えます。",
    `1秒のコマ数（${fps}）が、編集している動画と違うときは、ソフトの設定で合わせてください。`,
    "",
    "■ Blender",
    "動画の編集（Video Sequencer）で「Add」→「Image/Sequence」を選び、画像を全部選んで読み込みます。",
    ...(sheet ? [
      "",
      "■ Unity の粒（Particle System）にする：コマ割り画像を使います",
      "1. コマ割り画像を Assets に入れます",
      `2. Particle System の「Texture Sheet Animation」をオンにして、Tiles を X=${sheet.cols}、Y=${sheet.rows} にします`,
      "3. 1マスは横長（16:9）です。粒の形を合わせるときは「3D Start Size」をオンにして、X と Y を 16:9 にします",
      "4. マテリアルは、透明を扱える粒用のものにします（URP なら Universal Render Pipeline/Particles/Unlit で、Surface Type を Transparent）",
    ] : []),
    "",
    "■ 気をつけること",
    "・叩き方で変わるもの（連打でたまる、など）は、1回叩いた分の絵になります",
    "・それぞれのソフトでの読み込み方は、ソフトの版によって違うことがあります",
    "",
  ].join("\r\n");
}
