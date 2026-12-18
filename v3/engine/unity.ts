// エフェクトを、Unity（Built-in。VRChat と同じ）の .shader ファイル1つに書き出す（ADR 0008 判断1・5、ADR 0033）。文字を組み立てるだけで、動かさない。
// 箱の HLSL は、画面で動いているものをそのまま入れる。Unity に無いもの（キー・マウス）は決まった値にし、「叩いてからの秒」は自動で繰り返す。
import { howOf, type Effect } from "./effect";
import { boxOf, liveWires, nodeOf, onScreen, screenOf, stripComments, toOf, valueOf, type Arg, type Node } from "./graph";
import { oneLine } from "./page";
import { unityParts } from "./shader";

export type UnityOut = { shader: string; /** Unity では決まった値に置き換えたもの。書き出したあとに見せる */ fixed: string[] } | { problem: string; /** JavaScript の箱があって書き出せない。画像の書き出しをすすめる */ js?: boolean };

/** Unity の Properties の、表示の名前に置く文字。" と改行で、はみ出さないようにする */
const label = (s: string) => oneLine(s).replace(/"/g, "”");
/** Properties の数。細かすぎる端数は落とす */
const num = (x: number) => String(Number.isFinite(x) ? +x.toFixed(6) : 0);
const rgb = (hex: string) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255 || 0));
const ascii = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Unity の Material の「Shader」の欄に出る名前（ScenePlus/ のあと）。/ は、Unity ではメニューの区切りになるので替える */
export const shaderName = (name: string) => label(name).replace(/\//g, "／") || "エフェクト";

function range(a: Arg) {
  return a.min < a.max ? `Range(${num(a.min)}, ${num(a.max)})` : "Float";
}
/** 箱1つぶんの、変えて遊べる値。名前は、シェーダーの中の名前（shader.ts と同じ p番号_引数・q番号_引数） */
function properties(e: Effect, n: Node): string[] {
  const wires = liveWires(e);
  return boxOf(n).inputs.filter((a) => a.type !== "image").flatMap((a) => {
    const wired = wires.some((w) => w.to === n.id && w.slot === a.name), name = `${label(n.name)}：${label(a.label)}`;
    if (a.type === "color") return wired ? [] : [`    p${n.id}_${a.name} ("${name}", Color) = (${rgb(String(valueOf(n, a))).join(", ")}, 1)`];
    const v = Number(valueOf(n, a));
    if (!wired) return [`    p${n.id}_${a.name} ("${name}", ${range(a)}) = ${num(v)}`];
    return [`    p${n.id}_${a.name} ("${name}（線の数が 0 のとき）", ${range(a)}) = ${num(v)}`, `    q${n.id}_${a.name} ("${name}（線の数が 1 のとき）", ${range(a)}) = ${num(toOf(n, a))}`];
  });
}

/** Unity に無いので、決まった値に置き換えるもの。見つけたものだけ、書き出したあとに知らせる */
const FIXED: [RegExp, (hold: boolean) => string][] = [
  [/\bkeyCount\b/, () => "叩いた回数（keyCount）は、いつも 1"],
  [/\bkeyTime\b/, () => "最後に叩いてからの秒（keyTime）は、叩いてからの秒と同じ"],
  [/\bkeyHeld\b/, (hold) => (hold ? "押している間（keyHeld）は、ずっと押している" : "押している間（keyHeld）は、いつも 0（離している）")],
  [/\bmouse\b/, () => "マウスの位置（mouse）は、いつも真ん中"],
];

export function toUnity(e: Effect): UnityOut {
  const bad = e.nodes.find((n) => boxOf(n).problem);
  if (bad) return { problem: `箱「${bad.name}」のコードが、うまく読めません。直してから書き出してください` };
  const screen = screenOf(e), last = screen && liveWires(e).find((w) => w.to === screen.id);
  if (!last) return { problem: "「画面」に、■ 絵 がつながっていません。つないでから書き出してください" };
  const used = onScreen(e), js = used.filter((n) => n.kind === "js");
  if (js.length) return { js: true, problem: `JavaScript の箱（${js.map((n) => `「${n.name}」`).join("")}）は、Unity では動かないので、.shader にできません` };
  const odd = used.find((n) => boxOf(n).args.some((a) => !ascii.test(a.name)));
  if (odd) return { problem: `箱「${odd.name}」の値の名前に、英数字でない文字があります。Unity では使えないので、英数字にしてから書き出してください` };

  const how = howOf(e, e.show), hold = how.mode === "hold", ends = how.usesEnd;
  // 「once」は、叩いて seconds 秒で消え始める。押している間・もう一度叩くまでのものは、消さずにずっと出す
  const show = how.mode === "once" ? how.seconds : 0, code = used.map((n) => stripComments(n.code)).join("\n");
  const fixed = FIXED.filter(([re]) => re.test(code)).map(([, say]) => say(hold));
  const name = shaderName(e.name);
  const parts = unityParts(e, last.from).replace(/^#line 1 (\d+)$/gm, (_, id: string) => (id === "0" ? "" : `\n// ───── 箱：${oneLine(nodeOf(e, Number(id))!.name)} ─────`));
  const body = (s: string) => s.split("\n").map((l) => (l ? `      ${l}` : l)).join("\n");

  const shader = `// ScenePlus+ で作ったエフェクト「${name}」を、Unity のシェーダーにしたもの。
//
// 使い方（Unity 2022.3 の Built-in。VRChat のワールドやアバターと同じ形）：
//   1. このファイルを、Unity の「Project」の Assets に入れる
//   2. Assets の中で右クリック →「Create」→「Material」。Material の「Shader」で「ScenePlus/${name}」を選ぶ
//   3. 「GameObject」→「3D Object」→「Quad」で板を置き、その Material をのせる。再生（▶）すると動く
//
// 動き方：初めは、叩いたときの動きを、自動で繰り返す。Material の「自動で繰り返す」を外すと、
//   「叩いてからの秒」を、Unity のアニメーションや VRChat の仕組みから動かして、好きなときに出せる。
//   板が横長なら、「板の横÷縦」を合わせる（16:9 なら 1.78）。初めの 1 は、Quad の正方形の板に合わせてある。
${fixed.length ? `//\n// Unity にはキーボードやマウスが無いので、決まった値にしたもの：\n${fixed.map((f) => `//   ・${f}`).join("\n")}\n` : ""}//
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
    Pass
    {
      // 色は ScenePlus+ と同じく、透明さを掛けたあとの色で重ねる
      Blend One OneMinusSrcAlpha
      ZWrite Off
      Cull Off
      CGPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #pragma multi_compile_instancing
      #include "UnityCG.cginc"

      // ───── ScenePlus+ の画面と同じ名前の入力。frag の初めで値を入れる ─────
      float _SPLoop, _SPTime, _SPShow, _SPOut, _SPAspect;
      static float time, keyTime, keyCount, keyHeld, endTime;
      static float2 mouse, screenEdge;
      // 画面（ブラウザ）の書き方で書かれていても通るように
      #define vec2 float2
      #define vec3 float3
      #define vec4 float4
      #define mat2 float2x2
      #define mat3 float3x3
      #define mix lerp
      #define fract frac
      float4 emptyImage(float2 p) { return float4(0.0, 0.0, 0.0, 0.0); }
      // 色の値は、画面の色（sRGB）に戻してから箱に渡す
      float3 SP_Color(float4 c)
      {
      #ifdef UNITY_COLORSPACE_GAMMA
        return c.rgb;
      #else
        return float3(LinearToGammaSpaceExact(c.r), LinearToGammaSpaceExact(c.g), LinearToGammaSpaceExact(c.b));
      #endif
      }
${body(parts)}

      // ───── ここから下は、どのエフェクトでも同じ決まり文句 ─────
      float4 SP_Finish(float4 c)
      {
        c = max(c, 0.0);
        c.rgb = min(c.rgb, 1.0);
        c.a = saturate(max(c.a, max(c.r, max(c.g, c.b))));
        return c;
      }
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
        float out_ = max(_SPOut, 0.0);
        float t = _SPLoop > 0.5 ? (_SPShow > 0.0 ? fmod(_Time.y, _SPShow + out_) : _Time.y) : max(_SPTime, 0.0);
        float over = _SPShow > 0.0 ? max(t - _SPShow, 0.0) : 0.0;
        time = t;
        keyTime = t;
        keyCount = 1.0;
        keyHeld = ${hold ? "1.0" : "0.0"};
        endTime = ${ends ? "over" : "0.0"};
        mouse = float2(0.5, 0.5);
        screenEdge = float2(_SPAspect, 1.0);
        // ${ends ? "終わりの演出を見せ終えたら消す" : "消え始めたら、だんだん薄くする"}
        float fade = ${ends ? "_SPShow > 0.0 && over >= out_ ? 0.0 : 1.0" : "saturate(1.0 - over / max(out_, 0.001))"};
        // 板の真ん中が 0、上下のはしが ±1（ScenePlus+ の画面と同じ数え方）
        float2 uv = float2((i.uv.x * 2.0 - 1.0) * _SPAspect, i.uv.y * 2.0 - 1.0);
        return SP_Out(SP_Finish(box${last.from}_${last.out}(uv)) * fade);
      }
      ENDCG
    }
  }
}
`;
  return { shader, fixed };
}
