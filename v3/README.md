# ScenePlus+ v3（作っている途中。テスト版 3.0.0-beta.3）

使う人向けの説明書は [GUIDE.md](GUIDE.md)。ここは、作る人向け。

叩くとエフェクトが出る、透明な画面とコントロールパネル。v2 のコードとは別に、ここで作り直している（[ADR 0016](../docs/decisions/0016-v3-architecture.md)）。
いまあるのは、1段め（骨組み・初めから入っている素材20個（[ADR 0034](../docs/decisions/0034-material-first.md)。うち3つは、マウスでなぞって遊ぶもの。2つは、開いているウィンドウに積もるもの。3つは、デスクトップそのものが変わるもの））と、2段めの作る画面のうち、値を変えるところと、ノード（箱を線でつなぐ。箱は53種。[ADR 0019](../docs/decisions/0019-first-boxes-and-saved-shape.md)）と、同じつなぎ方を文字で書くコード（[ADR 0020](../docs/decisions/0020-code-view.md)）と、生成AI の下書きの貼り付け（[ADR 0021](../docs/decisions/0021-ai-draft.md)）。箱が1つだけのものも、同じ画面で開く（[ADR 0044](../docs/decisions/0044-one-editor-and-drag-to-toolbox.md)）。作る画面の枠は、大きさも置き場所も変えられる（[ADR 0022](../docs/decisions/0022-editor-frames.md)）。線を何もない所で放すと、つながる箱だけが並び、道具箱の種類は別の枠にも出せる（[ADR 0026](../docs/decisions/0026-joinable-boxes-and-kind-frames.md)）。作った箱は、道具箱へ引っぱって入れると使い回せる（[ADR 0023](../docs/decisions/0023-my-boxes.md)）。JavaScript の箱は、絵のほかに数と色も出せる（[ADR 0024](../docs/decisions/0024-js-number-boxes.md)）。作ったエフェクトは、フォルダに分けたり、さがしたりできる（[ADR 0027](../docs/decisions/0027-effect-folders.md)）。HTML ファイル1つに書き出して、ブラウザで動かしたり、人に渡したり、箱に戻したりできる（[ADR 0014](../docs/decisions/0014-package-format.md)・[0030](../docs/decisions/0030-html-export-details.md)）。道具箱の箱も、1つだけを同じように渡せる（[ADR 0031](../docs/decisions/0031-share-one-box.md)）。ふつうの HTML のページも、まるごとエフェクトにできる（[ADR 0036](../docs/decisions/0036-whole-html-details.md)）。作る順番は [ADR 0017](../docs/decisions/0017-v3-recording-closing-and-order.md)。

## 動かす

要るもの：Windows 10/11、Node.js 24、Rust（`rustup` の stable）、C++ のビルドツール（Visual Studio Build Tools）。

```
npm ci
npm run start            画面をまとめて、本体を作り、起動する（初めては数分かかる）
```

できあがるのは `app/target/release/sceneplus.exe`。次からは、これを直接開いてもよい。終わるときは、パネルの × を押す。
`sceneplus.exe --perf` で起動すると、速さの記録が `%APPDATA%\com.sceneplus.desktop\perf\` に残る。設定（`settings.json`）・割り当て（`keys.json`）・作ったエフェクト（`effects/<番号>/effect.json`）・HTML のエフェクトのために取り込んだ道具（`tools/`）・道具箱に入れた箱（`boxes/<番号>/box.json`）・エフェクトのフォルダ分け（`folders.json`）も、`com.sceneplus.desktop` の中にある。

## 中の分け方

| フォルダ | 中身 |
|---|---|
| `engine/` | エフェクトを動かす・描く。Tauri の機能は使わない。初めから入っている素材のコードは `engine/samples/`、箱は `engine/parts/`（1ファイルに1つ）。箱とつながりの形は `graph.ts`、1つのシェーダーにまとめるのは `shader.ts`、作る画面の小さな絵は `lab.ts`。前のコマを覚える箱（「触った跡」。[ADR 0049](../docs/decisions/0049-touch-trace-box.md)）を進めるのは `memory.ts`、触り方の形とお手本の指は `touch.ts`。使う人の画像を受け取る箱（[ADR 0054](../docs/decisions/0054-own-image-box.md)）の見本の絵は `photo.ts`。音を使う箱（[ADR 0055](../docs/decisions/0055-sound-box.md)）が要る音と、見本の拍子は `sound.ts`。どのキーがキーボードのどこにあるかは `keyplace.ts`（[ADR 0051](../docs/decisions/0051-key-place-boxes.md)）。開いているウィンドウの、見えている上のふちを取り出すのは `windows.ts`（[ADR 0052](../docs/decisions/0052-pile-on-open-windows.md)）。Unity の `.shader` は `unity.ts`、ワールドを囲む背景にするときの計算は `sky.ts`。HTML をまるごとエフェクトにしたものを動かすのは `pages.ts`（外の側）と `bridge.ts`（ページの前に足す橋渡し）。HTML への書き出しは `page.ts` で、書き出した HTML にそのまま入る決まり文句は `engine/page/`（`memory.ts` を直したら、同じ計算の `page/memory.js` も直す。`npm run test:page` が、絵の違いを見つける）、鍵を抜くのは `secrets.ts` カメラを開いて1コマずつ渡すのは `webcam.ts`（箱に渡す形は `camera.ts`。[ADR 0057](../docs/decisions/0057-camera-boxes.md)）。画面の絵を箱に渡す形は `desktop.ts`（[ADR 0058](../docs/decisions/0058-desktop-picture-box.md)） |
| `studio/` | コントロールパネル（React）。中は、下の表 |
| `overlay/` | 透明な画面。エフェクトを並べるだけ。同じコードの窓が2枚あり、画面を変えるエフェクトだけは手前の `glass` に出す（[ADR 0058](../docs/decisions/0058-desktop-picture-box.md) 判断3） |
| `app/` | Rust の本体。キー（`hook.rs`）・クリックとホイール（`click.rs`。使うエフェクトが出ている間、使うものだけを受け取る。[ADR 0050](../docs/decisions/0050-right-click-and-wheel.md)）・窓ごとの「これを使う」という頼みを合わせる所（`asks.rs`）・入力欄の見分け（`focus.rs`）・行き先の判断（`engine.rs`）・窓合わせ（`fit.rs`）・開いているウィンドウの場所（`windows_seen.rs`。使うエフェクトが出ている間だけ調べる）・画面の絵（`desktop.rs`。使うエフェクトが出ている間だけ撮り、箱の小窓と同じメモリに書く。[ADR 0058](../docs/decisions/0058-desktop-picture-box.md)）・PC の音とマイクの大きさ（`sound.rs`。許されていて、使うエフェクトが出ている間だけ聞く。[ADR 0055](../docs/decisions/0055-sound-box.md)）・守り（`guard.rs`）・HTML のエフェクトのページを渡す所（`pages.rs`）・道具の取り込み（`tools.rs`）・保存（`store.rs`。作ったものの棚は `shelf.rs`、フォルダ分けは `folders.rs`）・書き出したファイルを置いて開く（`export.rs`） |
| `release/` | 人に配るもの：一緒に入れる文（`readme.txt`）・公開の文（`notes.md`）・部品の使用条件を集める `notices.mjs`・まとめて作る `pack.mjs` |

### `studio/` の中

直下は、画面の組み立て（`App.tsx`）・見た目（`style.css`）・本体への入り口だけ。本体を呼ぶのは `backend.ts` からだけで、ふつうのブラウザで開くと `browser.ts` が代わりをする。
画面に出す文は、初心者ビューの言葉で書いて `tr("…")` に入れる。名前などを差し込むときは ``tr`「${name}」を…` `` と書く（通し忘れは `npm test` が見つける）。
新しいファイルは、下のどれかに置く。`.tsx` は描く部品、`.ts` は画面に触らない計算（テストはこちらに書く）。

| フォルダ | 中身 | 主なファイル |
|---|---|---|
| `panel/` | パネル：キーボードと、エフェクトの一覧 | `Keyboard.tsx`・`board.ts`（割り当ての変え方）・`SetBar.tsx`・`Library.tsx`・`FolderTabs.tsx` と `folders.ts`（フォルダとさがし方）・`Detail.tsx`（右下の欄）・`SettingsDialog.tsx` |
| `editor/` | エディター：ノードの画面・道具箱・枠 | `Nodes.tsx` と `layout.ts`（置き場所の計算）・`Make.tsx`（上の帯と右の欄）・`edit.ts`（箱と線の変え方）・`history.ts`・`Workspace.tsx` と `dock.ts`（動かせる枠）・`Toolbox.tsx`・`Tile.tsx`・`kinds.ts`（箱の種類。分け方は2つ。[ADR 0056](../docs/decisions/0056-two-toolbox-views.md)）・`shelf.ts`（自分の箱）・`Join.tsx`（線を放すと出る小窓）・`HtmlPane.tsx`（HTML をまるごとの画面） |
| `code/` | コードを書く欄 | `Script.tsx` と `code.ts`（つなぎ方のコード）・`BoxCode.tsx`（箱のコード）・`CodeArea.tsx`・`suggest.ts`（補完）・`words.ts`（言葉と説明） |
| `ask/` | 生成AI に頼む文と、答えの読み取り | ノードごと：`AskAi.tsx`・`draft.ts`・`guide.md`（質感・反応・形の箱に分けて作らせる。[ADR 0047](../docs/decisions/0047-split-works-into-skin-reaction-shape.md)。答えの書き間違いの読み替えと、形を立体に見せる道具は [ADR 0048](../docs/decisions/0048-shape-tools-and-forgiving-reader.md)）。素材1つ：`material.ts`・`material/`（頼む文と、AI に呼ばせる道具の関数）。箱1つ：`AskBox.tsx`・`newbox.ts`・`box/`（[ADR 0038](../docs/decisions/0038-ask-ai-for-a-new-box.md)）。HTML：`html.ts`・`html/ask.md`。箱1つと作品の両方で、要るときだけ入れる：`windows.md`（ウィンドウの場所の使い方。[ADR 0052](../docs/decisions/0052-pile-on-open-windows.md) 判断8）。どれでも使う：`AskParts.tsx`・`answer.ts` |
| `export/` | 書き出しと、もらったファイル | `pack.ts`（箱のデータを入れる・読む）・`Files.tsx`・`ExportMenu.tsx`・`FilmOut.tsx`（連番画像）・`UnityOut.tsx`（Unity に入れる `.unitypackage`。中身は `engine/unity.ts`・`engine/unitypack.ts`・`engine/unity/ScenePlusTouch.cs`。[ADR 0053](../docs/decisions/0053-unity-touch-package.md)）・`SkyOut.tsx`（ワールドの背景） |
| `common/` | あちこちで使うもの | `effects.ts`（作ったエフェクト）・`Monitor.tsx`・`trying.ts`（画面に出してみる）・`Header.tsx`・`Name.tsx`・`Tips.tsx`・`Toast.tsx`・`photo.ts`（選んだ画像を縮めて、箱の値にする）・`HearSound.tsx`（音を使ってよいかをたずねる欄と、マイクを選ぶ欄）・`SeeCamera.tsx`（同じく、カメラ）・`prefs.ts`（設定を、離れた部品から読む）・`tr.ts`（画面の言葉。[ADR 0056](../docs/decisions/0056-two-toolbox-views.md)） |

`app/bindings.ts` は、Rust の定義から自動で作る。命令や知らせを変えたら `npm run bindings` を動かして、一緒にコミットする。

## 確かめる

```
npm run types            型
npm test                 割り当て・出番・箱の読み取り・つなぎ方・コードの読み書き・補完・AI の答えの読み取り（作品と、素材1つと、新しい箱1つ）・道具箱の自分の箱・エフェクトのフォルダ・値の変え方・戻す・枠の並べ方・JavaScript の数と色・HTML の書き出しと読み戻し（エフェクトと、箱1つ）・鍵を抜くところ・連番画像の段取り
npm run web              画面をまとめて dist/ に置く（下の5つの前に要る）
npm run test:screen      画面を出さない Edge で、パネルを操作する（test/out/ に写真が残る）。10 に分けて同時に動かす。
                         1つだけなら npm run test:screen -- html（panel・nodes・ask・boxes・files・html・keys・photo・sound・camera）
npm run test:page        書き出した HTML が、アプリの中と同じ絵になるかを、点ごとに比べる（約1分。test/out/page/ に HTML が残る）。
                         片方だけなら npm run test:page -- pictures（絵を比べる）／ clock（本物の時計で動かす）
cargo test --manifest-path app/Cargo.toml     保存・キー・判断
npm run test:app         本体を約20秒動かす（先に cargo build --release --manifest-path app/Cargo.toml）。
                         透明な画面に素材が出る。キーは受け取らず、マウスも動かさない
npm run test:app:html    本体で、HTML のエフェクトを確かめる（約30秒）：外へ持ち出せない・固まっても片付く・道具を取り込める
npm run test:app:camera  本体で、カメラを使うエフェクトを確かめる（約20秒。WebView の中の偽物のカメラを使い、本物は開かない）
npm run test:app:desktop 本体で、画面の絵を使うエフェクトを確かめる（約20秒。パネルが全画面で出る。画面の絵は保存しない。スクリーンセーバーが出ていると測れない）
```

- ふだんは、変えたところに関わるものだけを手元で動かす。CI（`.github/workflows/v3.yml`）は、配るときだけ動かす（版のタグを付けるか、`gh workflow run v3.yml --ref ブランチ`）。名前が `test:app` で始まるもの以外が動き、失敗すると、その組の写真が `out-…` という名前で残る（`gh run download` で受け取る）
- CI でだけ失敗するのは、たいてい、GitHub の PC に GPU が無くて遅いため。手元でまねる方法は `test/edge.mjs` の初めに書いてある
- 生成AI に渡す文は、必ず `asCode`（`studio/ask/answer.ts`）を通す。絵の言葉で終わる文は、コードの代わりに画像が返ってくることがある（[ADR 0046](../docs/decisions/0046-ask-for-code-not-pictures.md)）
- 生成AI に頼む文を変えたら、`test/compare/` で確かめる：頼む文を作り、軽いモデルに答えさせ、絵を並べて見る。素材は `make-prompts.mjs` で作った文に答えさせ、`look.mjs` で並べる（重さも測れる。道具を書き直したとき、前の絵と変わっていないかは `diff.mjs`、道具なしと比べるなら `render.mjs`）。お題に合う道具の組と、合う言葉の表は `studio/ask/material/scenes.md`。HTML は `html.mjs`、新しい箱1つは `box.mjs`、箱を組み合わせた作品は `nodes.mjs`（前の頼む文の答えと並べて見られる。触って遊ぶものは、マウスでなぞって撮る）。つまみが本当に効くかは、`node test/compare/knobs.mjs 素材.hlsl` で測る
- `npm test` が「failed to find the current suite」で止まるときは、フォルダの場所が小文字の `c:` になっている。`C:` に移ってから動かす
- 積もる箱（`engine/parts/pile.hlsl`）と、その素材を直したら、`node test/windows/shots.mjs 出す絵.png snow 1280 dark 0.45,12.4,21.6,24.12,32` で、ウィンドウを動かしながら描いた絵を並べて見る（何秒に何が起きるかは、ファイルの初めに書いてある）。`END=8` で、消えるところも見られる。`STOP=12` を付けると、量が勝手に増えていないかを数で出す
- 透明な画面のキーの受け取り・クリックの通り抜け・Ctrl の2回押しは、自動では確かめられない。実機で人が試す

## 人に配る

1. 版を上げる：`app/tauri.conf.json`・`app/Cargo.toml`（`cargo check` で `Cargo.lock` も変わる）・`release/readme.txt`・`release/notes.md`
2. push して、`gh workflow run v3.yml --ref ブランチ` で CI を動かす。確認が全部通ると、続けてインストーラーと ZIP を作り、きれいな PC で「入れる → 開く → 消す」を試す（`release/try.ps1`）
3. `gh run download <番号> -n ScenePlus-v3 -D <フォルダ>` で受け取り、`gh release create v<版> --draft --prerelease --target <コミット> --title <名前> --notes-file notes.md <ファイル>` で下書きを作る。`--prerelease` を付けると、v2 が「最新」のままになる
4. 下書きを見て、公開のボタンを押すのは発案者（[ADR 0037](../docs/decisions/0037-beta-release.md)）

手元で作るときは `npm run web` → `npm run pack`。`release/out/` にできる。
