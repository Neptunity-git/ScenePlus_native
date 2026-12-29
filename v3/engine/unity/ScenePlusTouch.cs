// ScenePlus+ のエフェクトを、Unity の中で「触れる」ようにするスクリプト。どのエフェクトでも、同じものを使う。
//
// していることは3つ：
//   1. 触った場所を調べる（マウス・ぶつかった物）
//   2. その場所を、毎コマ Material に渡す
//   3. 触った跡を覚える箱（霜・コケなど）があれば、その絵を1秒に60回、少しずつ描きかえる
// 絵の計算は、全部 .shader の中にある。見た目を変えたいときは、Material の値か .shader のほうを変える。
//
// ほかのスクリプトやボタンから使うとき：
//   Play()                 … キーを叩いたときのように、初めから見せる
//   PlayAt(場所)           … その場所で叩いたことにする
//   TouchAt(場所, 番号)    … その場所を触ったことにする。続けて呼ぶ間、同じ番号なら、線でつながる
//   場所は、板の左下が (0, 0)、右上が (1, 1)
using UnityEngine;
#if !ENABLE_LEGACY_INPUT_MANAGER && ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

[RequireComponent(typeof(Renderer))]
[DisallowMultipleComponent]
[AddComponentMenu("ScenePlus/ScenePlus Touch")]
public class ScenePlusTouch : MonoBehaviour
{
    [Header("反応するもの")]
    [Tooltip("マウスで触る。カメラには MainCamera のタグが要る")]
    public bool useMouse = true;
    [Tooltip("押さずに、マウスを乗せて動かすだけでも、跡を付ける")]
    public bool useHover = true;
    [Tooltip("物がぶつかったら触る。ぶつかる物のほうに、Rigidbody が要る")]
    public bool useCollision = true;

    [Header("出し方")]
    [Tooltip("再生したら、すぐに出しておく。外すと、押すかぶつかるまで見えない")]
    public bool showAtStart = true;

    const int Fingers = 8;       // 同時に触れる数。.shader の中の数と同じ
    const int Tall = 360;        // 覚える絵の、縦の点の数
    const float Rate = 60f;      // 1秒に進める回数
    const int Most = 4;          // 1コマで進める、いちばん多い回数。遅い PC で、もっと遅くならないように
    const float PressHold = 0.1f; // 一瞬のクリックでも、これだけ（秒）は押したことにする
    const float Away = 0.02f;    // 動かすまで触ったことにしないときの、動かす長さ
    const int MouseId = -1;

    Renderer board;
    Collider area;
    Material mat;
    Bounds shape;                // 板の、もとの大きさ
    bool flat;

    // 出してからの時間と、叩いた回数
    bool shown;
    float startAt, hitAt;
    int count;
    Vector4 place = new Vector4(0.5f, 0.5f, 0.5f, 0.5f); // 叩いた所と、指している所

    // 触っている所。番号（id）が 0 なら、空き
    readonly int[] ids = new int[Fingers];
    readonly float[] until = new float[Fingers];
    readonly Vector2[] was = new Vector2[Fingers], now = new Vector2[Fingers];
    readonly Vector4[] how = new Vector4[Fingers], lines = new Vector4[Fingers], hows = new Vector4[Fingers];

    // マウス
    Vector4 pressed;
    float pressedUntil = -1f, wheel, wheelGoal;
    bool resting = true, rested, held;
    Vector2 rest;

    // 覚える箱ごとの、いまの絵・次に描く絵・見せる絵
    int[] keepPass = new int[0], keepName = new int[0];
    RenderTexture[] nowPaper = new RenderTexture[0], nextPaper = new RenderTexture[0], showPaper = new RenderTexture[0];
    int showPass = -1;
    long ticks;

    void Awake()
    {
        board = GetComponent<Renderer>();
        area = GetComponent<Collider>();
        mat = board.material; // この板だけの写し。もとの Material は変わらない
        MeshFilter filter = GetComponent<MeshFilter>();
        shape = filter != null && filter.sharedMesh != null ? filter.sharedMesh.bounds : new Bounds(Vector3.zero, Vector3.one);
        flat = shape.size.z < 0.001f;
        FindKeeps();
        mat.SetFloat("_SPOn", 1f);
        if (area == null && (useMouse || useCollision)) Debug.LogWarning("ScenePlus：触れるようにするには、「" + name + "」に Box Collider などの Collider を付けてください", this);
    }
    void OnEnable()
    {
        if (showAtStart) Play();
        else Hide();
    }
    void OnDestroy()
    {
        for (int i = 0; i < keepPass.Length; i++) Drop(i);
        if (mat != null) Destroy(mat);
    }

    // ───── ほかのスクリプトから使うもの ─────

    public void Play()
    {
        PlayAt(new Vector2(0.5f, 0.5f));
    }
    public void PlayAt(Vector2 at)
    {
        hitAt = Time.time;
        count = shown ? count + 1 : 1;
        if (!shown)
        {
            startAt = hitAt;
            ticks = 0;
            for (int i = 0; i < keepPass.Length; i++) Wipe(i);
        }
        shown = true;
        place = new Vector4(at.x, at.y, at.x, at.y);
        board.enabled = true;
        Send();
    }
    public void Hide()
    {
        shown = false;
        board.enabled = false;
        for (int k = 0; k < Fingers; k++) ids[k] = 0;
    }
    public void TouchAt(Vector2 at, int id)
    {
        Touch(id, at, new Vector4(1f, 1f, 0f, 0f), 0.05f);
    }

    // ───── 毎コマ ─────

    void Update()
    {
        if (useMouse) Mouse();
        else held = false;
    }
    void LateUpdate()
    {
        if (!shown) return;
        // 決まった秒が過ぎて、消え終わったら、描くのをやめる
        float show = mat.GetFloat("_SPShow");
        if (show > 0f && Time.time - hitAt > show + Mathf.Max(mat.GetFloat("_SPOut"), 0f)) { Hide(); return; }
        for (int k = 0; k < Fingers; k++) if (ids[k] != 0 && Time.time > until[k]) ids[k] = 0;
        Send();
        if (keepPass.Length > 0) Step();
    }
    void Send()
    {
        wheel += (wheelGoal - wheel) * (1f - Mathf.Exp(-Time.deltaTime * 14f));
        mat.SetFloat("_SPTime", Time.time - startAt);
        mat.SetFloat("_SPSince", Time.time - hitAt);
        mat.SetFloat("_SPCount", count);
        mat.SetFloat("_SPHeld", held ? 1f : 0f);
        mat.SetFloat("_SPWheel", wheel);
        mat.SetVector("_SPPlace", place);
        if (flat) mat.SetFloat("_SPAspect", Aspect());
    }
    float Aspect()
    {
        Vector3 s = transform.lossyScale;
        return Mathf.Clamp(Mathf.Abs(shape.size.x * s.x) / Mathf.Max(Mathf.Abs(shape.size.y * s.y), 0.0001f), 0.05f, 20f);
    }

    // ───── 触った場所を調べる ─────

    // 世界の中の1点が、板のどこか。Mesh Collider なら、絵の貼り方（UV）のとおり。ほかは、平らな板とみて数える
    bool Where(Vector3 point, Vector3 normal, out Vector2 at)
    {
        MeshCollider mesh = area as MeshCollider;
        if (mesh != null)
        {
            RaycastHit hit;
            for (int side = 1; side >= -1; side -= 2)
                if (mesh.Raycast(new Ray(point + normal * (0.05f * side), normal * -side), out hit, 0.2f)) { at = hit.textureCoord; return true; }
        }
        Vector3 p = transform.InverseTransformPoint(point) - shape.min;
        at = new Vector2(p.x / Mathf.Max(shape.size.x, 0.0001f), p.y / Mathf.Max(shape.size.y, 0.0001f));
        return at.x > -0.05f && at.x < 1.05f && at.y > -0.05f && at.y < 1.05f;
    }
    void Mouse()
    {
        Vector2 at = Vector2.zero;
        Vector3 screen;
        bool left, right, middle, anyDown;
        float turn;
        held = false;
        Camera cam = Camera.main;
        if (area == null || cam == null || !ReadMouse(out screen, out left, out right, out middle, out anyDown, out turn)) return;
        RaycastHit hit;
        // 手前に別の物があれば、触れない
        if (!Physics.Raycast(cam.ScreenPointToRay(screen), out hit, 1000f) || hit.collider != area || !Where(hit.point, hit.normal, out at)) { Lift(MouseId); return; }

        held = left;
        wheelGoal = Mathf.Clamp(wheelGoal + turn, -10f, 10f);
        // 触れる絵が出ている間は「触る」、それ以外は「叩く」
        if (anyDown && left && !(shown && keepPass.Length > 0)) PlayAt(at);
        place.z = at.x;
        place.w = at.y;

        Vector4 press = left ? new Vector4(1f, 1f, 0f, 0f) : right ? new Vector4(0f, 0f, 1f, 0f) : middle ? new Vector4(1f, 0f, 0f, 1f) : Vector4.zero;
        if (anyDown) { pressed = press; pressedUntil = Time.time + PressHold; }
        if (left || middle) resting = false;
        else if (right) { resting = true; rested = false; }
        // 乗せただけのマウスと、右ボタンで戻したあとは、少し動かすまで、なぞったことにしない
        else if (resting)
        {
            if (!rested) { rest = at; rested = true; }
            if ((at - rest).magnitude > Away) resting = false;
        }
        if (press == Vector4.zero && Time.time < pressedUntil) press = pressed;
        if (press == Vector4.zero && useHover && !resting) press = new Vector4(1f, 0f, 0f, 0f);
        if (press == Vector4.zero) Lift(MouseId);
        else Touch(MouseId, at, press, 0.05f);
    }
    static bool ReadMouse(out Vector3 at, out bool left, out bool right, out bool middle, out bool anyDown, out float turn)
    {
#if ENABLE_LEGACY_INPUT_MANAGER
        at = Input.mousePosition;
        left = Input.GetMouseButton(0);
        right = Input.GetMouseButton(1);
        middle = Input.GetMouseButton(2);
        anyDown = Input.GetMouseButtonDown(0) || Input.GetMouseButtonDown(1) || Input.GetMouseButtonDown(2);
        turn = Input.mouseScrollDelta.y;
        return true;
#elif ENABLE_INPUT_SYSTEM
        UnityEngine.InputSystem.Mouse m = UnityEngine.InputSystem.Mouse.current;
        at = m == null ? Vector3.zero : (Vector3)m.position.ReadValue();
        left = m != null && m.leftButton.isPressed;
        right = m != null && m.rightButton.isPressed;
        middle = m != null && m.middleButton.isPressed;
        anyDown = m != null && (m.leftButton.wasPressedThisFrame || m.rightButton.wasPressedThisFrame || m.middleButton.wasPressedThisFrame);
        float y = m == null ? 0f : m.scroll.ReadValue().y;
        turn = Mathf.Abs(y) > 20f ? y / 120f : y; // 1目盛りが 120 のものと、1 のものがある
        return m != null;
#else
        at = Vector3.zero;
        left = right = middle = anyDown = false;
        turn = 0f;
        return false;
#endif
    }
    void OnCollisionEnter(Collision c) { Bump(c, true); }
    void OnCollisionStay(Collision c) { Bump(c, false); }
    void OnTriggerEnter(Collider other) { Pass(other, true); }
    void OnTriggerStay(Collider other) { Pass(other, false); }
    void Bump(Collision c, bool first)
    {
        if (!useCollision || !isActiveAndEnabled || c.contactCount == 0) return;
        Vector3 point = Vector3.zero, normal = c.GetContact(0).normal;
        for (int i = 0; i < c.contactCount; i++) point += c.GetContact(i).point;
        Reach(c.collider, point / c.contactCount, normal, first);
    }
    // Is Trigger の付いた板を、物が通り抜けるとき
    void Pass(Collider other, bool first)
    {
        if (useCollision && isActiveAndEnabled) Reach(other, other.bounds.center, transform.forward, first);
    }
    void Reach(Collider other, Vector3 point, Vector3 normal, bool first)
    {
        Vector2 at;
        if (!Where(point, normal, out at)) return;
        if (first && !(shown && keepPass.Length > 0)) PlayAt(at);
        int id = other.GetInstanceID();
        Touch(id == 0 || id == MouseId ? 1 : id, at, new Vector4(1f, 1f, 0f, 0f), 0.05f);
    }
    // 番号の指を、at に動かす。初めて触ったなら、線は、その場所から始まる
    void Touch(int id, Vector2 at, Vector4 strength, float hold)
    {
        int k = System.Array.IndexOf(ids, id);
        if (k < 0)
        {
            k = System.Array.IndexOf(ids, 0);
            if (k < 0) return; // 8つより多く触っている
            ids[k] = id;
            was[k] = at;
        }
        now[k] = at;
        how[k] = strength;
        until[k] = Time.time + hold;
    }
    void Lift(int id)
    {
        int k = System.Array.IndexOf(ids, id);
        if (k >= 0) ids[k] = 0;
    }

    // ───── 触った跡を覚える ─────

    void FindKeeps()
    {
        int n = 0;
        for (int i = 0; i < mat.passCount; i++) if (mat.GetPassName(i).ToUpperInvariant().StartsWith("SP_KEEP")) n++;
        keepPass = new int[n];
        keepName = new int[n];
        nowPaper = new RenderTexture[n];
        nextPaper = new RenderTexture[n];
        showPaper = new RenderTexture[n];
        n = 0;
        for (int i = 0; i < mat.passCount; i++)
        {
            string pass = mat.GetPassName(i).ToUpperInvariant();
            if (pass == "SP_SHOW") showPass = i;
            if (!pass.StartsWith("SP_KEEP")) continue;
            keepPass[n] = i;
            keepName[n++] = Shader.PropertyToID("_SPKeep" + pass.Substring(7));
        }
    }
    RenderTexture Paper(int width, bool fine)
    {
        RenderTextureFormat format = fine && SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBFloat) ? RenderTextureFormat.ARGBFloat : RenderTextureFormat.ARGBHalf;
        RenderTexture r = new RenderTexture(width, Tall, 0, format, RenderTextureReadWrite.Linear);
        r.filterMode = fine ? FilterMode.Point : FilterMode.Bilinear;
        r.wrapMode = TextureWrapMode.Clamp;
        r.Create();
        return r;
    }
    void Clear(RenderTexture r)
    {
        RenderTexture before = RenderTexture.active;
        RenderTexture.active = r;
        GL.Clear(false, true, Color.clear);
        RenderTexture.active = before;
    }
    void Drop(int i)
    {
        if (nowPaper[i] == null) return;
        nowPaper[i].Release(); nextPaper[i].Release(); showPaper[i].Release();
        Destroy(nowPaper[i]); Destroy(nextPaper[i]); Destroy(showPaper[i]);
        nowPaper[i] = null;
    }
    void Wipe(int i)
    {
        if (nowPaper[i] == null) return;
        Clear(nowPaper[i]);
        Clear(showPaper[i]);
    }
    // 板の形が変わったら、作り直す
    void Fit(int i)
    {
        int width = Mathf.Clamp(Mathf.RoundToInt(Tall * mat.GetFloat("_SPAspect")), 16, 2048);
        if (nowPaper[i] != null && Mathf.Abs(nowPaper[i].width - width) < 5 && nowPaper[i].IsCreated() && showPaper[i].IsCreated()) return;
        Drop(i);
        nowPaper[i] = Paper(width, true);
        nextPaper[i] = Paper(width, true);
        showPaper[i] = Paper(width, false);
        Wipe(i);
        mat.SetTexture(keepName[i], showPaper[i]);
    }
    void Step()
    {
        for (int i = 0; i < keepPass.Length; i++) Fit(i);
        float age = Time.time - startAt;
        long to = (long)(age * Rate + 0.001f);
        int laps = (int)System.Math.Min(to - ticks, Most);
        ticks = to;
        if (laps <= 0) return;

        float wide = mat.GetFloat("_SPAspect");
        for (int i = 0; i < keepPass.Length; i++)
        {
            for (int lap = 0; lap < laps; lap++)
            {
                // 前のコマからの線を、進める回数に分ける
                for (int k = 0; k < Fingers; k++)
                {
                    Vector2 a = Vector2.Lerp(was[k], now[k], lap / (float)laps), b = Vector2.Lerp(was[k], now[k], (lap + 1) / (float)laps);
                    lines[k] = new Vector4((a.x * 2f - 1f) * wide, a.y * 2f - 1f, (b.x * 2f - 1f) * wide, b.y * 2f - 1f);
                    hows[k] = ids[k] == 0 ? Vector4.zero : how[k];
                }
                mat.SetVectorArray("_SPLine", lines);
                mat.SetVectorArray("_SPHow", hows);
                mat.SetFloat("_SPAgo", (laps - 1 - lap) / Rate);
                mat.SetTexture("_SPWas", nowPaper[i]);
                Graphics.Blit(nowPaper[i], nextPaper[i], mat, keepPass[i]);
                RenderTexture t = nowPaper[i];
                nowPaper[i] = nextPaper[i];
                nextPaper[i] = t;
            }
            mat.SetTexture("_SPWas", nowPaper[i]);
            Graphics.Blit(nowPaper[i], showPaper[i], mat, showPass);
        }
        for (int k = 0; k < Fingers; k++) was[k] = now[k];
    }
}
