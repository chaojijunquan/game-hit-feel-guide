using System.Collections;
using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Unity 打击感反馈导演最小参考实现：
/// - 分级 HitStop（WaitForSecondsRealtime 真实时间计时 + 重叠守卫 + 全局 1s 累计上限）
/// - Trauma² 平滑 Perlin 震屏（使用 Time.unscaledDeltaTime，只动相机局部偏移与微旋，不动碰撞体）
/// - 内置可访问性开关（reduceShake / enableHitStop）
/// - 输入缓冲 Press / Consume / Clear：过期用玩家模拟时钟或 tick，不用墙钟。未在真实 Unity 里跑过。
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

    public InputBuffer inputBuffer = new InputBuffer();

    public void Press(string action, int simNow)
    {
        inputBuffer.Press(action, simNow);
    }

    public string Consume(int simNow, IList<string> legal = null)
    {
        return inputBuffer.Consume(simNow, legal);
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

    private void OnDisable()
    {
        _stopId++;
        Time.timeScale = 1f;
        // 切场景 / 禁用。死亡、暂停、过场由战斗层再调 inputBuffer.Clear()
        inputBuffer?.Clear();
    }
}
