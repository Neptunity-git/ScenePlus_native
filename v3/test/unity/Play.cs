using System; using System.Collections; using System.IO; using UnityEngine;
public static class FakeInput { public static Vector3 mousePosition=new Vector3(-50,-50,0); public static Vector2 mouseScrollDelta; public static int button=-1, down=-1; public static bool GetMouseButton(int b){return b==button;} public static bool GetMouseButtonDown(int b){return b==down;} }
public class Play : MonoBehaviour {
  Camera cam; RenderTexture rt; string dir; const int W=640,H=1188;
  IEnumerator Start(){ dir=Environment.GetEnvironmentVariable("SP_OUT"); Application.targetFrameRate=60;
    cam=new GameObject("c").AddComponent<Camera>(); cam.tag="MainCamera"; cam.orthographic=true; cam.orthographicSize=1.65f; cam.transform.position=new Vector3(0,-1.1f,-5); cam.clearFlags=CameraClearFlags.SolidColor; cam.backgroundColor=new Color32(50,70,110,255); cam.allowMSAA=false;
    rt=new RenderTexture(W,H,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB); cam.targetTexture=rt;
    yield return new WaitForSeconds(.6f); Shot("0_at_start"); yield return new WaitForSeconds(4f);
    Shot("1_before");
    for(int b=0;b<3;b++){ float y=-1.1f*b; // なぞる → クリック
      for(float k=0;k<1;k+=Time.deltaTime*1.4f){ FakeInput.mousePosition=At(-.7f+.9f*k,y+.25f); yield return null; }
      FakeInput.mousePosition=At(.55f,y-.2f); FakeInput.button=0; FakeInput.down=0; yield return null; FakeInput.down=-1; yield return null; FakeInput.button=-1; FakeInput.mousePosition=new Vector3(-50,-50,0); if(b<2) yield return new WaitForSeconds(.3f); }
    yield return new WaitForSeconds(.5f); Shot("2_mouse"); yield return new WaitForSeconds(4f);
    // 右ボタンで、なぞった所の真ん中だけ戻す
    for(int b=0;b<2;b++){ FakeInput.mousePosition=At(-.25f,-1.1f*b+.25f); FakeInput.button=1; FakeInput.down=1; yield return null; FakeInput.down=-1; yield return new WaitForSeconds(.4f); FakeInput.button=-1; yield return new WaitForSeconds(.4f); FakeInput.mousePosition=new Vector3(-50,-50,0); yield return null; }
    Shot("3_right");
    for(int b=0;b<3;b++){ var s=GameObject.CreatePrimitive(PrimitiveType.Sphere); s.transform.localScale=Vector3.one*.12f; s.transform.position=new Vector3(-.4f,-1.1f*b-.25f,-.6f); var r=s.AddComponent<Rigidbody>(); r.useGravity=false; r.velocity=new Vector3(0,0,3); Destroy(s,1f); }
    yield return new WaitForSeconds(1.1f); Shot("4_ball");
#if UNITY_EDITOR
    UnityEditor.EditorApplication.Exit(0);
#endif
  }
  Vector3 At(float x,float y){ return cam.WorldToScreenPoint(new Vector3(x,y,0)); }
  void Shot(string n){ cam.Render(); RenderTexture.active=rt; var t=new Texture2D(W,H,TextureFormat.RGB24,false); t.ReadPixels(new Rect(0,0,W,H),0,0); t.Apply(); RenderTexture.active=null; File.WriteAllBytes(dir+"/"+n+".png",t.EncodeToPNG()); Destroy(t); }
}
