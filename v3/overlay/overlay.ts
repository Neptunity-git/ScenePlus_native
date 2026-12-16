// 透明な画面。エフェクトを並べるだけ。どのキーで何を出すかは、本体（Rust）が決めて知らせてくる。
import { commands, events } from "../app/bindings";
import type { Effect } from "../engine/effect";
import { SAMPLES } from "../engine/samples";
import { Stage } from "../engine/stage";

const known = new Map<string, Effect>(SAMPLES.map((s) => [s.id, s]));
const pick = (ids: string[]) => ids.flatMap((id) => known.get(id) ?? []);

const start = await commands.startOverlay();
let active = false;
const stage = new Stage(document.body, { src: "http://fx.boxes.localhost/" }, {
  onCount(count) {
    if (active === count > 0) return;
    active = count > 0;
    void commands.setActive(active);
  },
  onProblem: (id, line, text) => void commands.reportProblem({ id, line, text }),
  onStat: (id, stat) => void (start.perf && commands.perfNote(JSON.stringify({ id, ...stat, width: Math.round(innerWidth * devicePixelRatio), height: Math.round(innerHeight * devicePixelRatio) }))),
});
// 用意していないもの（別のセットのもの・パネルで試すもの）も、叩かれたら出せるように、全部を渡しておく
const prepare = (ids: string[]) => stage.prepare([...pick(ids), ...SAMPLES.filter((s) => !ids.includes(s.id))]);
prepare(start.effects);

await events.keyHit.listen(({ payload: { code, down, effects, mouse, at } }) => {
  for (const id of effects) down ? stage.press(id, code, mouse, at) : stage.release(id, code);
});
await events.mouseMoved.listen(({ payload }) => stage.mouse(payload.mouse));
await events.prepare.listen(({ payload }) => prepare(payload.effects));
await events.clearAll.listen(() => stage.clear());
