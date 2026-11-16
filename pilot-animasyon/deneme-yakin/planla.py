"""Yakın evler denemesi: cümle süreleri → sahne planı (plan.json) + tek ses dosyası (ses.wav).

Kullanım: python -I planla.py   (ses-uret.ps1 önce çalışmış olmalı)
"""
import json
import os
import subprocess
import sys

sys.stdout.reconfigure(encoding='utf-8')
K = os.path.dirname(os.path.abspath(__file__))
sen = json.load(open(os.path.join(K, 'senaryo.json'), encoding='utf-8'))

GIRIS = 0.55   # sahne başı (beyaz dipten sonra) ilk cümleye kadar
ARA = 0.35     # cümleler arası
CIKIS = 0.65   # son cümleden sonra
KARISMA = 0.6
AHSAP = '#e6c38e'


def sure(f):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).decode().strip())


def parametre(tip, c, ds):
    """c: cümle başlangıçları (sahne içi sn), ds: cümle süreleri."""
    son = c[-1] + ds[-1] + CIKIS
    YENI = ['kutu', 'egimli', 'kutu', 'kutu', 'egimli', 'kutu', 'kutu']
    if tip == 'sokak':
        return {'p': {'evler': ['kirma', 'besik', 'kirma', 'besik', 'kirma'], 'agac': True, 'aralik': 7},
                'kamera': [{'t': 0, 'p': [-24, 11, 25], 'h': [-26, 2.5, -4]}, {'t': son, 'p': [16, 11, 25], 'h': [14, 2.5, -4]}]}
    if tip == 'sokak2':
        return {'p': {'evler': YENI, 'aralik': 1.4},
                'kamera': [{'t': 0, 'p': [-10, 10, 22], 'h': [-10, 3, -4]}, {'t': c[1], 'p': [2, 9.5, 20], 'h': [1, 2.4, -4]}, {'t': son, 'p': [4.5, 9.2, 19], 'h': [3, 2.4, -4]}]}
    if tip == 'sokak3':
        return {'p': {'evler': YENI, 'aralik': 1.4},
                'kamera': [{'t': 0, 'p': [2, 9.5, 20], 'h': [0, 2.4, -4]}, {'t': son, 'p': [8, 20, 46], 'h': [0, 3.4, -4]}]}
    if tip == 'baslikKarti':
        return {'p': {'ust': 'LAYER 1', 'baslik': 'Bigger Houses', 'alt': 'WHY ARE NEW HOMES SO CLOSE?', 'numara': '01'}}
    if tip == 'baslikKarti2':
        return {'p': {'ust': 'LAYER 2', 'baslik': 'The Price of Land', 'alt': 'ROADS, PIPES, LOTS', 'numara': '02'}}
    if tip == 'baslikKarti3':
        return {'p': {'ust': 'LAYER 3', 'baslik': 'What the Gap Did', 'alt': 'LIGHT AND AIR', 'numara': '03'}}
    if tip == 'malzemeBloklari':
        return {'p': {'sol': {'etiket': '1973', 'adet': 15}, 'sag': {'etiket': '2015', 'adet': 25}, 'carpan': '×1.6',
                      'tSol': c[0] + 0.3, 'tSag': c[1] + 0.3, 'tCarpan': c[1] + ds[1] * 0.7}}
    if tip == 'parselPlan':
        return {'p': {'pay': 0, 'etiket': 'House', 't0': c[1]}}
    if tip == 'veriIzgara':
        return {'p': {'renk': '#e2a36b', 'adimlar': [{'t': 0, 'oran': 0.35}, {'t': c[1] + 0.4, 'oran': 1.0}]}}
    if tip == 'gunesAcisi':
        return {'p': {'sacak': 0.9,
                      'acilar': [{'t': 0.3, 'aci': 73, 'not': 'Summer noon'},
                                 {'t': c[1], 'aci': 27, 'not': 'Winter noon', 'etiket': 'Light reaches in'},
                                 {'t': c[2] + 0.6, 'aci': 27, 'not': 'With a house next door'}],
                      'komsu': {'t': c[2] + 0.4, 'aralik': 1.5, 'h': 7.2}},
                'kamera': [{'t': 0, 'p': [-4.4, 6.8, 25], 'h': [-3.6, 5.2, 0]}, {'t': son, 'p': [-4.2, 6.6, 23.5], 'h': [-3.5, 5.2, 0]}]}
    if tip == 'isaretliEv':
        return {'p': {'ev': 'kutu', 'isaretler': [
            {'t': c[0] + 1.2, 'n': [2.72, 4.5, -1.2], 'r': 44, 'etiket': 'Window faces siding'},
            {'t': c[0] + 3.2, 'n': [4.0, 0.05, -2.6], 'r': 40, 'etiket': 'Side yard'}]}}
    raise ValueError(tip)


GECIS = {}
BOLUM = {'malzemeBloklari': {'ust': 'CHAPTER 01', 'ad': 'Bigger Houses'},
         'veriIzgara': {'ust': 'CHAPTER 02', 'ad': 'The Price of Land'},
         'gunesAcisi': {'ust': 'CHAPTER 03', 'ad': 'What the Gap Did'}}

plan = {'fps': 30, 'altyazi': True, 'sahneler': []}
yerlesim = []  # (mutlak sn, wav)
t_abs = 0.0
for i, s in enumerate(sen['sahneler']):
    wavs = [os.path.join(K, 'ses', f's{i:02d}-{k}.wav') for k in range(len(s['cumleler']))]
    ds = [sure(w) for w in wavs]
    c = []
    t = GIRIS
    for d in ds:
        c.append(round(t, 2))
        t += d + ARA
    toplam = round(t - ARA + CIKIS, 2)
    gecis = GECIS.get(s['tip'], 'beyaz')
    if gecis == 'karisma':
        t_abs -= KARISMA
    gercek_tip = s['tip'].rstrip('23')
    sahne = {'tip': gercek_tip, 'sure': toplam, 'gecis': gecis, **parametre(s['tip'], c, ds),
             'altyazi': [{'t': c[k], 'sure': round(ds[k] + 0.2, 2), 'metin': s['cumleler'][k]} for k in range(len(ds))]}
    if s['tip'] in BOLUM:
        sahne['bolum'] = BOLUM[s['tip']]
    if s['tip'].startswith('baslikKarti'):
        sahne['bolum'] = sahne.get('bolum') or None
    plan['sahneler'].append(sahne)
    for k, w in enumerate(wavs):
        yerlesim.append((t_abs + c[k], w))
    t_abs += toplam

json.dump(plan, open(os.path.join(K, 'plan.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
# sesi birleştir
girdi = []
filtre = []
for j, (ta, w) in enumerate(yerlesim):
    girdi += ['-i', w]
    ms = int(round(ta * 1000))
    filtre.append(f'[{j}:a]aresample=48000,adelay={ms}|{ms}[a{j}]')
karisim = ''.join(f'[a{j}]' for j in range(len(yerlesim)))
filtre.append(f'{karisim}amix=inputs={len(yerlesim)}:normalize=0,apad=whole_dur={t_abs:.2f}[o]')
subprocess.check_call(['ffmpeg', '-v', 'error', '-y', *girdi, '-filter_complex', ';'.join(filtre), '-map', '[o]', '-t', f'{t_abs:.2f}', '-ac', '2', os.path.join(K, 'ses.wav')])
print(f'sahne {len(plan["sahneler"])}, toplam {t_abs:.1f} sn')
