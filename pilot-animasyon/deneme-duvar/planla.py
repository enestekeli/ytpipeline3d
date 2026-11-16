"""Duvar kâğıdı denemesi: cümle süreleri → sahne planı (plan.json) + tek ses dosyası (ses.wav).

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


def kat(ad, k, renk=None):
    d = {'ad': ad, 'k': k}
    if renk:
        d['renk'] = renk
    return d


def parametre(tip, c, ds):
    """c: cümle başlangıçları (sahne içi sn), ds: cümle süreleri."""
    son = c[-1] + ds[-1] + CIKIS
    if tip == 'sokak':
        return {'p': {'evler': ['kirma', 'besik', 'kirma', 'kutu', 'kutu', 'egimli', 'kutu'], 'agac': True},
                'kamera': [{'t': 0, 'p': [-15, 10, 22], 'h': [-17, 2.5, -4]},
                           {'t': c[0] + ds[0] * 0.7, 'p': [-12, 9.5, 21], 'h': [-14, 2.5, -4]},
                           {'t': c[1] + 0.4, 'p': [13, 10, 22], 'h': [11, 2.5, -4]},
                           {'t': son, 'p': [15, 9.5, 21], 'h': [13, 2.5, -4]}]}
    if tip == 'sokak2':
        return {'p': {'evler': ['kutu', 'egimli', 'kutu', 'kutu', 'egimli', 'kutu', 'kutu'], 'agac': True},
                'kamera': [{'t': 0, 'p': [6, 8, 16], 'h': [2, 3, -4]}, {'t': son, 'p': [10, 18, 38], 'h': [0, 1.5, -4]}]}
    if tip == 'vurguSira':
        return {'p': {'evler': [{'tip': 'kirma', 'vurgu': 'turuncu', 't': c[0] + 0.6}, {'tip': 'kutu'}, {'tip': 'kutu'}, {'tip': 'egimli'}, {'tip': 'kutu'}]},
                'kamera': [{'t': 0, 'p': [4, 15, 33], 'h': [0, 2.5, -1]}, {'t': c[1], 'p': [-6, 11, 24], 'h': [-12, 3, -3]}, {'t': son, 'p': [-8, 10, 21], 'h': [-15, 3, -3]}]}
    if tip == 'vurguSira2':
        return {'p': {'evler': [{'tip': 'kutu'}, {'tip': 'kutu'}, {'tip': 'egimli'}, {'tip': 'kutu'}, {'tip': 'kutu'}, {'tip': 'egimli'}]}}
    if tip == 'baslikKarti':
        return {'p': {'ust': 'LAYER 1', 'baslik': 'The Wall Behind the Paper', 'alt': 'WHY DID WALLPAPER DISAPPEAR?', 'numara': '01'}}
    if tip == 'baslikKarti2':
        return {'p': {'ust': 'LAYER 2', 'baslik': 'A Wall in a Day', 'alt': 'GYPSUM BOARD', 'numara': '02'}}
    if tip == 'kesit':
        return {'p': {'sacak': 0.45, 'etiketler': [
                    {'t': c[0] + 1.0, 'n': [1.2, 1.9, -3.95], 'metin': 'Plaster walls', 'yon': 'sag'},
                    {'t': c[1] + 1.2, 'n': [-3.45, 4.6, -1.0], 'metin': 'Wood lath', 'yon': 'sol'}]},
                'kamera': [{'t': 0, 'p': [1, 6.5, 27], 'h': [1, 3.3, 0]}, {'t': c[1], 'p': [0.5, 4.8, 15], 'h': [-0.5, 3.3, -1.5]}, {'t': son, 'p': [0.3, 4.6, 13.5], 'h': [-0.6, 3.3, -1.5]}]}
    if tip == 'katmanYakin':
        return {'p': {'katmanlar': [kat('Finish coat', 0.004, '#f2efe9'), kat('Brown coat', 0.009, '#e3ddd2'), kat('Scratch coat', 0.01, '#d6d0c4'), kat('Wood lath', 0.025, AHSAP)]}}
    if tip == 'katmanYakin2':
        return {'p': {'katmanlar': [kat('Paper face', 0.003, '#f1eee8'), kat('Gypsum core', 0.013, '#e4e2dc'), kat('Paper face', 0.003, '#f1eee8'), kat('Stud', 0.09, AHSAP)]}}
    if tip == 'katmanYakin3':
        return {'p': {'katmanlar': [kat('Wallpaper', 0.003, '#d98b4a'), kat('Paste', 0.002, '#ece2c6'), kat('Paper face', 0.002, '#f1eee8'), kat('Gypsum core', 0.013, '#e4e2dc')]}}
    if tip == 'isaretliEv':
        return {'p': {'ev': 'kirma', 'isaretler': [
            {'t': c[0] + 0.5, 'n': [-1.6, 4.4, 3.13], 'r': 40, 'etiket': 'Crack'},
            {'t': c[1] + 1.4, 'n': [1.6, 1.4, 3.13], 'r': 44, 'etiket': 'Uneven patch'},
            {'t': c[1] + 2.6, 'n': [2.7, 4.2, 3.13], 'r': 36, 'etiket': 'Old stain'}]}}
    if tip == 'isaretliEv2':
        return {'p': {'ev': 'kutu', 'isaretler': [
            {'t': c[0] + 1.6, 'n': [-1.5, 4.4, 3.03], 'r': 44, 'etiket': 'Latex paint'},
            {'t': c[1] + 0.9, 'n': [1.5, 4.4, 3.03], 'r': 44, 'etiket': 'Water cleanup'},
            {'t': c[1] + 2.4, 'n': [0.9, 1.3, 3.03], 'r': 52, 'etiket': 'Roller'}]}}
    if tip == 'veriIzgara':
        return {'p': {'renk': '#e2a36b', 'adimlar': [{'t': 0, 'oran': 0.9}, {'t': c[1], 'oran': 0.04}]}}
    raise ValueError(tip)


GECIS = {'sokak': 'beyaz', 'vurguSira': 'beyaz', 'baslikKarti': 'beyaz', 'kesit': 'beyaz', 'katmanYakin': 'beyaz', 'isaretliEv': 'beyaz',
         'baslikKarti2': 'beyaz', 'katmanYakin2': 'beyaz', 'vurguSira2': 'beyaz', 'isaretliEv2': 'beyaz', 'veriIzgara': 'beyaz',
         'katmanYakin3': 'beyaz', 'sokak2': 'beyaz'}
BOLUM = {'kesit': {'ust': 'CHAPTER 01', 'ad': 'The Wall Behind the Paper'}, 'katmanYakin2': {'ust': 'CHAPTER 02', 'ad': 'A Wall in a Day'}}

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
    gecis = GECIS[s['tip']] if i > 0 else 'beyaz'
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
