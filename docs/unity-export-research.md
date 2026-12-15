# 調べもの：Unity・VRChat へのシェーダーの書き出し（V2）

[ADR 0006](decisions/0006-major-update-v3.md) 判断3「作ったエフェクトを Unity のシェーダーとして書き出す」の前提を調べた記録（2026-12-15）。
ここに書くのは、分かったことと、次の ADR で選ぶこと。**選んだ結果は [ADR 0008](decisions/0008-ai-code-box-and-unity-export.md)**。

それぞれの項目に、根拠の強さを付けた：**［公式］**＝VRChat か Unity の文書で読んだ、**［試した］**＝この PC で動かした、
**［未確認］**＝文書に見つからなかった、または一般に言われていることで、確かめていない。

## 結論

1. **書き出せる。ただし、使える場所に差がある**。PC のアバターと、ワールド（PC・Android）には使える見込み。
   **Android・Quest のアバターには使えない**（VRChat が用意したシェーダーしか許されない）
2. **書き出す形は、文字の `.shader` ファイル1つ**（Built-in 用の、光の影響を受けない〔Unlit〕シェーダー）がよい。`.shadergraph` は勧めない
3. **VRChat は、描画の仕組みを Built-in から URP に変える予定**（時期は未発表）。変わると、書き出したシェーダーの作り直しが要るかもしれない。
   「ノードのつながりを正（もと）にする」という ADR 0006 の決め方なら、書き出す部分を足すだけで済む
4. **1つの HLSL の関数を、画面（WebGL2）と Unity の両方で使う形が成り立った**。色の変換を入れれば、Unity の中でも画面と同じ色になる（5の表）。
   作る画面で見せるコードを、Unity と同じ HLSL にできる
5. **半透明のところだけは、画面と同じ色にならない**（Unity がリニアの設定のとき）。シェーダーの中では直せないので、作る人に伝える必要がある

## 1. VRChat の今の状態（2026-12-15）

| こと | 内容 | 根拠 |
|---|---|---|
| 作る人が使う Unity | **2022.3.22f1**。12月4日の SDK 3.10.7 でも「Unity 6 に上げないで」と書かれている | ［公式］[SDK 3.10.7](https://creators.vrchat.com/releases/release-3-10-7) |
| 遊ぶ側のアプリ | Unity 6 の版を、10月2日に全員へ公開 | ［公式］[2026.3.3](https://docs.vrchat.com/docs/vrchat-202633) |
| Unity 6 用の SDK | 11月19日から公開ベータ（Unity 6000.0.67f1） | ［公式］[11月19日の開発者向け更新](https://ask.vrchat.com/t/developer-update-19-november-2026/49409) |
| 描画の仕組み | Unity 6 用の SDK でも **Built-in のまま**。「URP は、別の、あとのプロジェクト」 | ［公式］同上 |
| URP への移行 | 予定はある（Unity 6 への移行を「これからの URP の作業の予行演習」と呼んでいる）。時期と、今あるシェーダーの扱いは発表が見つからない | ［公式］[11月5日の開発者向け更新](https://ask.vrchat.com/t/developer-update-5-november-2026/49298) |
| Unity 側の予定 | Built-in は Unity 6.5 で「非推奨」。消す日は未定で、少なくとも 2028 年末までは使える（2026年2月の発表） | ［公式］[Unity の発表](https://discussions.unity.com/t/render-pipelines-strategy-for-2026/1710004/print) |

## 2. どこで使えるか

| 使う場所 | 自作のシェーダー | 注意 |
|---|---|---|
| PC のアバター | 使える見込み。制限の記述は見つからなかった［未確認］ | ほかの人の安全の設定で止められると、代わりのシェーダーで表示される（下の「代わりの表示」） |
| PC のワールド | 使える見込み。制限の記述は見つからなかった［未確認］ | |
| Android・Quest のワールド | **使える**（制限なし）。ただし重さに「非常に注意」［公式］ | 半透明は避けるように書かれている。画面全体の後処理（ポストプロセス）は無効 |
| Android・Quest のアバター | **使えない**。SDK の `VRChat/Mobile` の決まったシェーダーだけ［公式］ | 動かしたいなら、絵を画像（コマ割りの画像）に焼いて、許されたシェーダーに貼る方法が考えられる［未確認］ |

出どころ：[Android の制限](https://creators.vrchat.com/platforms/android/quest-content-limitations/)、[Android の最適化](https://creators.vrchat.com/platforms/android/quest-content-optimization)

- **代わりの表示**［公式］：シェーダーに `VRCFallback` という目印を書くと、止められたときの見え方を選べる（`Unlit`・`Toon`・`Transparent`・`Cutout`・`Hidden`＝消す、など）。
  `_MainTex`（絵）と `_Color`（色）という名前の値は引き継がれるので、書き出すときは、この名前に合わせる（[文書](https://creators.vrchat.com/avatars/shader-fallback-system)）
- **VR の両目**［公式・Unity］：両目を1回で描く方式では、決まった数行（`UNITY_VERTEX_OUTPUT_STEREO` など）が要る（[文書](https://docs.unity.com/en-us/engine/6000.0/manual/xr/graphics/stereo-rendering/single-pass-instancing)）。
  VRChat がどの方式かの公式の記述は見つからなかったが、いつも入れておけばよい

## 3. 画面のエフェクトの入力は、Unity に持っていけるか

| 画面での入力 | Unity・VRChat では | 持っていけるか |
|---|---|---|
| 時間 | `_Time.y` | ○ |
| パラメータ（数・色） | マテリアルの値（`Properties`）。アニメーションでも動かせる | ○ |
| 画像 | テクスチャ | ○ |
| 画面の取得（デスクトップを歪ませる、など） | 後ろの景色を使う `GrabPass` が近い。**Built-in 専用で、URP には無い**［公式］（[文書](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/shaders/reference/sl-reference/sl-sub-shader-object/sl-grab-pass)） | △ |
| キーを押した瞬間・マウスの位置 | シェーダーだけでは受け取れない。ワールドなら Udon、アバターならアニメーションで、マテリアルの値を動かす | △ 使う人の作業が要る |
| 音 | ワールドには、音の情報を渡す `_AudioTexture` という決まった名前がある［公式］（[文書](https://creators.vrchat.com/worlds/udon/vrc-graphics/)）。つなぐのは使う人の作業 | △ |
| 1つ前のフレームの絵（残像） | Custom Render Texture が近い［公式・Unity］（[文書](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/textures/textures-reference/class-custom-render-texture)）。アバターで使えるかは［未確認］ | △ |
| 粒の動きの計算・JavaScript | 書き出せない。粒は Unity の Particle System で作り直す | × |

○・△・×のうち、リンクの無い行は Unity の一般的な仕組みからの判断で、VRChat の中では試していない。

## 4. 書き出す形の比べ

| 形 | よい点 | 弱い点 |
|---|---|---|
| **文字の `.shader`（Built-in・Unlit）** | 1ファイルを Unity に入れるだけ。追加の部品が要らない。中身を読んで学べる | URP に変わると、直しが要るかもしれない（下） |
| 同じ `.shader` に URP 用も入れる | 仕組みが変わっても同じファイルで動く形にできる見込み（[`RenderPipeline` の目印](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/shaders/reference/sl-reference/sl-sub-shader-object/tags)と [`PackageRequirements`](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/shaders/writing-custom/shader-writing/writing-shader-tags/require-package) を使う。試していない） | 今の VRChat では使われず、試せない。VRChat の URP の形が決まってからでよい |
| `.shadergraph`（Unity のノードのファイル） | Unity でもノードのまま編集できる | Unity の Built-in 向けの対応は「互換性のためだけ」で新しい機能は入らない［公式］（[2022.3 向けの文書](https://docs.unity3d.com/Packages/com.unity.shadergraph@14.0/manual/Getting-Started.html)）。ファイルの形の説明も見つからず、こちらで作ると壊れやすい |

**URP で Built-in 用の Unlit のシェーダーがそのまま動くか**は、Unity の文書の中で書き方が食い違っている
（[変換の案内](https://docs.unity.cn/6000.0/Documentation/Manual/urp/urp-shaders/birp-urp-custom-shader-upgrade-guide.html)は「自作の Built-in のシェーダーは合わない」、
[目印の説明](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/urp-shaderlab-pass-tags)は「目印の無いものも描く」）。
実物で試すと、**そのまま描けた**［試した］：Unity 2022.3.22f1 と URP 14 で、Built-in 用の Unlit の `.shader` が、Built-in と同じ色で出た（5の表）。
ただし、試したのは光の影響を受けない1枚の板だけ。`GrabPass` を使うものは動かないはず（3の表）で、VRChat が URP でどう扱うかも分からない。

## 5. 画面用と Unity 用を、どう作り分けるか

同じエフェクトの関数を HLSL（Unity の言葉）で書き、次の2つで確かめた［試した］：

- **画面（WebGL2）**：先頭に「言葉の置き換え表」（`#define float3 vec3`・`#define lerp mix` など20行ほど）を付けるだけで、同じ関数がそのまま動き、絵が出た
- **Unity**：同じ関数を `.shader` の形に入れ、中の HLSL を Unity 2022.3.22f1 に付いている共通ファイルと一緒に、Windows の HLSL のコンパイラ（fxc）で確かめた。VR の両目用の設定でも通った

### Unity の中で、画面と同じ色になるか［試した］

Unity 2022.3.22f1 を画面なしで動かし、5つの絵（グラデーション・波と乱数・色のパラメータ・画像・半透明）を 256×256 で描いて、WebGL2 の絵と画素ごとに比べた（2026-12-15）。
数字は「いちばん大きい差」（0〜255 の段階）。**Built-in と URP で、この数字は同じだった**。

| 絵 | ガンマの設定 | リニア・変換なし | リニア・`GammaToLinearSpace` | リニア・`GammaToLinearSpaceExact` |
|---|---|---|---|---|
| グラデーション、波と乱数 | 1以下 | 74（白っぽくなる） | 5 | **1** |
| 色のパラメータ | 1以下 | 58 | 5 | **1** |
| 画像 | 0 | 0 | 5 | **0** |
| 半透明（背景と混ぜる） | 1以下 | 74 | 36（平均15） | 36（平均15） |

分かったこと：

- **色の変換は、出口の1か所ではなく3か所に要る**：出口（画面の色 → リニア）と、入口の2つ（色のパラメータ・画像。Unity がリニアに直して渡してくるので、画面の色に戻す）。
  表の「画像・変換なし」が 0 なのは、画像をそのまま出すだけで、入口と出口のずれが打ち消し合うため。途中で色を計算すると、ずれる
- **変換は `…Exact` の付くほうを使う**。付かないほうは速い近似で、最大5ずれる（気づきにくい差だが、Exact なら1以下）。`…Exact` は数を1つずつ受け取るので、赤・緑・青に3回使う
- ガンマの設定のプロジェクトでは変換しない。`UNITY_COLORSPACE_GAMMA` という目印で、同じファイルの中で分けられる
- **半透明は合わない**：背景と混ぜる計算は、シェーダーのあとに Unity がリニアの色で行うため。はっきりした形の縁では目立たず、広く薄い半透明で差が出る
- Android 用の変換（GLES3・Vulkan）も、エラー無しで通った（Android の実機では見ていない）

**まだ確かめていないこと**：VRChat の中での表示、VR の両目での表示、Android の実機。動き（時間）は1つの時刻の絵だけを比べた。

**弱い点**［試した］：HLSL では通るのに、WebGL2 では通らない書き方がある。`uv.x + 1`（小数に整数を足す）、`float a = 0`、`(float3)0.5`、`pow(2, x)`、`float3 c = float4の値`。
ノードから作るコードは `1.0` のように書けば避けられるが、**人が手でコードを書く画面では、初めての人がすぐに当たる**。

| 作り分けの方法 | よい点 | 弱い点 |
|---|---|---|
| **案A：HLSL の関数＋置き換え表** | 部品を足さない。作る画面で見せるコードが、Unity に持っていくコードと同じ。ブラウザだけの版（D2）でも動く | 上の「通らない書き方」を、直すか、分かりやすいエラーにする必要がある。WebGPU（WGSL）には使えない |
| 案B：変換の道具 [Slang](https://github.com/shader-slang/slang) | HLSL に近い言葉で書け、HLSL・GLSL などを出せる［公式］ | ブラウザでの動作と WebGPU 向けの出力が「実験的」［公式］。WebGL2 用を出せるかは書かれていない。VRChat 用の `.shader` の外側は自分で作る |
| 案C：変換の道具 [naga](https://github.com/gfx-rs/wgpu/tree/trunk/naga)（Rust） | WebGPU の言葉（WGSL）から、HLSL と WebGL2 用を出せる［公式］ | HLSL を読めないので、作る人が書くのは WGSL になる。覚えた言葉が Unity と違う。出てくる HLSL の読みやすさは見ていない |
| 案D：ノードごとに、画面用と Unity 用を別々に書く | 道具に頼らない | 同じものを2回書くので、ずれる。手で書いたコードは変換できない |

**今の見立て**：案A。v3 は WebGL2 でも動くように作る（ADR 0007）ので、ノードのエフェクトは WebGL2 だけで足り、WebGPU は数万粒の計算（C1）など、書き出さない表現に限ればよい。

### 書き出す `.shader` の形（案A のとき）

```hlsl
Shader "ScenePlus/エフェクトの名前"
{
    Properties { _MainTex ("Texture", 2D) = "white" {}  /* ほかのパラメータ */ }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "VRCFallback"="Hidden" }
        Pass
        {
            Blend SrcAlpha OneMinusSrcAlpha  ZWrite Off  Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "UnityCG.cginc"
            // appdata・v2f・vert は、どのエフェクトでも同じ（VR の両目用の決まった行を含む）
            // ↓ ここに、画面で動いているものと同じ関数が、そのまま入る
            float4 SP_Main(float2 uv, float time) { /* ... */ }
            // 色のパラメータと画像は、画面の色に戻してから使う（LinearToGammaSpaceExact）
            // frag は、SP_Main を呼び、色の変換（GammaToLinearSpaceExact）をして返す
            ENDCG
        }
    }
}
```

## 6. 次の ADR（V3）で選ぶこと

1. 書き出す形：文字の `.shader`（Built-in・Unlit）だけで始めるか
2. 作り分けの方法：案A でよいか。人が書くコードの「通らない書き方」を、自動で直すか、エラーで教えるか
3. 書き出せないノード（画面の取得・キー・マウス・粒）の見せ方：ノードに「Unity には持っていけない」と印を付けるか
4. 止められたときの見え方（`VRCFallback`）の初めの値：消す（`Hidden`）か、絵だけ出す（`Unlit`）か
5. Android・Quest のアバター向けに、画像に焼く書き出しを足すか（あとでもよい）
6. 半透明が画面と同じ色にならないことを、どう伝えるか（書き出すときに一言出す、など）

書き出した `.shader` の Unity での見え方と、URP での動きは、2026-12-15 に確かめた（5の表）。

## 用語メモ

- **Built-in・URP**：Unity の描画の仕組みの種類。Built-in が昔からのもの、URP が新しいもの。シェーダーの書き方が違う
- **HLSL・GLSL・WGSL**：シェーダーを書く言葉。Unity は HLSL、WebGL2 は GLSL、WebGPU は WGSL
- **ガンマ・リニア**：Unity の色の計算のしかたの設定。リニアは光の量のまま計算し、ガンマは画面に出す色の数字のまま計算する。ブラウザの重ね合わせは、ガンマと同じ考え方
- **Unlit**：部屋の光や影の影響を受けず、計算した色をそのまま出すシェーダー
- **マテリアル**：シェーダーに、色や画像などの値を入れたもの。Unity で物に貼る
- **Udon**：VRChat のワールドを動かすプログラムの仕組み
- **コンパイラ**：人が書いたコードを、機械が動かせる形に変える道具。書き方の間違いも見つける
