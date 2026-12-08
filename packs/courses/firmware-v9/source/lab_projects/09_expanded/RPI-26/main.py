import numpy as np

FS = 1000.0
N = 1024

def features(x, fs):
    x = np.asarray(x, dtype=float)
    if x.ndim != 1 or len(x) < 8 or not np.isfinite(x).all():
        raise ValueError('bad window')
    dc = x.mean()
    ac = x - dc
    rms = np.sqrt(np.mean(ac**2))
    w = np.hanning(len(x))
    spectrum = np.abs(np.fft.rfft(ac*w)) * 2 / w.sum()
    spectrum[0] /= 2
    if len(x) % 2 == 0:
        spectrum[-1] /= 2
    f = np.fft.rfftfreq(len(x), 1/fs)
    peak = 1 + np.argmax(spectrum[1:])
    return float(dc), float(rms), float(f[peak]), float(spectrum[peak])

if __name__ == '__main__':
    t = np.arange(N) / FS
    x = 0.3 + 2*np.sin(2*np.pi*125*t)
    dc,rms,peak,amp = features(x,FS)
    print(dc,rms,peak,amp)
    assert abs(peak-125) < FS/N
    assert abs(rms-np.sqrt(2)) < 1e-9
