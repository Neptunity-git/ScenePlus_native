# 運営ルール・規約：ScenePlus+_native

チーム共通の規約（開発プロセス、ADR の形式、判断の記録、Claude の使用量の抑え方）は、teamNeo の `docs/conventions.md` に従う。
このファイルには、ScenePlus+ に固有のことだけを書く。文中の `<teamNeo>` は teamNeo のフォルダの場所（手元の `CLAUDE.md` に書いてある）。

## このプロジェクトでの teamNeo の使い方（ADR 0001）

- **コードは今の場所**（`src/`・`assets/`・`build/`）。teamNeo の `work/` には移さない
- **Qwen（ローカルの実装担当）への委任は、当面しない**。そのため `tasks/`・`config.yaml` は手元にだけ置く
  （teamNeo の `inbox` がこのプロジェクトを見つけるのに使う）。任せ始めるときは、ADR 0001 判断1の「後で見直す条件」に従って、新しい ADR を作る
- **使うもの**：ADR（`docs/decisions/`）、やることの一覧（`docs/backlog.md`）、引き継ぎメモ（`docs/session-handoff.md`）、
  teamNeo のお知らせの確認（下の欄）、申し送りの受け箱（`requests/`）、確認係（`.claude/agents/verifier.md`）

## 公開リポジトリでの決まり（ADR 0001 判断2）

- **手元にだけ置くもの**（`.gitignore` 済み）：`CLAUDE.md`・`config.yaml`・`tasks/`・`logs/`・`docs/session-handoff.md`・
  `requests/` の中身（`README.md`・`TEMPLATE.md` は公開）
- **公開する文書に書かないもの**：手元のフォルダの場所、メールアドレス、秘密の値、ほかのプロジェクトとのやりとりの中身。
  teamNeo の文書は「teamNeo の `docs/…`」と書く
- 安全に関わる見つけごと（使う人を危険にさらすもの）は、直す前に、悪用の手順まで公開の文書に書かない

## 作業の流れ（ADR 0001 判断4）

- **Claude はブランチで作業する**（名前の例：`chore/electron-45`、`feat/rust-input`、`fix/capture-display`）。
  手元で `bun run build` と型の確認（`npx tsc --noEmit -p .`）を通してからコミットする
- **PR は作らない**（発案者の一人のプロジェクト。2026-12-14 に発案者が決めた）。CI の `check.yml` は PR でしか動かないので、手元のビルドを確認の代わりにする
- **main への入れ方**：アプリの動きに関わる変更は、発案者が実機で確かめてから、main に merge して push する。文書だけの変更は、そのまま merge して push する
  （main への push で `build.yml` がインストーラーを作る）
- やることを始めるとき・終えたときは、`docs/backlog.md` を更新する。順番を変えるときは ADR を足す

## ビルドと確認

- **ビルド**：`bun install` → `bun run build`（TypeScript と C++ のアドオン。Rust を入れたら Rust も）。起動は `bun run start`。インストーラーは `bun run build:win`
  （bun が PC に無ければ、`npx -y bun …` で動く）
- **インストーラーまで作って確かめる**：Electron・electron-builder・ネイティブのアドオン（uiohook-napi・`src/native/`・Rust）を変えたときは、
  `bun run build` のあとに `bun x electron-builder --win --publish never` も手元で通す。インストーラー作りは main に push したときの CI（`build.yml`）でしか動かないので、
  手元で通さないと main が壊れてから気づく（2026-12-14 に、古い node-abi が Electron 45 を知らずに失敗した。ADR 0004 の追記）
- **必要なもの**：Windows 10/11、Node.js 20 以上、Bun、C++ のビルドツール（Visual Studio Build Tools）。Rust を入れたあとは Rust（`rustup` の stable）も
- **画面の確認は発案者が行う**：透明な全画面ウィンドウとキーのフックを使うので、Claude がマウスやキーを動かして試さない。
  Claude は、ビルドとコードの確認までを済ませ、発案者に「何を・どう試し・何が見えたら成功か」を手順で渡す
- **自動テスト**：まだ無い（`docs/backlog.md` の G2）。できたら、ここにコマンドを書く

## teamNeo のコマンド（WSL の bash で、teamNeo のフォルダに移動してから）

```bash
cd <teamNeo>
python3 -m orchestrator inbox      # 作業の始めに：未確認のお知らせ・このプロジェクト宛ての申し送り・自分が出した要望の状況
```

Qwen に任せ始めたら、teamNeo の `templates/project/docs/conventions.md` にある `status`・`run`・`approve` などのコマンドと、朝の確認の流れを、ここに写す。

## teamNeo のお知らせ

teamNeo の `docs/changes.md` を確認済みの日付：2026-12-14（teamNeo を取り入れた日。ひな形はこの日のものを写したので、それ以前のお知らせは反映済み）

## このプロジェクト固有の規約

- **既存の資料**：`開発資料/` に、teamNeo を入れる前の要件定義書・ロードマップ・使い方の構想がある。`docs/proposal.md` と
  `docs/requirements.md` は、それを指したうえで、今の状態との差を書く。古い資料は消さない（README から指されている）
- **クリエイター向けの決まり**（meta.json・`init`/`render`/`release`・SDK）を変えるときは、`assets/docs/Official_Guide_For_Creators.md` も同じコミットで直す。
  すでに配られているエフェクトが動かなくなる変更は、ADR に書いてから行う
