// 透明な画面。エフェクトを並べるだけ。どのキーで何を出すかは、本体（Rust）が決めて知らせてくる。
// 窓は2枚あり、どちらもこのコードで動く。知らせは両方に届くので、自分の受け持ちだけを出す（ADR 0058 判断3）
import { commands, events } from "../app/bindings";
import { DARK, usesCamera } from "../engine/camera";
import { usesDesktop } from "../engine/desktop";
import { catchesOf, type Catch, type Effect } from "../engine/effect";
import { SAMPLES } from "../engine/samples";
import type { PageHost } from "../engine/pages";
import { Stage } from "../engine/stage";
import type { Touch } from "../engine/touch";
import { hearsOf, QUIET, type Sound } from "../engine/sound";
import { Webcam } from "../engine/webcam";
import { usesWindows } from "../engine/windows";

const start = await commands.startOverlay();
/** この窓の受け持ちか。画面を変えるエフェクトは、もう1枚（glass）が受け持つ */
const ours = (e: Effect) => usesDesktop(e) === start.glass;
const known = new Map<string, Effect>([...SAMPLES, ...start.mine].filter(ours).map((e) => [e.id, e]));
let using = start.effects;
let shown = "";
const pages: PageHost = {
  open: async (e) => ({ src: `http://fx.o-${e.id}.localhost/` }),
  end: (e) => void commands.endPage(`o-${e.id}`),
};
const stage = new Stage(document.body, { src: "http://fx.boxes.localhost/" }, pages, {
  onCount() {
    const now = stage.shown().sort();
    if (shown === now.join("\n")) return;
    shown = now.join("\n");
    void commands.setOnScreen(now);
    ask();
  },
  onProblem: (id, line, text) => void commands.reportProblem({ id, line, text }),
  onStat: (id, stat) => void (start.perf && commands.perfNote(JSON.stringify({ id, ...stat }))),
});
/** クリックやホイールを使うものが出ている間、使うものだけを渡してもらう。1秒ごとに言い直すのは、この画面が固まったとき、止めたままにしないため（app/src/click.rs） */
let asking = false;
function askMouse() {
  const used = new Set(stage.shown().flatMap((id) => { const e = known.get(id); return e ? catchesOf(e).map((c) => c.by) : []; })), has = (by: Catch) => used.has(by);
  if (used.size || asking) void commands.catchMouse({ left: has("left"), right: has("right"), middle: has("middle"), wheel: has("wheel") });
  asking = used.size > 0;
}
/** ウィンドウの場所を使うものが出ている間だけ、調べてもらう */
let watching = false;
function askWindows() {
  const on = stage.shown().some((id) => { const e = known.get(id); return !!e && usesWindows(e); });
  if (on || watching) void commands.watchWindows(on);
  watching = on;
}
/** 画面の絵を使うものが出ている間だけ、撮ってもらう。絵は、箱の小窓へ直に届く */
let looking = false;
function askDesktop() {
  const on = stage.shown().some((id) => { const e = known.get(id); return !!e && usesDesktop(e); });
  if (on || looking) void commands.watchDesktop(on);
  looking = on;
}
/** 音を使うものが出ている間だけ、聞いてもらう。使う人が許していなければ、何も届かない（ADR 0055） */
let hearing = false;
function askSound() {
  const all = stage.shown().flatMap((id) => { const e = known.get(id); return e ? [hearsOf(e)] : []; }), pc = all.some((h) => h.pc), mic = all.some((h) => h.mic);
  if (pc || mic || hearing) void commands.hearSound(pc, mic);
  hearing = pc || mic;
}
let sound: Sound = QUIET;
stage.sound(sound);
if (start.glass) stage.realDesktop();
/** カメラを使うものが出ている間だけ開く。許していなければ、開かない（本体も断る。ADR 0057）。開けない理由は、パネルの MONITOR のほうで見せる */
let camera = start.camera;
const webcam = new Webcam({ onSeen: (s) => stage.camera(s) });
stage.camera(DARK);
function askCamera() {
  if (camera.ok && stage.shown().some((id) => { const e = known.get(id); return !!e && usesCamera(e); })) webcam.want(camera.id ?? null);
  else webcam.rest(!camera.ok);
}
function ask() {
  askMouse();
  askWindows();
  askDesktop();
  askSound();
  askCamera();
}
setInterval(ask, 1000);
// 用意していないもの（別のセットのもの・パネルで試すもの）も、叩かれたら出せるように、全部を渡しておく
const prepare = () => {
  const now = using.flatMap((id) => known.get(id) ?? []);
  stage.prepare([...now, ...[...known.values()].filter((e) => !now.includes(e))], now.length);
};
prepare();

await events.keyHit.listen(({ payload: { code, down, effects, mouse, at } }) => {
  for (const id of effects) down ? stage.press(id, code, mouse, at) : stage.release(id, code);
});
await events.mouseMoved.listen(({ payload }) => stage.mouse(payload.mouse, payload.touch as Touch, payload.wheel));
await events.windowsMoved.listen(({ payload }) => stage.windows(payload.rects));
await events.soundHeard.listen(({ payload: { mic, levels } }) => {
  sound = { ...sound, [mic ? "mic" : "pc"]: levels };
  stage.sound(sound);
});
await events.cameraChosen.listen(({ payload }) => {
  camera = payload;
  askCamera();
});
await events.prepare.listen(({ payload }) => {
  using = payload.effects;
  prepare();
});
await events.effectSaved.listen(({ payload: { effect } }) => {
  if (ours(effect)) known.set(effect.id, effect);
  else known.delete(effect.id); // 直しているうちに、もう1枚の受け持ちになった
  prepare();
  ask();
});
await events.effectRemoved.listen(({ payload }) => {
  known.delete(payload.id);
  prepare();
});
await events.clearAll.listen(() => stage.clear());
await events.takeDown.listen(({ payload }) => stage.clear(payload.effects));
