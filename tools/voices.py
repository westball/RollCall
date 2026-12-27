"""Render the spoken lines to src/assets/voice/<clip>.mp3 with Kokoro (Apache-2.0) through sherpa-onnx.
usage: python tools/voices.py <kokoro-en-v0_19 dir> [clip ...]      needs: sherpa-onnx, soundfile, numpy, ffmpeg
Clip names and texts mirror LINES in src/content/text.ts; the script fails if they drift apart."""
import pathlib, re, subprocess, sys, tempfile
import numpy as np, sherpa_onnx, soundfile as sf

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/assets/voice'
# speaker ids: 0 af, 1 bella, 2 nicole (whispery), 3 sarah, 4 sky, 5 adam, 6 michael, 7 emma, 8 isabella, 9 george, 10 lewis
VALE = dict(sid=8, speed=.84, pitch=.93, lufs=-20)
KIT = dict(sid=6, speed=1.0, pitch=1.14, lufs=-19)
JUNE = dict(sid=4, speed=1.0, pitch=1.07, lufs=-19)
SAM = dict(sid=3, speed=.92, pitch=1.03, lufs=-19)
CAST = {'vale': VALE, 'pa': VALE, 'kit': KIT, 'june': JUNE, 'sam': SAM}
SPECIAL = {
    'juneShadow': dict(sid=2, speed=.95, pitch=1.06, lufs=-21),
    'kitRun': dict(sid=6, speed=1.22, pitch=1.2, lufs=-15),
    'juneEnd': dict(sid=4, speed=1.08, pitch=1.1, lufs=-16),
    # close, quiet and slightly wrong: slower, lower, with a second voice a hair behind
    'valeSamLow': dict(sid=8, speed=.7, pitch=.82, lufs=-23, extra='asplit[a][b];[b]asetrate=24000*0.965,aresample=24000,adelay=38,volume=0.55[c];[a][c]amix=2:normalize=0,lowpass=f=5200'),
    'valeAnger1': dict(VALE, speed=.8, pitch=.88), 'valeAnger2': dict(VALE, speed=.8, pitch=.88),
    'valeSpot': dict(VALE, speed=.78, pitch=.88), 'valeLost': dict(VALE, speed=.78, pitch=.9),
}
SAY = {'valeKit': 'Kit Morrayno?', 'valeJune': 'June Oh-kahfour?', 'juneHere': 'Here!', 'kitRun': "That's an alien! Run!", 'valeSamLow': 'Sam?'}

def lines():
    src = (ROOT / 'src/content/text.ts').read_text().split('NOTE =')[0]
    pat = re.compile(r"^\s*(\w+): \{ who: '(\w+)', label: (?:'[^']*'|\"[^\"]*\"), text: (?:'([^']*)'|\"([^\"]*)\")(?:, clip: '(\w+)')? \}", re.M)
    clips, n = {}, 0
    for key, who, a, b, clip in pat.findall(src):
        n += 1
        if not clip or clip not in clips and clip == 'valeSamLow': clips[clip or key] = (who, a or b)
    if n != src.count('{ who:') - 1: sys.exit('could not read every line in text.ts')  # -1: the type annotation
    return clips

def main():
    m = pathlib.Path(sys.argv[1]); want = sys.argv[2:]
    tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
        kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(model=str(m/'model.onnx'), voices=str(m/'voices.bin'), tokens=str(m/'tokens.txt'), data_dir=str(m/'espeak-ng-data')), num_threads=2)))
    OUT.mkdir(parents=True, exist_ok=True)
    for clip, (who, text) in lines().items():
        if want and clip not in want: continue
        v = SPECIAL.get(clip, CAST[who])
        a = tts.generate(SAY.get(clip, text), sid=v['sid'], speed=v['speed'])
        x = np.asarray(a.samples, dtype=np.float32)
        with tempfile.NamedTemporaryFile(suffix='.wav') as f:
            sf.write(f.name, x, a.sample_rate)
            r = v['pitch']
            sil = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02'
            ch = [f'asetrate={a.sample_rate}*{r},aresample=24000,atempo={1/r**.6:.4f}', sil, 'areverse', sil.replace('0.02', '0.06'), 'areverse']
            if 'extra' in v: ch.append(v['extra'])
            chain = ','.join(ch)
            # short words confuse EBU gating, so level by RMS of the voiced part
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f.name, '-filter_complex', chain, '-ac', '1', '-ar', '24000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        y = np.frombuffer(raw, np.float32).copy()
        voiced = y[np.abs(y) > np.abs(y).max() * .05]
        y *= 10 ** (v['lufs'] / 20) / np.sqrt((voiced ** 2).mean())
        y = np.tanh(y / .85) * .85
        n = min(240, len(y)); y[:n] *= np.linspace(0, 1, n); y[-n*4:] *= np.linspace(1, 0, len(y[-n*4:]))
        p = OUT / f'{clip}.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '48k', '-write_xing', '0', '-map_metadata', '-1', str(p)], input=y.astype(np.float32).tobytes(), check=True)
        print(f'{clip:12} {len(y)/24000:5.2f}s peak {np.abs(y).max():.2f} rms {20*np.log10(np.sqrt((y**2).mean())):6.1f} dB {p.stat().st_size:6d} B')

main()
