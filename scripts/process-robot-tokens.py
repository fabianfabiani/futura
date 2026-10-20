"""Process mono 22 kHz Pablo SAPI recordings with the approved Androide digital effect.
Usage: python scripts/process-robot-tokens.py INPUT_DIRECTORY OUTPUT_DIRECTORY
"""
import array
import math
from pathlib import Path
import sys
import wave

source, destination = map(Path, sys.argv[1:])
destination.mkdir(parents=True, exist_ok=True)
for file in source.glob('*.wav'):
    with wave.open(str(file), 'rb') as f:
        rate = f.getframerate()
        assert f.getnchannels() == 1 and f.getsampwidth() == 2
        base = array.array('h', f.readframes(f.getnframes()))
    active = [i for i, value in enumerate(base) if abs(value) > 100]
    if not active:
        raise ValueError(f'Silent token: {file.name}')
    base = base[max(0, active[0]-int(rate*.015)):min(len(base), active[-1]+int(rate*.045))]
    signal = []
    hp = lp = previous = 0.0
    ha = math.exp(-2*math.pi*220/rate)
    la = 1-math.exp(-2*math.pi*5500/rate)
    for i in range(int((len(base)-1)/1.02)):
        pos = i*1.02
        k = int(pos)
        value = (base[k]*(1-(pos-k))+base[k+1]*(pos-k))*(.32+.68*math.sin(2*math.pi*85*i/rate))
        hp = ha*(hp+value-previous)
        previous = value
        lp += la*(hp-lp)
        signal.append(round(lp/180)*180)
    gain = min(6, 24500/max(abs(v) for v in signal))
    pcm = array.array('h', (round(v*gain) for v in signal))
    with wave.open(str(destination/file.name), 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(pcm.tobytes())
print(f'Processed {len(list(destination.glob("*.wav")))} tokens')
