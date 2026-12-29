// 書き出した .unitypackage を、空の Unity に入れて、触って、絵を撮る道具（ADR 0053）。手元の Unity 2022.3 で使う。CI では動かない。
//   1. 空のフォルダに real/Assets/Editor/Import.cs（これ）・real/Assets/Play.cs・real/Packages/manifest.json（{ "dependencies": { "com.unity.modules.imageconversion": "1.0.0", "com.unity.modules.physics": "1.0.0" } }）を置く
//   2. UNITY_OUT=<フォルダ> npx vitest run test/unity.test.ts で書き出し、霜のついた窓・コケの生えた石・波紋の .unitypackage を、real の隣の in/ に置く
//   3. Unity.exe -batchmode -projectPath real -executeMethod P.In -logFile in.txt
//   4. ScenePlusTouch.cs の Input. を FakeInput. に替える（本物のマウスを動かさないため）
//   5. SP_OUT=<絵を置くフォルダ> Unity.exe -batchmode -projectPath real -executeMethod P.Go -logFile go.txt
// 読み込みと再生は、別々に起動する。まっさらなプロジェクトですぐに再生すると、Unity の統計送信の所で落ちることがある（2回）
using System; using System.IO; using System.Linq; using UnityEditor; using UnityEditor.SceneManagement; using UnityEngine;
[InitializeOnLoad] public static class P {
  static readonly string[] N={"霜のついた窓","コケの生えた石","波紋"};
  static P(){ if(SessionState.GetInt("k",-1)>=0) EditorApplication.delayCall+=Next; }
  public static void In(){ PlayerSettings.colorSpace=ColorSpace.Linear; SessionState.SetInt("k",0); Next(); }
  static void Next(){ if(EditorApplication.isCompiling) return; int k=SessionState.GetInt("k",0); var f=Directory.GetFiles("../in","*.unitypackage"); 
    if(k>=f.Length){ Debug.Log("SPT files\n"+string.Join("\n",Directory.GetFiles("Assets/ScenePlus","*",SearchOption.AllDirectories).Where(z=>!z.EndsWith(".meta")))); EditorApplication.Exit(0); return; }
    SessionState.SetInt("k",k+1); AssetDatabase.importPackageCompleted+=Done; AssetDatabase.importPackageFailed+=(n,e)=>{Debug.Log("SPT NG "+n+e);EditorApplication.Exit(1);}; AssetDatabase.ImportPackage(Path.GetFullPath(f[k]),false); }
  static void Done(string n){ AssetDatabase.importPackageCompleted-=Done; Debug.Log("SPT in "+n); EditorApplication.delayCall+=Next; }
  public static void Go(){ SessionState.SetInt("k",-1);
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene); int k=0;
    foreach(var n in N){ var p=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/ScenePlus/"+n+"/"+n+".prefab"); var g=(GameObject)PrefabUtility.InstantiatePrefab(p); g.transform.position=new Vector3(0,-1.1f*k++,0);
      Debug.Log("SPT prefab "+g.name+" script="+(g.GetComponent("ScenePlusTouch")!=null)+" shader="+g.GetComponent<Renderer>().sharedMaterial.shader.name+" mesh="+g.GetComponent<MeshFilter>().sharedMesh+" 当たり="+g.GetComponent<BoxCollider>().size); }
    new GameObject("run").AddComponent<Play>(); EditorSceneManager.SaveScene(scene,"Assets/S.unity"); EditorApplication.EnterPlaymode(); }
}
