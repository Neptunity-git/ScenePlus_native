// エフェクトを、Unity（Built-in。VRChat と同じ）の .shader ファイル1つに書き出す（ADR 0008 判断1・5、ADR 0033）。文字を組み立てるだけで、動かさない。
// 箱の HLSL は、画面で動いているものをそのまま入れる。Unity に無いもの（キー・マウス）は決まった値にし、「叩いてからの秒」は自動で繰り返す。
import { howOf, type Effect } from "./effect";
import { boxOf, keeps, liveWires, nodeOf, onScreen, PHOTO, screenOf, stripComments, takesPhoto, toOf, valueOf, type Arg, type Node } from "./graph";
import { oneLine } from "./page";
import { unityParts } from "./shader";
import { rides, roundOf, SKY_SINCE, skyMath, type Sky } from "./sky";

export type UnityOut = { shader: string; /** Unity では決まった値に置き換えたもの。書き出したあとに見せる */ fixed: string[] } | { problem: string; /** JavaScript の箱があって書き出せない。画像の書き出しをすすめる */ js?: boolean };

/** Unity の Properties の、表示の名前に置く文字。" と改行で、はみ出さないようにする */
const label = (s: string) => oneLine(s).replace(/"/g, "”");
/** Properties の数。細かすぎる端数は落とす */
const num = (x: number) => String(Number.isFinite(x) ? +x.toFixed(6) : 0);
const rgb = (hex: string) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255 || 0));
const ascii = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Unity の Material の「Shader」の欄に出る名前（ScenePlus/ のあと）。/ は、Unity ではメニューの区切りになるので替える */
export const shaderName = (name: string) => label(name).replace(/\//g, "／") || "エフェクト";
/** 背景のほうの名前。平らな板のほうと、一緒に入れられるように分ける */
export const skyName = (name: string) => `${shaderName(name)}（背景）`;

function range(a: Arg) {
  return a.min < a.max ? `Range(${num(a.min)}, ${num(a.max)})` : "Float";
}
/** 箱1つぶんの、変えて遊べる値。名前は、シェーダーの中の名前（shader.ts と同じ p番号_引数・q番号_引数） */
function properties(e: Effect, n: Node): string[] {
  const wires = liveWires(e);
  const photo = takesPhoto(n) ? [`    [NoScaleOffset] photo${n.id} ("${label(n.name)}：${label(boxOf(n).args.find((a) => a.name === PHOTO)!.label)}", 2D) = "black" {}`] : [];
  return [...photo, ...boxOf(n).inputs.filter((a) => a.type !== "image").flatMap((a) => {
    const wired = wires.some((w) => w.to === n.id && w.slot === a.name), name = `${label(n.name)}：${label(a.label)}`;
    if (a.type === "color") return wired ? [] : [`    p${n.id}_${a.name} ("${name}", Color) = (${rgb(String(valueOf(n, a))).join(", ")}, 1)`];
    const v = Number(valueOf(n, a));
    if (!wired) return [`    p${n.id}_${a.name} ("${name}", ${range(a)}) = ${num(v)}`];
    return [`    p${n.id}_${a.name} ("${name}（線の数が 0 のとき）", ${range(a)}) = ${num(v)}`, `    q${n.id}_${a.name} ("${name}（線の数が 1 のとき）", ${range(a)}) = ${num(toOf(n, a))}`];
  })];
}

/** Unity に無いので、決まった値に置き換えるもの。板のほうは、ウィンドウと音のほかは、一緒に書き出すスクリプトが付いていれば届く（V21）。背景のほうは、どれも届かない */
const FIXED: [RegExp, (hold: boolean) => string][] = [
  [/\bkeyCount\b/, () => "叩いた回数（keyCount）は、いつも 1"],
  [/\bkeyTime\b/, () => "最後に叩いてからの秒（keyTime）は、叩いてからの秒と同じ"],
  [/\bkeyHeld\b/, (hold) => (hold ? "押している間（keyHeld）は、ずっと押している" : "押している間（keyHeld）は、いつも 0（離している）")],
  [/\bkeyPlace\b/, () => "叩いたキーの場所（keyPlace）は、いつも真ん中"],
  [/\bmouse\b/, () => "マウスの位置（mouse）は、いつも真ん中"],
  [/\bmouseWheel\b/, () => "回したホイール（mouseWheel）は、いつも 0（回していない）"],
  [/\bsound(Pc|Mic)\b/, () => "音（soundPc・soundMic）は、いつも 0（鳴っていない）"],
  [/\bcamera(Image|Before)\b/, () => "カメラ（cameraImage・cameraBefore）は、いつも何も映っていない"],
  [/\bcameraMove\b/, () => "カメラの前の動き（cameraMove）は、いつも 0（動いていない）"],
  [/\bscreenImage\b/, () => "画面の絵（screenImage）は、いつも何も映っていない"],
  [/\bwindowTop\b/, () => "ウィンドウのふち（windowTop）は、いつも画面の下だけ"],
];

/** 平らな板の .shader と、背景の .shader の、どちらにも入れる計算 */
const COMMON = `      // 画面（ブラウザ）の書き方で書かれていても通るように
      #define vec2 float2
      #define vec3 float3
      #define vec4 float4
      #define mat2 float2x2
      #define mat3 float3x3
      #define mix lerp
      #define fract frac
      float windowTop(float2 p) { return p.y + screenEdge.y; }
      float4 emptyImage(float2 p) { return float4(0.0, 0.0, 0.0, 0.0); }
      // 色の値は、画面の色（sRGB）に戻してから箱に渡す
      float3 SP_Color(float4 c)
      {
      #ifdef UNITY_COLORSPACE_GAMMA
        return c.rgb;
      #else
        return float3(LinearToGammaSpaceExact(c.r), LinearToGammaSpaceExact(c.g), LinearToGammaSpaceExact(c.b));
      #endif
      }`;
const FINISH = `      // ───── ここから下は、どのエフェクトでも同じ決まり文句 ─────
      float4 SP_Finish(float4 c)
      {
        c = max(c, 0.0);
        c.rgb = min(c.rgb, 1.0);
        c.a = saturate(max(c.a, max(c.r, max(c.g, c.b))));
        return c;
      }`;
const body = (s: string) => s.split("\n").map((l) => (l ? `      ${l}` : l)).join("\n");
const partsText = (e: Effect, id: number, own = 0) => body(unityParts(e, id, own).replace(/^#line 1 (\d+)$/gm, (_, id: string) => (id === "0" ? "" : `\n// ───── 箱：${oneLine(nodeOf(e, Number(id))!.name)} ─────`)));

/** 前のコマを覚える箱の、次の1コマを描く Pass。画面には出ない（LightMode が、Unity の知らない名前のため）。スクリプトが、名前で探して、1秒に60回動かす */
const keepPass = (e: Effect, n: Node) => `
    // ───── 箱「${oneLine(n.name)}」が、触った所を覚えるところ。画面には出さず、スクリプト（ScenePlusTouch）が1秒に60回動かす ─────
    Pass
    {
      Name "SP_KEEP${n.id}"
      Tags { "LightMode"="ScenePlusKeep" }
      Blend Off
      ZWrite Off
      ZTest Always
      Cull Off
      CGPROGRAM
      #pragma target 3.0
      #pragma vertex vert_img
      #pragma fragment keep
      sampler2D _SPWas; // 1コマ前の、この箱の絵
      float _SPAgo;     // まとめて進めるとき、いまから何秒前の分か
${partsText(e, n.id, n.id)}

      float4 keep(v2f_img i) : SV_Target
      {
        SP_Begin(_SPAgo);
        float2 uv = float2((i.uv.x * 2.0 - 1.0) * _SPAspect, i.uv.y * 2.0 - 1.0);
        return clamp(box${n.id}_out(uv), -6e4, 6e4);
      }
      ENDCG
    }
`;
/** 覚えた絵を、なめらかに読める絵に写す Pass */
const SHOW_PASS = `
    // ───── 覚えた絵を、ほかの箱が読む絵に写す ─────
    Pass
    {
      Name "SP_SHOW"
      Tags { "LightMode"="ScenePlusKeep" }
      Blend Off
      ZWrite Off
      ZTest Always
      Cull Off
      CGPROGRAM
      #pragma target 3.0
      #pragma vertex vert_img
      #pragma fragment show
      sampler2D _SPWas;
      float4 show(v2f_img i) : SV_Target
      {
        float4 c = tex2Dlod(_SPWas, float4(i.uv, 0.0, 0.0));
        return float4(c.rgb, min(c.a, 1.0));
      }
      ENDCG
    }
`;

/** sky があれば、平らな板ではなく、ワールドを囲む背景（スカイボックス）にする（ADR 0035） */
export function toUnity(e: Effect, sky?: Sky): UnityOut {
  const bad = e.nodes.find((n) => boxOf(n).problem);
  if (bad) return { problem: `箱「${bad.name}」のコードが、うまく読めません。直してから書き出してください` };
  const screen = screenOf(e), last = screen && liveWires(e).find((w) => w.to === screen.id);
  if (!last) return { problem: "「画面」に、■ 絵 がつながっていません。つないでから書き出してください" };
  const used = onScreen(e), js = used.filter((n) => n.kind === "js");
  if (js.length) return { js: true, problem: `JavaScript の箱（${js.map((n) => `「${n.name}」`).join("")}）は、Unity では動かないので、.shader にできません` };
  const kept = used.filter(keeps), piles = kept.filter((n) => /\b(lastNear|windowTopWas|windowMove)\b/.test(stripComments(n.code)));
  if (piles.length) return { js: true, problem: `開いているウィンドウに積もる箱（${piles.map((n) => `「${n.name}」`).join("")}）は、Unity にはウィンドウが無いので、書き出せません` };
  if (sky && kept.length) return { js: true, problem: `触って遊ぶ箱（${kept.map((n) => `「${n.name}」`).join("")}）は、ワールドの背景にはできません。板に貼る「Unity」のほうなら書き出せます` };
  if (sky && used.some(takesPhoto)) return { js: true, problem: `自分の画像を使う箱（${used.filter(takesPhoto).map((n) => `「${n.name}」`).join("")}）は、ワールドの背景にはできません。板に貼る「Unity」のほうなら書き出せます` };
  const odd = used.find((n) => boxOf(n).args.some((a) => !ascii.test(a.name)));
  if (odd) return { problem: `箱「${odd.name}」の値の名前に、英数字でない文字があります。Unity では使えないので、英数字にしてから書き出してください` };

  const how = howOf(e, e.show), hold = how.mode === "hold", ends = how.usesEnd;
  // 「once」は、叩いて seconds 秒で消え始める。押している間・もう一度叩くまでのものは、消さずにずっと出す
  const show = how.mode === "once" ? how.seconds : 0, code = used.map((n) => stripComments(n.code)).join("\n");
  if (sky) return { shader: skyText(e, used, last, sky), fixed: FIXED.filter(([re]) => re.test(code) && !re.test(sky.every ? "keyCount keyTime" : "keyTime")).map(([, say]) => say(hold)) };
  const without = FIXED.filter(([re]) => re.test(code)).map(([, say]) => say(hold)), fixed = without.filter((f) => /windowTop|soundPc|camera|screenImage/.test(f));
  const name = shaderName(e.name);

  const shader = `// ScenePlus+ で作ったエフェクト「${name}」を、Unity のシェーダーにしたもの。
//
// 使い方（Unity 2022.3 の Built-in）：
//   同じフォルダの板（Prefab。青い箱の印）を、Scene の画面に置いて、再生（▶）する。
//   押す・なぞる・物をぶつけると、反応する。反応させているのは、スクリプト ScenePlusTouch.cs。
//
// スクリプトを付けずに、見た目だけを使うとき（VRChat のアバターなど）：
//   このシェーダーの Material を、好きな物にのせる。叩いたときの動きを、自動で繰り返す。
//   Material の「自動で繰り返す」を外すと、「叩いてからの秒」を、アニメーションから動かして、好きなときに出せる。
//   板が横長なら、「板の横÷縦」を合わせる（16:9 なら 1.78）。初めの 1 は、Quad の正方形の板に合わせてある。
${without.length || kept.length ? `//\n// スクリプトが無いときに、決まった値になるもの：\n${[...without, ...kept.map((n) => `箱「${oneLine(n.name)}」は、何も触っていない絵`)].map((f) => `//   ・${f}`).join("\n")}\n` : ""}//
// 半透明のところは、Unity の色の設定がリニアのとき、ScenePlus+ で見たのと少し違う色になる。
//
// 続きを Unity の AI に頼むときは、このファイルを渡して、たとえば次のように伝える：
//   「ScenePlus+ から書き出した、Built-in の Unlit シェーダーです。box番号_出口名 という関数が
//    箱1つの出口で、frag がいちばん最後の箱を呼んでいます。これを〇〇したいです」
// 箱のコードは、ScenePlus+ の画面で見ていたものと同じ。そこから読むと分かりやすい。
Shader "ScenePlus/${name}"
{
  Properties
  {
    [Toggle] _SPLoop ("自動で繰り返す", Float) = 1
    _SPTime ("叩いてからの秒（繰り返さないとき、ここを動かす）", Float) = 0
    _SPShow ("消え始めるまでの秒（0 なら消えない）", Float) = ${num(show)}
    _SPOut ("消え終わるまでの秒", Float) = ${num(how.outSeconds)}
    _SPAspect ("板の横÷縦", Float) = 1
${used.flatMap((n) => properties(e, n)).join("\n")}
  }
  SubShader
  {
    Tags { "RenderType"="Transparent" "Queue"="Transparent" "IgnoreProjector"="True" "VRCFallback"="Hidden" }
    CGINCLUDE
      #include "UnityCG.cginc"

      // ───── ScenePlus+ の画面と同じ名前の入力。SP_Begin で値を入れる ─────
      float _SPLoop, _SPTime, _SPShow, _SPOut, _SPAspect;
      static float time, keyTime, keyCount, keyHeld, endTime, mouseWheel;
      static float2 keyPlace, mouse, screenEdge;
      static float3 soundPc, soundMic, cameraMove;
      // ここの5つは、スクリプト（ScenePlusTouch）が付いているときだけ、毎コマ届く
      float _SPOn, _SPSince, _SPCount, _SPHeld, _SPWheel;
      float4 _SPPlace; // xy が最後に叩いた所、zw がいま指している所。左下が 0,0、右上が 1,1
${COMMON}
      // ago は、いまから何秒前の絵を描くか。返すのは、どれだけ見えているか（1 で全部、0 で消えている）
      float SP_Begin(float ago)
      {
        float out_ = max(_SPOut, 0.0);
        time = max((_SPLoop > 0.5 && _SPOn < 0.5 ? (_SPShow > 0.0 ? fmod(_Time.y, _SPShow + out_) : _Time.y) : _SPTime) - ago, 0.0);
        bool on = _SPOn > 0.5;
        keyTime = on ? max(_SPSince - ago, 0.0) : time;
        keyCount = on ? _SPCount : 1.0;
        keyHeld = ${hold ? "1.0" : "on ? _SPHeld : 0.0"};
        keyPlace = on ? _SPPlace.xy : float2(0.5, 0.5);
        mouse = on ? _SPPlace.zw : float2(0.5, 0.5);
        mouseWheel = on ? _SPWheel : 0.0;
        soundPc = soundMic = float3(0.0, 0.0, 0.0);
        cameraMove = float3(0.5, 0.5, 0.0);
        screenEdge = float2(_SPAspect, 1.0);
        float over = _SPShow > 0.0 ? max(keyTime - _SPShow, 0.0) : 0.0;
        endTime = ${ends ? "over" : "0.0"};
        // ${ends ? "終わりの演出を見せ終えたら消す" : "消え始めたら、だんだん薄くする"}
        return ${ends ? "_SPShow > 0.0 && over >= out_ ? 0.0 : 1.0" : "saturate(1.0 - over / max(out_, 0.001))"};
      }
    ENDCG

    Pass
    {
      // 色は ScenePlus+ と同じく、透明さを掛けたあとの色で重ねる
      Blend One OneMinusSrcAlpha
      ZWrite Off
      Cull Off
      CGPROGRAM
      #pragma target 3.0
      #pragma vertex vert
      #pragma fragment frag
      #pragma multi_compile_instancing

${partsText(e, last.from)}

${FINISH}
      // 箱が作った色（画面の色）を、Unity の色の設定に合わせる
      float4 SP_Out(float4 c)
      {
      #ifdef UNITY_COLORSPACE_GAMMA
        return c;
      #else
        if (c.a <= 0.0) return float4(0.0, 0.0, 0.0, 0.0);
        float3 s = c.rgb / c.a;
        return float4(float3(GammaToLinearSpaceExact(s.r), GammaToLinearSpaceExact(s.g), GammaToLinearSpaceExact(s.b)) * c.a, c.a);
      #endif
      }
      struct appdata { float4 vertex : POSITION; float2 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
      struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; UNITY_VERTEX_OUTPUT_STEREO };
      v2f vert(appdata v)
      {
        v2f o;
        UNITY_SETUP_INSTANCE_ID(v);
        UNITY_INITIALIZE_OUTPUT(v2f, o);
        UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
        o.pos = UnityObjectToClipPos(v.vertex);
        o.uv = v.uv;
        return o;
      }
      float4 frag(v2f i) : SV_Target
      {
        UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
        float fade = SP_Begin(0.0);
        // 板の真ん中が 0、上下のはしが ±1（ScenePlus+ の画面と同じ数え方）
        float2 uv = float2((i.uv.x * 2.0 - 1.0) * _SPAspect, i.uv.y * 2.0 - 1.0);
        return SP_Out(SP_Finish(box${last.from}_${last.out}(uv)) * fade);
      }
      ENDCG
    }
${kept.map((n) => keepPass(e, n)).join("")}${kept.length ? SHOW_PASS : ""}  }
}
`;
  return { shader, fixed };
}

/** ワールドを囲む背景の .shader。見回した向き d を、画面の場所に直して（SP_Place）、箱を描く */
function skyText(e: Effect, used: Node[], last: { from: number; out: string }, sky: Sky): string {
  const name = skyName(e.name), ride = rides(e), hold = howOf(e, e.show).mode === "hold";
  return `// ScenePlus+ で作ったエフェクト「${shaderName(e.name)}」を、Unity のワールドの背景（スカイボックス）にしたもの。
//
// 使い方（Unity 2022.3 の Built-in。VRChat のワールドと同じ形）：
//   1. このファイルを、Unity の「Project」の Assets に入れる
//   2. Assets の中で右クリック →「Create」→「Material」。Material の「Shader」で「ScenePlus/${name}」を選ぶ
//   3. その Material を、Scene の画面の、何も無い空のところへ引っぱって放す。再生（▶）すると動く
//      （メニューの「Window」→「Rendering」→「Lighting」→「Environment」の「Skybox Material」に入れても同じ）
//
// 見えている背景の全部の点を、毎コマ計算する。重いときは、動きをあきらめて、
//   Unity の「Reflection Probe」で1枚の絵（Cubemap）に焼き、それを背景にする。
//
// 続きを Unity の AI に頼むときは、このファイルを渡して、たとえば次のように伝える：
//   「ScenePlus+ から書き出した、Built-in のスカイボックスのシェーダーです。SP_At が見回した向きで、
//    box番号_出口名 という関数が箱1つの出口です。これを〇〇したいです」
Shader "ScenePlus/${name}"
{
  Properties
  {
    _SPTurn ("回す向き", Range(0, 360)) = 0
    _SPLevel ("地平線にする、絵の高さ（0 が真ん中）", Range(-1, 1)) = ${num(sky.level)}
    _SPSize ("模様の細かさ", Range(0.5, 10)) = ${num(sky.size)}
    _SPLight ("明るさ", Range(0, 3)) = 1
    _SPBack ("うしろの色（絵が透けているところ）", Color) = (0, 0, 0, 1)
    _SPSpeed ("動く速さ（0 で止まる）", Range(0, 3)) = 1
    _SPEvery ("何秒ごとに、もう一度叩いたことにするか（0 なら叩かない）", Range(0, 30)) = ${num(sky.every)}
${ride ? `    [Toggle] _SPRide ("前へ進む（乗り物の窓のような背景。VR では酔いやすい）", Float) = 0\n` : ""}${used.flatMap((n) => properties(e, n)).join("\n")}
  }
  SubShader
  {
    Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" }
    Cull Off
    ZWrite Off
    Pass
    {
      CGPROGRAM
      #pragma target 3.0
      #pragma vertex vert
      #pragma fragment frag
      #include "UnityCG.cginc"

      // ───── ScenePlus+ の画面と同じ名前の入力。frag の初めで値を入れる ─────
      float _SPTurn, _SPLevel, _SPSize, _SPLight, _SPSpeed, _SPEvery${ride ? ", _SPRide" : ""};
      float4 _SPBack;
      static float time, keyTime, keyCount, keyHeld, endTime, mouseWheel;
      static float2 keyPlace, mouse, screenEdge;
      static float3 soundPc, soundMic, cameraMove;
${COMMON}
      // ───── 見回した向き（SP_At）と、画面の場所の、行き来 ─────
${body(skyMath(true))}
${partsText(roundOf(e), last.from)}

${FINISH}
      struct appdata { float4 vertex : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
      struct v2f { float4 pos : SV_POSITION; float3 at : TEXCOORD0; UNITY_VERTEX_OUTPUT_STEREO };
      v2f vert(appdata v)
      {
        v2f o;
        UNITY_SETUP_INSTANCE_ID(v);
        UNITY_INITIALIZE_OUTPUT(v2f, o);
        UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
        o.pos = UnityObjectToClipPos(v.vertex);
        o.at = v.vertex.xyz;
        return o;
      }
      float4 frag(v2f i) : SV_Target
      {
        UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
        float s, c;
        sincos(radians(_SPTurn), s, c);
        float3 d = normalize(i.at);
        SP_At = float3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
        SP_Size = max(_SPSize, 0.1);
        SP_Level = _SPLevel;
        SP_Ride = ${ride ? "_SPRide" : "0.0"};
        // 叩いたときの動きが終わったあとを、ずっと見せる
        time = _Time.y * _SPSpeed + ${SKY_SINCE}.0;
        // 画面が速く点滅しないように、1秒より短い間隔にはしない
        float every = max(_SPEvery, 1.0);
        keyTime = _SPEvery > 0.0 ? fmod(time, every) : time;
        keyCount = _SPEvery > 0.0 ? 1.0 + floor(time / every) : 1.0;
        keyHeld = ${hold ? "1.0" : "0.0"};
        endTime = 0.0;
        keyPlace = mouse = float2(0.5, 0.5);
        mouseWheel = 0.0;
        soundPc = soundMic = float3(0.0, 0.0, 0.0);
        cameraMove = float3(0.5, 0.5, 0.0);
        screenEdge = float2(16.0 / 9.0, 1.0);
        float4 o = SP_Finish(box${last.from}_${last.out}(SP_Place(SP_At)));
        // ここまでは画面の色。Unity の色の設定に合わせる
        float3 col = o.rgb + SP_Color(_SPBack) * (1.0 - o.a);
      #ifndef UNITY_COLORSPACE_GAMMA
        col = float3(GammaToLinearSpaceExact(col.r), GammaToLinearSpaceExact(col.g), GammaToLinearSpaceExact(col.b));
      #endif
        return float4(col * _SPLight, 1.0);
      }
      ENDCG
    }
  }
  Fallback Off
}
`;
}
