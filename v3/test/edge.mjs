// 画面を出さない Edge を起こす。SLOW=1 なら、GitHub の PC と同じように、GPU を使わずに動かす。
// GitHub でだけ失敗するときは、使う CPU も絞ると、手元でまねられる：
//   SLOW=1 cmd //c "start /b /wait /affinity 1 node test/screen.mjs html"　（Git Bash で）
import { chromium } from "playwright-core";

export const edge = (...args) => chromium.launch({ channel: "msedge", args: [...args, ...(process.env.SLOW ? ["--use-angle=d3d11-warp"] : [])] });
