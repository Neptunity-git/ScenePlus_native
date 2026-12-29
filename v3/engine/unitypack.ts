// Unity に渡す .unitypackage を作る（V21）。ダブルクリックすると、Unity が中身を Assets に入れる。
// 中身は、エフェクトの .shader・それを使う Material・置くだけの板（Prefab）・どのエフェクトでも同じスクリプト。
// ファイルの正体は「tar を gzip で縮めたもの」。中は、番号（guid）ごとのフォルダに、asset（本体）・asset.meta（Unity の設定）・pathname（置き場所）が入る。
// 番号が同じなら、Unity は、もう1つ増やさずに上書きする。スクリプトは決まった番号にして、エフェクトをいくつ入れても1つだけにする（2つになると、名前がぶつかって動かない）。
import type { Effect } from "./effect";
import { shaderName } from "./unity";
import touchScript from "./unity/ScenePlusTouch.cs?raw";

const SCRIPT_GUID = "5ce0e91a570c4b0e9d21c0de5ce9e001";
/** 同じ文からは、いつも同じ番号。同じエフェクトを書き出し直すと、Unity の中のものが新しくなる */
export function guidOf(text: string): string {
  return [1, 2, 3, 4].map((seed) => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (const c of text) {
      const n = c.codePointAt(0)!;
      a = Math.imul(a ^ n, 2654435761);
      b = Math.imul(b ^ n, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    return (a >>> 0).toString(16).padStart(8, "0");
  }).join("");
}
/** Unity のファイル（YAML）に置く名前。英数字でない文字は、Unity と同じく \uXXXX にする */
const quoted = (s: string) => JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
/** フォルダとファイルの名前に使える形 */
const fileName = (s: string) => [...s.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")].slice(0, 60).join("").replace(/^[.\s]+|[.\s]+$/g, "") || "エフェクト";

const meta = (guid: string, importer: string) => `fileFormatVersion: 2\nguid: ${guid}\n${importer}:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`;
const HEAD = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
const NONE = "  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n";
/** 使う人の画像の、Unity での読み込み方。2のべき乗でない大きさも、そのまま使う（変えると、縦と横の比がくずれる） */
const textureMeta = (guid: string) => `fileFormatVersion: 2
guid: ${guid}
TextureImporter:
  externalObjects: {}
  serializedVersion: 12
  mipmaps:
    mipMapMode: 0
    enableMipMap: 1
    sRGBTexture: 1
  maxTextureSize: 2048
  textureSettings:
    serializedVersion: 2
    filterMode: 1
    aniso: 1
    mipBias: 0
    wrapU: 1
    wrapV: 1
    wrapW: 1
  nPOTScale: 0
  alphaUsage: 1
  alphaIsTransparency: 1
  textureType: 0
  textureShape: 1
  textureCompression: 1
  userData: 
  assetBundleName: 
  assetBundleVariant: 
`;
/** 値は書かない。.shader の Properties の初めの値が、そのまま使われる */
const material = (name: string, shader: string, photos: { id: number; guid: string }[]) => `${HEAD}--- !u!21 &2100000
Material:
  serializedVersion: 8
${NONE}  m_Name: ${quoted(name)}
  m_Shader: {fileID: 4800000, guid: ${shader}, type: 3}
  m_CustomRenderQueue: -1
  m_SavedProperties:
    serializedVersion: 3
    m_TexEnvs:${photos.length ? photos.map((p) => `\n    - photo${p.id}:\n        m_Texture: {fileID: 2800000, guid: ${p.guid}, type: 3}\n        m_Scale: {x: 1, y: 1}\n        m_Offset: {x: 0, y: 0}`).join("") : " []"}
    m_Ints: []
    m_Floats: []
    m_Colors: []
`;
/** 横長（16:9）の板。うすい箱の当たり判定（Box Collider）と、スクリプトを付けてある */
const board = (name: string, mat: string) => `${HEAD}--- !u!1 &100000
GameObject:
${NONE}  serializedVersion: 6
  m_Component:
  - component: {fileID: 400000}
  - component: {fileID: 3300000}
  - component: {fileID: 2300000}
  - component: {fileID: 6500000}
  - component: {fileID: 11400000}
  m_Layer: 0
  m_Name: ${quoted(name)}
  m_TagString: Untagged
  m_Icon: {fileID: 0}
  m_NavMeshLayer: 0
  m_StaticEditorFlags: 0
  m_IsActive: 1
--- !u!4 &400000
Transform:
${NONE}  m_GameObject: {fileID: 100000}
  serializedVersion: 2
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1.7777778, y: 1, z: 1}
  m_ConstrainProportionsScale: 0
  m_Children: []
  m_Father: {fileID: 0}
  m_LocalEulerAnglesHint: {x: 0, y: 0, z: 0}
--- !u!33 &3300000
MeshFilter:
${NONE}  m_GameObject: {fileID: 100000}
  m_Mesh: {fileID: 10210, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &2300000
MeshRenderer:
${NONE}  m_GameObject: {fileID: 100000}
  m_Enabled: 1
  m_CastShadows: 0
  m_ReceiveShadows: 0
  m_Materials:
  - {fileID: 2100000, guid: ${mat}, type: 2}
--- !u!65 &6500000
BoxCollider:
${NONE}  m_GameObject: {fileID: 100000}
  m_Material: {fileID: 0}
  m_IsTrigger: 0
  m_Enabled: 1
  serializedVersion: 3
  m_Size: {x: 1, y: 1, z: 0.02}
  m_Center: {x: 0, y: 0, z: 0}
--- !u!114 &11400000
MonoBehaviour:
${NONE}  m_GameObject: {fileID: 100000}
  m_Enabled: 1
  m_EditorHideFlags: 0
  m_Script: {fileID: 11500000, guid: ${SCRIPT_GUID}, type: 3}
  m_Name: 
  m_EditorClassIdentifier: 
  useMouse: 1
  useHover: 1
  useCollision: 1
  showAtStart: 1
`;

/** 箱に入れた画像。id は箱の番号 */
export type UnityPhoto = { id: number; name: string; png: Uint8Array };
/** 中身の一覧。path は、Unity の Assets からの置き場所 */
export function unityFiles(e: Pick<Effect, "id" | "name">, shader: string, photos: UnityPhoto[] = []): { guid: string; path: string; text: string | Uint8Array; meta: string }[] {
  const name = shaderName(e.name), file = fileName(name), dir = `Assets/ScenePlus/${file}`, id = (kind: string) => guidOf(`${kind}:${e.id}`), s = id("shader"), m = id("material"), b = id("board");
  return [
    { guid: SCRIPT_GUID, path: "Assets/ScenePlus/ScenePlusTouch.cs", text: touchScript.replace(/\r/g, ""), meta: `fileFormatVersion: 2\nguid: ${SCRIPT_GUID}\nMonoImporter:\n  externalObjects: {}\n  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n` },
    { guid: s, path: `${dir}/${file}.shader`, text: shader, meta: meta(s, "ShaderImporter") },
    { guid: m, path: `${dir}/${file}.mat`, text: material(file, s, photos.map((p) => ({ id: p.id, guid: id(`photo${p.id}`) }))), meta: meta(m, "NativeFormatImporter").replace("  userData", "  mainObjectFileID: 2100000\n  userData") },
    { guid: b, path: `${dir}/${file}.prefab`, text: board(file, m), meta: meta(b, "PrefabImporter") },
    ...photos.map((p) => { const g = id(`photo${p.id}`); return { guid: g, path: `${dir}/${fileName(`${p.name}_${p.id}`)}.png`, text: p.png, meta: textureMeta(g) }; }),
  ];
}

/** tar。1つごとに 512 バイトの見出しを付け、中身も 512 の倍数にそろえる */
export function tar(files: { name: string; text: string | Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const utf8 = new TextEncoder(), parts: Uint8Array[] = [];
  for (const { name, text } of files) {
    const data = typeof text === "string" ? utf8.encode(text) : text, head = new Uint8Array(512), put = (at: number, s: string) => head.set(utf8.encode(s), at), oct = (n: number, w: number) => n.toString(8).padStart(w - 1, "0") + "\0";
    put(0, name);
    put(100, oct(0o644, 8));
    put(108, oct(0, 8));
    put(116, oct(0, 8));
    put(124, oct(data.length, 12));
    put(136, oct(0, 12));
    put(148, " ".repeat(8));
    put(156, "0");
    put(257, "ustar\x0000");
    put(148, head.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ");
    parts.push(head, data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  parts.push(new Uint8Array(1024));
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
/** 書き出すファイルの名前。英数字だけにする。Unity 2022.3 は、日本語の名前のパッケージを開けないことがある（「Failed to unpack package contents」）。中のフォルダや板の名前は、日本語でよい */
export const packName = (e: Pick<Effect, "id" | "name">) => `ScenePlus_${/^[\w -]*\w[\w -]*$/.test(e.name) ? e.name.trim().slice(0, 40).replace(/ /g, "_") : guidOf(e.id).slice(0, 6)}`;
export async function unityPack(e: Pick<Effect, "id" | "name">, shader: string, photos: UnityPhoto[] = []): Promise<Blob> {
  const files = unityFiles(e, shader, photos).flatMap((f) => [{ name: `${f.guid}/asset`, text: f.text }, { name: `${f.guid}/asset.meta`, text: f.meta }, { name: `${f.guid}/pathname`, text: f.path }]);
  return new Response(new Blob([tar(files)]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
}
