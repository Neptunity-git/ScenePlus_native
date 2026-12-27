// 透明な画面。エフェクトを並べるだけ。どのキーで何を出すかは、本体（Rust）が決めて知らせてくる。
import { commands, events } from "../app/bindings";
import type { Effect } from "../engine/effect";
import { SAMPLES } from "../engine/samples";
import type { PageHost } from "../engine/pages";
import { Stage } from "../engine/stage";

const start = await commands.startOverlay();
const known = new Map<string, Effect>([...SAMPLES, ...start.mine].map((e) => [e.id, e]));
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
  },
  onProblem: (id, line, text) => void commands.reportProblem({ id, line, text }),
  onStat: (id, stat) => void (start.perf && commands.perfNote(JSON.stringify({ id, ...stat }))),
});
// 用意していないもの（別のセットのもの・パネルで試すもの）も、叩かれたら出せるように、全部を渡しておく
const prepare = () => stage.prepare([...using.flatMap((id) => known.get(id) ?? []), ...[...known.values()].filter((e) => !using.includes(e.id))], using.length);
prepare();

await events.keyHit.listen(({ payload: { code, down, effects, mouse, at } }) => {
  for (const id of effects) down ? stage.press(id, code, mouse, at) : stage.release(id, code);
});
await events.mouseMoved.listen(({ payload }) => stage.mouse(payload.mouse));
await events.prepare.listen(({ payload }) => {
  using = payload.effects;
  prepare();
});
await events.effectSaved.listen(({ payload: { effect } }) => {
  known.set(effect.id, effect);
  prepare();
});
await events.effectRemoved.listen(({ payload }) => {
  known.delete(payload.id);
  prepare();
});
await events.clearAll.listen(() => stage.clear());
await events.takeDown.listen(({ payload }) => stage.clear(payload.effects));
