// 頼む文の道具あり・なしを比べる（ADR 0035 判断4）。お題ごとに、道具あり（アプリの頼む文そのまま）と道具なしの頼む文を作る
// 使い方：node test/compare/make-prompts.mjs → test/out/compare/prompts/ の文を AI に答えさせ、answers/ に「with-night.hlsl」のように置く → node test/compare/render.mjs
import { runnerImport } from "vite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const V3 = fileURLToPath(new URL("../../", import.meta.url)), OUT = V3 + "test/out/compare/";
const { askNewText, freshScenes } = (await runnerImport(V3 + "studio/ask/material.ts", { root: V3, configFile: V3 + "vite.config.ts", logLevel: "warn" })).module;
const rules = readFileSync(V3 + "studio/ask/material/rules.md", "utf8").replace(/\r/g, "");

// 道具なし：道具・手本を抜き、手順から道具の名前を外す。ほかの決まり（rules.md）は同じ
const WITHOUT = rules + `
## 道具について
使える道具の関数はありません。ノイズ・光・色の仕上げなど、要る関数は、すべて自分で手伝いの関数として書いてください。

## 質を上げる手順（この順に考えて、全部を入れる）
1. 先に、場面を決める。お願いが短くても（「雨」だけでも）、目に見えないもの（音・気持ちなど）でも、プロの写真家ならそれを何の写真にするかを考えて、場所・時間・光の来る所・手前にあるもの・奥にあるものを、自分で決める。決めた場面を、主役の関数の中の1行目に「// 場面：」で書く
   - 図形や点を並べた絵、記号のような絵にしない。本物の写真に見えることをめざす。手前と奥で、大きさ・ぼけ・明るさを変える
   - それだと一目で分かる形を、必ず描く。画面のどこを見ても同じ、にしない。明るい所と暗い所を作る
2. 大きな形 → 中くらいの模様 → 細かいざらつきの順に、大きさの違うものを3段重ねる。きれいに並びすぎる所は、でたらめな数で1つずつ変える
3. 色は、暗い色・中くらいの色・あざやかな明るい色を、はっきり分ける。くすんだ似た色だけにしない。色とりどりのものは、色のつまみを3つ以上にして、かけらごとに変える
4. 光は、ものによって使い分ける
   - 石・布・金属・紙など、光を受けるもの：高さから面の向きを求め、光・影・つやを付ける
   - 炎・ネオン・星・オーロラなど、自分で光るもの：芯は明るい黄色や水色などにして（真っ白の太い線にしない）、外へ行くほど濃くあざやかな色にする。まわりは暗くして、光を目立たせる
   - ガラス・水など、透けるもの：うしろの景色を関数に分けて書き、ずらして映す
   - 海・湖など、見わたす水面：空を作り込み、水面にその空を映す
5. time で、ゆっくり動き続ける。叩いた瞬間（keyTime が 0 に近いとき）は、画面を白く光らせるのではなく、波で押しゆがめる・はじける・燃え移るなど、形が動く反応を1つ起こす
6. 最後に、明るすぎる色を写真のようになめらかに収める。画面のすみまで絵で埋める
`;

const topics = {
  night: "夜の街", sea: "海", rain: "雨の窓", esea: "電子の海", deep: "深海", memory: "記憶", sunset: "夕焼け", cloudsea: "雲海", storm: "嵐の海", moon: "月夜", summer: "夏の空",
  bonfire: "焚き火", blast: "爆発", magic: "青い魔法の炎", candle: "ろうそくの明かり", volcano: "火山の噴火", snowmt: "雪山", desert: "砂漠", mars: "火星", lake: "山にかこまれた湖", sakura: "桜吹雪", momiji: "紅葉", snow: "しんしんと降る雪", heart: "ハートが舞う",
  punk: "サイバーパンク", cyber: "サイバー感のあるめちゃくちゃかっこいいやつ", holo: "ホログラムの浮かぶ未来都市", fireworks: "夜空の花火", dragon: "夜の街を飛ぶ光の龍", harbor: "港の夜景", magictown: "街の上に浮かぶ巨大な魔法陣",
};
mkdirSync(OUT + "prompts", { recursive: true });
mkdirSync(OUT + "answers", { recursive: true });
for (const [k, wish] of Object.entries(topics)) {
  writeFileSync(`${OUT}prompts/with-${k}.txt`, askNewText(wish));
  writeFileSync(`${OUT}prompts/without-${k}.txt`, `${WITHOUT}\n## お願い\n${wish}\n`);
}
for (const wish of [...Object.values(topics), ""]) console.log(askNewText(wish).length, wish || "（お願いが空）", freshScenes(wish).map((s) => s.name).join("・"));
