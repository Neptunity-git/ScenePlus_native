# 監視項目：ScenePlus+_native

月1回の「チーム点検」で Claude が確認する項目。

## 実装モデル

- 実装は Claude が書く（teamNeo の ADR-0024 で Qwen への委任が無くなった）。見る項目は無い

## このプロジェクトで使うツール・ライブラリ

- **Electron**：安全の修正が出るのは、新しい3つの版だけ（約8週ごとに新しい版が出る）。今の版が外れていないかを確かめる
  （2026-12-14 に 41 から 45.7.0 へ上げた。ADR 0004。次の 46 が出ると、対象は 44〜46 になる）
- **uiohook-napi**：R1 で Rust に置き換える予定。置き換えるまでは、Electron の新しい版で動くかを確かめる
- **node-addon-api / node-gyp**（`v2/src/native/keyblock.cpp`）：R1 で Rust に置き換える予定
- **node-abi**（electron-builder の中の部品）：Electron の新しい版に上げるときは、`bun.lock` の node-abi がその版を知っているか（知らないとインストーラー作りが止まる。ADR 0004 の追記）
- **napi-rs**（R1 から）：Electron の版を上げたときに、作った `.node` が読み込めるか
- **Bun**：ビルドに使う。CI は `oven-sh/setup-bun`
- **Dependabot**：開いたままの PR が溜まっていないか（2026-12-14 に 6件を Electron 45 の更新に含めて閉じた）
- **`npm audit`**：利用者の PC に入る部品（`npm audit --omit=dev`）は 0件であること。開発用は、electron-builder の中の部品に high 2・moderate 11 が残る（2026-12-14。ADR 0004 判断4 で受け入れ）。増えていないか、直った版が出ていないか
- **`protocol.registerFileProtocol`**：Electron の「壊れる変更」の一覧で、消すと告知されていないか（告知されたら backlog の G6 を最優先）

## 互換性（GPU / Windows など）

- **WebGPU**（P4 から）：Electron の中の Chromium で、Windows の GPU ごとに使えるか。使えないときは WebGL2 で描けるようにしておく
- **Windows Graphics Capture**（C3 から）：Windows 10 1903 以降。会社や学校の PC で、制限されていないか
- **VRChat が求める Unity の版と、描画の仕組み**（v3 の書き出し）：今は 2022.3.22f1・Built-in。Unity 6 用の SDK が正式になったか、URP への移行の時期と今あるシェーダーの扱いが発表されたか（`docs/unity-export-research.md` の1）
