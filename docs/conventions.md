# 運営ルール・規約：ScenePlus+_native

チーム共通の規約（開発プロセス、ADR の形式、判断の記録、Claude の使用量の抑え方）は、teamNeo の `docs/conventions.md` に従う。
このファイルには、ScenePlus+ に固有のことだけを書く。文中の `<teamNeo>` は teamNeo のフォルダの場所（手元の `CLAUDE.md` に書いてある）。

## このプロジェクトでの teamNeo の使い方（ADR 0001）

- **コードは `v3/`（いま作っている版）と `v2/`（いま配っている版。安全の修正だけ）**。teamNeo の `work/` には移さない。上の階層には、新しいフォルダやファイルを増やさない（ADR 0043）
- **実装は Claude が書く**（teamNeo の ADR-0024 で、Qwen への委任と夜のループが無くなった。このプロジェクトはもともと委任していなかった）
- **使うもの**：ADR（`docs/decisions/`）、やることの一覧（`docs/backlog.md`）、引き継ぎメモ（`docs/session-handoff.md`）、
  teamNeo のお知らせの確認（下の欄）、申し送りの受け箱（`requests/`）、確認係（`.claude/agents/verifier.md`）

## 公開リポジトリでの決まり（ADR 0001 判断2）

- **手元にだけ置くもの**（`.gitignore` 済み）：`CLAUDE.md`・`docs/session-handoff.md`・
  `requests/` の中身（`README.md`・`TEMPLATE.md` は公開）
- **公開する文書に書かないもの**：手元のフォルダの場所、メールアドレス、秘密の値、ほかのプロジェクトとのやりとりの中身。
  teamNeo の文書は「teamNeo の `docs/…`」と書く
- 安全に関わる見つけごと（使う人を危険にさらすもの）は、直す前に、悪用の手順まで公開の文書に書かない

## 作業の流れ（ADR 0001 判断4）

- **Claude はブランチで作業する**（名前の例：`chore/electron-45`、`feat/rust-input`、`fix/capture-display`）。
  手元で `bun run build` と型の確認（`node node_modules/typescript/bin/tsc --noEmit -p .`）を通してからコミットする
  （この PC の `npx tsc` は、bun で入れた部品の中の tsc を見つけられず、別物を呼んでしまう。2026-12-15 に確かめた）
- **PR は作らない**（発案者の一人のプロジェクト。2026-12-14 に発案者が決めた）。CI の `v2-check.yml` は PR でしか動かないので、手元のビルドを確認の代わりにする
- **main への入れ方**：アプリの動きに関わる変更は、発案者が実機で確かめてから、main に merge して push する。文書だけの変更は、そのまま merge して push する
  （main への push で v2 を変えたときだけ、`v2-build.yml` がインストーラーを作る。v3 の `v3.yml` は、ふだんの push では動かない。版のタグを付けたときと、手で頼んだときだけ動く。ADR 0016 判断8 の追記）
- やることを始めるとき・終えたときは、`docs/backlog.md` を更新する。順番を変えるときは ADR を足す

## ビルドと確認

- **v3 は [v3/README.md](../v3/README.md) を見る**（Node.js と Rust で作る。Bun は使わない）。下は v2 の話で、どれも `v2/` の中で動かす

- **ビルド**：`bun install` → `bun run build`（TypeScript と C++ のアドオン。Rust を入れたら Rust も）。起動は `bun run start`。インストーラーは `bun run build:win`
  （bun が PC に無ければ、`npx -y bun …` で動く）
- **インストーラーまで作って確かめる**：Electron・electron-builder・ネイティブのアドオン（uiohook-napi・`v2/src/native/`・Rust）を変えたときは、
  `bun run build` のあとに `bun x electron-builder --win --publish never` も手元で通す。インストーラー作りは main に push したときの CI（`v2-build.yml`）でしか動かないので、
  手元で通さないと main が壊れてから気づく（2026-12-14 に、古い node-abi が Electron 45 を知らずに失敗した。ADR 0004 の追記）
- **必要なもの**：Windows 10/11、Node.js 20 以上、Bun、C++ のビルドツール（Visual Studio Build Tools）。Rust を入れたあとは Rust（`rustup` の stable）も
- **画面の確認は発案者が行う**：透明な全画面ウィンドウとキーのフックを使うので、Claude がマウスやキーを動かして試さない。
  Claude は、ビルドとコードの確認までを済ませ、発案者に「何を・どう試し・何が見えたら成功か」を手順で渡す
- **速さを測る**（ADR 0005）：`--perf` を付けて起動する（開発中は `bun run start -- --perf`、インストール版は `ScenePlus+.exe --perf`）。
  アプリの設定フォルダ（`%APPDATA%\ScenePlus+\perf\`）に、起動ごとに `perf-年月日-時分秒.jsonl` ができる。設定画面（F9）を開くと、ログ欄に要約が1行出る。
  前後を比べるときは、同じエフェクト・同じ押し方・同じ画面の設定で測る
- **自動テスト**：v2 には無い。v3 のものは [v3/README.md](../v3/README.md)「確かめる」

## teamNeo のコマンド（WSL の bash で、teamNeo のフォルダに移動してから）

```bash
cd <teamNeo>
python3 -m orchestrator inbox      # 作業の始めに：未確認のお知らせ・このプロジェクト宛ての申し送り・自分が出した要望の状況
```

## teamNeo のお知らせ

teamNeo の `docs/changes.md` を確認済みの日付：2026-12-30（12-15 付けのお知らせ〔ADR-0024〕まで確認した。`inbox` は、この日付より後のお知らせを未確認と数える。また、この欄でこのプロジェクトを見つけるので、消さない）

## このプロジェクト固有の規約

- **既存の資料**：`docs/archive/` に、teamNeo を入れる前の要件定義書・ロードマップ・使い方の構想がある。`docs/proposal.md` と
  `docs/requirements.md` は、それを指したうえで、今の状態との差を書く。古い資料は消さない
- **クリエイター向けの決まり**（meta.json・`init`/`render`/`release`・SDK）を変えるときは、`v2/assets/docs/Official_Guide_For_Creators.md` も同じコミットで直す。
  すでに配られているエフェクトが動かなくなる変更は、ADR に書いてから行う
