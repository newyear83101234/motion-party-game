# 畫畫樂園 App 版背景音樂：全部用程式合成（自己寫的旋律＋自己做的音色），沒有任何外部素材或 AI 音樂服務。
# 網頁版的 bgm.mp3 是 Gemini Lyria 生成；Gemini API 條款不允許用在「可能給 18 歲以下使用」的服務，
# 所以上架的 App 改用這首自製曲（網頁版不動）。
# 音樂盒主旋律＋木琴分解和弦＋柔和低音＋淡淡的長音墊底，F 大調、96 BPM、32 小節（80 秒）無縫循環。
# 用法：python app/make-bgm.py   →  app/assets/bgm-app.mp3、app/assets/bgm-app.json（build-www.mjs 會套用）
import json, os, subprocess, sys, tempfile, wave
sys.stdout.reconfigure(encoding="utf-8")
import numpy as np

SR = 44100
BPM = 96.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_MP3 = os.path.join(HERE, "assets", "bgm-app.mp3")
OUT_JSON = os.path.join(HERE, "assets", "bgm-app.json")

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)

# ── 音色 ──
def music_box(f, dur):
    n = int(SR * (dur + 1.6)); t = np.arange(n) / SR
    env = np.exp(-t * 2.6) * (1 - np.exp(-t * 400))
    s = (np.sin(2 * np.pi * f * t) + 0.32 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 3)
         + 0.12 * np.sin(2 * np.pi * 4.07 * f * t) * np.exp(-t * 9) + 0.05 * np.sin(2 * np.pi * 6.9 * f * t) * np.exp(-t * 16))
    return s * env

def marimba(f, dur):
    n = int(SR * (dur + 0.9)); t = np.arange(n) / SR
    env = np.exp(-t * 5.5) * (1 - np.exp(-t * 300))
    return (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t * 14)) * env

def bass(f, dur):
    n = int(SR * (dur + 0.6)); t = np.arange(n) / SR
    env = np.exp(-t * 1.8) * (1 - np.exp(-t * 120))
    rel = np.clip((dur + 0.6 - t) / 0.6, 0, 1)
    return (np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * 2 * f * t)) * env * rel

def pad(f, dur):
    n = int(SR * (dur + 0.8)); t = np.arange(n) / SR
    env = np.clip(t / 0.9, 0, 1) * np.clip((dur + 0.8 - t) / 0.8, 0, 1)
    vib = 1 + 0.002 * np.sin(2 * np.pi * 4.5 * t)
    ph = 2 * np.pi * f * np.cumsum(vib) / SR
    return (np.sin(ph) + 0.2 * np.sin(2 * ph)) * env

def tick(dur=0.06):
    n = int(SR * dur); t = np.arange(n) / SR
    rng = np.random.default_rng(7)
    noise = rng.standard_normal(n)
    noise = np.diff(np.concatenate([[0], noise]))   # 粗略高通：沙鈴感
    return noise * np.exp(-t * 70)

# ── 樂譜（F 大調；每小節 (起拍, 拍數, MIDI)） ──
F, C_E, Dm, Bb, C, Gm, F_A = "F", "C/E", "Dm", "Bb", "C", "Gm", "F/A"
CH = {"F": [53, 57, 60], "C/E": [52, 55, 60], "Dm": [50, 53, 57], "Bb": [46, 50, 53], "C": [48, 52, 55], "Gm": [43, 46, 50], "F/A": [45, 48, 53]}
ROOT = {"F": 41, "C/E": 40, "Dm": 38, "Bb": 34, "C": 36, "Gm": 31, "F/A": 33}
A_CH = [F, C_E, Dm, Bb, F, C, Bb, C]
A_MEL = [
    [(0, 1, 72), (1, .5, 69), (1.5, .5, 72), (2, 1.5, 77), (3.5, .5, 76)],
    [(0, 1, 76), (1, 1, 72), (2, 1, 67), (3, 1, 72)],
    [(0, .5, 74), (.5, .5, 76), (1, 1, 77), (2, 1.5, 81), (3.5, .5, 79)],
    [(0, 2, 77), (2, 1, 74), (3, 1, 70)],
    [(0, .5, 69), (.5, .5, 72), (1, 1, 77), (2, .5, 76), (2.5, .5, 77), (3, 1, 79)],
    [(0, 1.5, 76), (1.5, .5, 72), (2, 2, 67)],
    [(0, .5, 74), (.5, .5, 77), (1, 1, 82), (2, 1, 81), (3, 1, 79)],
    [(0, 1, 79), (1, 1, 76), (2, 1, 72), (3, 1, 76)],
]
B_CH = [Bb, F, Gm, C, Bb, F_A, Gm, C]
B_MEL = [
    [(0, 2, 74), (2, 2, 77)],
    [(0, 1, 72), (1, 1, 69), (2, 2, 72)],
    [(0, 1, 70), (1, 1, 74), (2, 2, 79)],
    [(0, 2, 76), (2, 1, 72), (3, 1, 76)],
    [(0, 1, 77), (1, 1, 74), (2, 1, 77), (3, 1, 82)],
    [(0, 2, 81), (2, 2, 77)],
    [(0, 1, 79), (1, 1, 77), (2, 1, 74), (3, 1, 70)],
    [(0, 1, 72), (1, 1, 76), (2, 2, 79)],
]
# 段落：A（音樂盒）→ A（加木琴高八度）→ B → A（收回）＝ 32 小節
SECTIONS = [(A_CH, A_MEL, False), (A_CH, A_MEL, True), (B_CH, B_MEL, False), (A_CH, A_MEL, False)]

L = int(round(len(SECTIONS) * 8 * BAR * SR))
TAIL = int(SR * 3)
mix = np.zeros(L + TAIL)

def put(sig, at, gain):
    i = int(round(at * SR)); j = min(len(mix), i + len(sig))
    mix[i:j] += sig[: j - i] * gain

bar_i = 0
for chords, mel, dbl in SECTIONS:
    for b in range(8):
        t0 = bar_i * BAR
        ch = chords[b]
        for (st, du, m) in mel[b]:
            put(music_box(hz(m), du * BEAT), t0 + st * BEAT, 0.30)
            if dbl: put(marimba(hz(m + 12), du * BEAT), t0 + st * BEAT + 0.012, 0.08)
        # 分解和弦（八分音符，上行再下行）
        notes = CH[ch] + [CH[ch][0] + 12] + CH[ch][::-1][1:3] + [CH[ch][0] + 12, CH[ch][1]]
        for k in range(8):
            put(marimba(hz(notes[k] + 12), BEAT / 2), t0 + k * BEAT / 2, 0.075 if k % 2 == 0 else 0.055)
        # 低音：第 1、3 拍
        put(bass(hz(ROOT[ch]), 1.8 * BEAT), t0, 0.22)
        put(bass(hz(ROOT[ch] + 7 if ch not in ("Gm",) else ROOT[ch] + 12), 1.8 * BEAT), t0 + 2 * BEAT, 0.16)
        # 墊底長音
        for m in CH[ch]: put(pad(hz(m + 12), BAR), t0, 0.022)
        # 反拍小沙鈴（B 段不加，讓它安靜一點）
        if chords is not B_CH:
            for k in range(4): put(tick(), t0 + (k + 0.5) * BEAT, 0.018)
        bar_i += 1

# 無縫循環：把尾巴的餘音折回開頭
loop = mix[:L].copy(); loop[:TAIL] += mix[L:L + TAIL]
# 簡單的空間感（短殘響：幾個衰減的延遲）
wet = np.zeros_like(loop)
for d, g in [(0.031, .22), (0.047, .18), (0.071, .14), (0.113, .10), (0.167, .07), (0.241, .05)]:
    wet += np.roll(loop, int(d * SR)) * g   # roll ＝ 循環延遲，接縫照樣無縫
stereo = np.stack([loop + wet * 0.9, loop + np.roll(wet, int(0.011 * SR)) * 0.9], axis=1)
stereo /= np.max(np.abs(stereo)) / 0.89

# 輸出：前面墊 0.5 秒（循環末段）、後面多 1 秒（循環開頭），讓播放器在 0.5～0.5+L 之間循環時，
# 就算 mp3 解碼有幾十毫秒偏移，接縫兩邊也是連續的聲音
PRE, POST = int(0.5 * SR), int(1.0 * SR)
full = np.concatenate([stereo[-PRE:], stereo, stereo[:POST]])
tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False); tmp.close()
with wave.open(tmp.name, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(full, -1, 1) * 32767).astype("<i2").tobytes())
os.makedirs(os.path.dirname(OUT_MP3), exist_ok=True)
# 音量對齊網頁版（約 -18.5 LUFS）
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp.name, "-af", "loudnorm=I=-18.5:TP=-2:LRA=11",
                "-ar", "44100", "-codec:a", "libmp3lame", "-b:a", "128k", OUT_MP3], check=True)
os.unlink(tmp.name)
loop_sec = L / SR
meta = {"file": "audio/draw/bgm.mp3", "loopStart": 0.5, "loopEnd": round(0.5 + loop_sec, 6), "lufs": -18.5, "bpm": BPM,
        "source": "app/make-bgm.py（程式合成：自寫旋律、自製音色，無外部素材）", "license": "自製（開發者所有）"}
json.dump(meta, open(OUT_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"✅ {OUT_MP3}（{os.path.getsize(OUT_MP3) // 1024} KB），循環 {loop_sec:.2f} 秒")
