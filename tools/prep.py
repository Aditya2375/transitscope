"""Turns downloaded Kepler long-cadence light curves into the small files in docs/data.
Raw FITS files are not part of the repo. Usage: python3 tools/prep.py RAW_DIR SELECTED_JSON OUT_DIR
Per star: keep cadences with SAP_QUALITY == 0 and finite PDCSAP_FLUX, divide each file (one quarter) by its median,
average onto a 1-hour grid starting at BKJD 130, store parts per million from 1 as int16 (-32768 = no data)."""
import sys, json, glob, os, math, random, struct
sys.path.insert(0, os.path.dirname(__file__))
from fits import read_lc
raw, sel, out = sys.argv[1:4]
T0, STEP, N = 130.0, 1 / 24, 35280
rows = json.load(open(sel)); cat = []
for r in rows:
    kid = r['kepid'].zfill(9); sums = [0.0] * N; cnt = [0] * N
    for f in sorted(glob.glob(f'{raw}/{kid}/*.fits')):
        d = read_lc(f); pts = [(t, x) for t, x, q in zip(d['TIME'], d['PDCSAP_FLUX'], d['SAP_QUALITY']) if q == 0 and math.isfinite(t) and math.isfinite(x)]
        if not pts: continue
        med = sorted(x for _, x in pts)[len(pts) // 2]
        for t, x in pts:
            i = int((t - T0) / STEP)
            if 0 <= i < N: sums[i] += x / med; cnt[i] += 1
    arr = [(-32768 if c == 0 else max(-32000, min(32000, round((s / c - 1) * 1e6)))) for s, c in zip(sums, cnt)]
    open(f'{out}/{int(kid)}.bin', 'wb').write(struct.pack('<%dh' % N, *arr))
    cat.append({'kepid': int(kid), 'name': r['kepoi_name'], 'label': r['koi_disposition'], 'period': float(r['koi_period']), 't0': float(r['koi_time0bk']), 'duration': float(r['koi_duration']), 'depth': float(r['koi_depth']), 'snr': float(r['koi_model_snr']), 'kepmag': float(r['koi_kepmag']), 'points': sum(1 for c in cnt if c)})
rnd = random.Random(7)
for lab in ('CONFIRMED', 'FALSE POSITIVE'):
    ids = [c for c in cat if c['label'] == lab]; rnd.shuffle(ids)
    for k, c in enumerate(ids): c['split'] = 'held' if k < len(ids) // 3 else 'dev'
json.dump(cat, open(f'{out}/catalog.json', 'w'), indent=0)
print(len(cat), 'stars', sum(c['split'] == 'held' for c in cat), 'held out')
