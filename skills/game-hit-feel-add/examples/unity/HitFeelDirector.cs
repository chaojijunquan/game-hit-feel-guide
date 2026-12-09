using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Unity 打击感反馈导演最小参考实现：
/// - 分级 HitStop（WaitForSecondsRealtime 真实时间计时 + 重叠守卫 + 全局 1s 累计上限）
/// - Trauma² 平滑 Perlin 震屏（使用 Time.unscaledDeltaTime，只动相机局部偏移与微旋，不动碰撞体）
/// - 内置可访问性开关（reduceShake / enableHitStop）
/// - 输入缓冲 Press / Consume / Clear。SimNow 累加 Time.deltaTime。切场景听 sceneUnloaded。
///   缓冲的时钟与窗口单位绑在一起：默认 SimNow（毫秒）+ 120ms 窗口；UseTickClock 才一起换成 tick + tick 窗口。
/// 未在真实 Unity 里跑过（没有编译验证），只逐行对过 InputBuffer.cs 的签名。
/// </summary>
public class HitFeelDirector : MonoBehaviour
{
    public enum Tier { Small, Medium, Heavy, Finisher }

    [Header("HitStop Settings")]
    public bool enableHitStop = true;
    [Range(0.1f, 0.5f)] public float maxFreezePerSec = 0.30f;

    [Header("Trauma Camera Shake")]
    public Transform cameraRig;
    [Range(0f, 1f)] public float shakeStrength = 1.0f; // 玩家设置滑条（可访问性）
    public float traumaDecay = 1.25f;
    public Vector2 maxOffset = new Vector2(0.35f, 0.25f);
    public float maxRollDeg = 4.5f;
    public float noiseFreq = 26f;

    private int _stopId;
    private float _trauma;
    private float _noiseT;
    private Vector3 _baseLocalPos;
    private Quaternion _baseLocalRot;
    private readonly Queue<(float time, float dur)> _freezeLog = new();

    public InputBuffer inputBuffer = new InputBuffer(); // Window 默认 120，与 SimNow 同为毫秒
    public int SimNow { get; private set; }
    private float _simAccum;
    private System.Func<int> _tickClock;
    private int _msWindow = 120; // 毫秒模式的窗口，tick 时钟失效时恢复它

    /// <summary>缓冲用的当前时间戳：默认 SimNow（毫秒）；调过 UseTickClock 就是 tick 时钟的返回值。</summary>
    public int BufferNow
    {
        get
        {
            if (_tickClock == null) return SimNow;
            // 时钟所属组件已被 Destroy（Unity 的 == null 为真）：清队并退回 SimNow + 毫秒窗口。
            if (_tickClock.Target is UnityEngine.Object owner && owner == null)
            {
                DropTickClock();
                return SimNow;
            }
            return _tickClock();
        }
    }

    /// <summary>
    /// 把缓冲换成 tick 时钟，并同时把窗口换成 tick（60Hz 下 6–9，默认 7）。时钟和单位只在这里一起改。
    /// clock 要只随玩家模拟前进，例如组件上在 FixedUpdate 里自增的计数；不要用 Time.frameCount（顿帧期间照常增长）。
    /// 传组件上的方法（如 player.GetFixedTick），组件被 Destroy 后才能检测到并退回毫秒时钟。
    /// </summary>
    public void UseTickClock(System.Func<int> clock, int windowTicks = 7)
    {
        if (clock == null) throw new System.ArgumentNullException(nameof(clock));
        if (inputBuffer == null) inputBuffer = new InputBuffer();
        if (_tickClock == null) _msWindow = inputBuffer.Window;
        _tickClock = clock;
        inputBuffer.Clear(); // 旧时间戳是另一种单位
        inputBuffer.Window = windowTicks;
    }

    // tick 时钟失效：tick 时间戳和 tick 窗口一起作废，换回毫秒时钟 + 毫秒窗口。
    private void DropTickClock()
    {
        _tickClock = null;
        inputBuffer.Clear();
        inputBuffer.Window = _msWindow;
    }

    // 时间戳一律取 BufferNow，与窗口同单位；调用方不另传时间。
    public void Press(string action)
    {
        inputBuffer.Press(action, BufferNow);
    }

    public string Consume(IList<string> legal = null)
    {
        return inputBuffer.Consume(BufferNow, legal);
    }

    private void OnEnable()
    {
        SceneManager.sceneUnloaded += HandleSceneUnloaded;
    }

    private void Update()
    {
        // Time.deltaTime 已乘 timeScale。不要用 unscaledTime / realtimeSinceStartup（墙钟）。
        _simAccum += Time.deltaTime * 1000f;
        SimNow = Mathf.FloorToInt(_simAccum);
    }

    private void Awake()
    {
        if (inputBuffer == null) inputBuffer = new InputBuffer();
        if (cameraRig != null)
        {
            _baseLocalPos = cameraRig.localPosition;
            _baseLocalRot = cameraRig.localRotation;
        }
    }

    public void TriggerHit(Tier tier)
    {
        switch (tier)
        {
            case Tier.Small:
                AddTrauma(0.15f);
                RequestFreeze(0.033f, 0.05f);
                break;
            case Tier.Medium:
                AddTrauma(0.40f);
                RequestFreeze(0.067f, 0.05f);
                break;
            case Tier.Heavy:
                AddTrauma(0.75f);
                RequestFreeze(0.100f, 0.04f);
                break;
            case Tier.Finisher:
                AddTrauma(0.95f);
                RequestFreeze(0.150f, 0.03f);
                break;
        }
    }

    public void AddTrauma(float amount)
    {
        if (shakeStrength <= 0f) return;
        _trauma = Mathf.Clamp01(_trauma + amount);
    }

    public void RequestFreeze(float duration, float slowScale = 0.05f)
    {
        if (!enableHitStop || duration <= 0f) return;

        float now = Time.unscaledTime;
        while (_freezeLog.Count > 0 && now - _freezeLog.Peek().time >= 1f)
            _freezeLog.Dequeue();

        float used = 0f;
        foreach (var entry in _freezeLog) used += entry.dur;
        float allowed = Mathf.Clamp(duration, 0f, Mathf.Max(0f, maxFreezePerSec - used));
        if (allowed < 0.008f) return;

        _freezeLog.Enqueue((now, allowed));
        StartCoroutine(FreezeRoutine(allowed, Mathf.Max(slowScale, 0.02f)));
    }

    private IEnumerator FreezeRoutine(float duration, float slowScale)
    {
        int myId = ++_stopId;
        Time.timeScale = slowScale;
        yield return new WaitForSecondsRealtime(duration);
        if (myId == _stopId)
            Time.timeScale = 1f;
    }

    private void LateUpdate()
    {
        if (cameraRig == null || _trauma <= 0f) return;

        float dt = Time.unscaledDeltaTime;
        _trauma = Mathf.Max(0f, _trauma - traumaDecay * dt);
        float shake = _trauma * _trauma * shakeStrength;
        _noiseT += dt * noiseFreq;

        float nx = (Mathf.PerlinNoise(_noiseT, 1.3f) * 2f - 1f) * maxOffset.x * shake;
        float ny = (Mathf.PerlinNoise(4.7f, _noiseT) * 2f - 1f) * maxOffset.y * shake;
        float roll = (Mathf.PerlinNoise(_noiseT, 9.1f) * 2f - 1f) * maxRollDeg * shake;

        cameraRig.localPosition = _baseLocalPos + new Vector3(nx, ny, 0f);
        cameraRig.localRotation = _baseLocalRot * Quaternion.Euler(0f, 0f, roll);

        if (_trauma <= 0f)
        {
            cameraRig.localPosition = _baseLocalPos;
            cameraRig.localRotation = _baseLocalRot;
        }
    }

    private void HandleSceneUnloaded(Scene scene)
    {
        // DontDestroyOnLoad 时 OnDisable 不会因切场景触发。
        inputBuffer?.Clear();
    }

    private void OnDisable()
    {
        SceneManager.sceneUnloaded -= HandleSceneUnloaded;
        _stopId++;
        Time.timeScale = 1f;
        // 物体被禁用或随场景销毁。死亡、暂停、过场由战斗层再调 Clear()。
        inputBuffer?.Clear();
    }
}
