"""Çizim seti iskelet denemesi: cümle süreleri → sahne planı (plan.json) + tek ses dosyası (ses.wav).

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


PAFTALAR = {
    'paftaA1': {'no': 'A-1', 'ad': 'Block', 'olcek': '1:1000', 'alt': 'Roads, water and sewer', 'olcekEtiket': '50 m'},
    'paftaA2': {'no': 'A-2', 'ad': 'Lot', 'olcek': '1:500', 'alt': 'How much land the house covers', 'olcekEtiket': '20 m'},
    'paftaA3': {'no': 'A-3', 'ad': 'House', 'olcek': '1:100', 'alt': 'Floor area, 1973 and 2015', 'olcekEtiket': '4 m'},
    'paftaA4': {'no': 'A-4', 'ad': 'Section', 'olcek': '1:50', 'alt': 'Sun, eaves and the house next door', 'olcekEtiket': '2 m'},
    'paftaA5': {'no': 'A-5', 'ad': 'Window', 'olcek': '1:20', 'alt': 'The side window', 'olcekEtiket': '1 m'},
}


def parametre(tip, c, ds):
    """c: cümle başlangıçları (sahne içi sn), ds: cümle süreleri."""
    son = c[-1] + ds[-1] + CIKIS
    YENI = ['kutu', 'egimli', 'kutu', 'kutu', 'egimli', 'kutu', 'kutu']
    if tip == 'acilis':
        # 1:1 detay: iki evin arasındaki dar boşluktan komşu duvara bakan yan pencere, sonra sokağa geri çekil
        return {'tip': 'sokak', 'rol': 'kahraman', 'p': {'evler': YENI, 'aralik': 1.4},
                'kamera': [{'t': 0, 'p': [-18.7, 4.6, 2.4], 'h': [-19.9, 4.3, -6.5], 'fov': 40},
                           {'t': c[0] + ds[0] * 0.75, 'p': [-18.7, 4.9, 3.0], 'h': [-19.9, 4.3, -6.5], 'fov': 40},
                           {'t': c[1] + 0.3, 'p': [-17.5, 8.5, 9], 'h': [-18, 3.2, -4.4], 'fov': 30},
                           {'t': son, 'p': [2, 14, 34], 'h': [-2, 3, -4.4], 'fov': 30}]}
    if tip == 'kapak':
        return {'sfx': [{'t': 0.5, 'tur': 'kalem', 'ses': 0.18}], 'p': {'baslik': 'Why are new American houses built so close together?'}}
    if tip in PAFTALAR:
        return {'tip': 'pafta', 'p': PAFTALAR[tip]}
    if tip == 'malzemeBloklari':
        return {'p': {'sol': {'etiket': '1973', 'adet': 15}, 'sag': {'etiket': '2015', 'adet': 25}, 'carpan': '×1.6',
                      'tSol': 0.6, 'tSag': c[1] + 0.3, 'tCarpan': c[1] + ds[1] * 0.7},
                'kase': [{'t': c[0] + 1.2, 'metin': 'U.S. CENSUS', 'alt': 'NEW HOMES · MEDIAN', 'x': 430, 'y': 215}]}
    if tip == 'parselPlan':
        return {'p': {'pay': 0, 'etiket': 'House', 't0': c[1]}}
    if tip == 'veriIzgara':
        return {'p': {'renk': '#e2a36b', 'adimlar': [{'t': 0, 'oran': 0.35}, {'t': c[1] + 0.4, 'oran': 1.0}]}}
    if tip == 'gunesAcisi':
        return {'rol': 'kahraman', 'sfx': [{'t': c[1], 'tur': 'tik', 'ses': 0.16}], 'p': {'sacak': 0.9,
                      'acilar': [{'t': 0.3, 'aci': 73, 'not': 'Summer noon'},
                                 {'t': c[1], 'aci': 27, 'not': 'Winter noon', 'etiket': 'Light reaches in'},
                                 {'t': c[2] + 0.6, 'aci': 27, 'not': 'With a house next door'}],
                      'komsu': {'t': c[2] + 0.4, 'aralik': 1.5, 'h': 7.2}},
                'kamera': [{'t': 0, 'p': [-4.4, 6.8, 25], 'h': [-3.6, 5.2, 0]}, {'t': son, 'p': [-4.2, 6.6, 23.5], 'h': [-3.5, 5.2, 0]}]}
    if tip == 'isaretliEv':
        return {'p': {'ev': 'kutu', 'isaretler': [
            {'t': c[0] + 0.8, 'n': [2.72, 4.5, -1.2], 'r': 46, 'etiket': 'Window faces siding'},
            {'t': c[1] + 1.0, 'n': [4.0, 0.05, -2.6], 'r': 40, 'etiket': 'The gap: about 4 ft'}]}}
    if tip == 'asBuilt':
        return {'sfx': [{'t': 0.5, 'tur': 'kalem', 'ses': 0.16}, {'t': son - 1.5, 'tur': 'tik', 'ses': 0.22}],
                'p': {'cevap': 'Bigger homes on smaller, pricier lots leave one place to give up space: the gap.', 'kase': 'ANSWER'}}
    raise ValueError(tip)


ORTUSME = {'aydinger': 0.8}
KART = {'kapak', 'asBuilt'}

# Kısa denemede ara paftalar tam ekran kart değildir: "Sheet A-N" cümlesi,
# hemen arkasındaki hareketli 3D sahnenin antetini değiştirir. Referans kanal da
# ilk başlık kartından sonra açıklamayı uzun bloklar halinde kesmeden sürdürür.
isler = []
i = 0
while i < len(sen['sahneler']):
    s = dict(sen['sahneler'][i])
    if s['tip'] in PAFTALAR and i + 1 < len(sen['sahneler']):
        sonraki = dict(sen['sahneler'][i + 1])
        sonraki['cumleler'] = s['cumleler'] + sonraki['cumleler']
        sonraki['_kaynaklar'] = [(i, k) for k in range(len(s['cumleler']))] + [(i + 1, k) for k in range(len(sen['sahneler'][i + 1]['cumleler']))]
        q = PAFTALAR[s['tip']]
        sonraki['bolum'] = {'ust': q['no'], 'ad': q['ad'], 'olcek': q['olcek']}
        sonraki['_giris_cumlesi'] = len(s['cumleler'])
        isler.append(sonraki)
        i += 2
        continue
    s['_kaynaklar'] = [(i, k) for k in range(len(s['cumleler']))]
    s['_giris_cumlesi'] = 0
    isler.append(s)
    i += 1

plan = {'fps': 30, 'altyazi': True, 'kimlik': 'pafta', 'baslik': sen['baslik'], 'kalip': 'olcek', 'sahneler': []}
yerlesim = []  # (mutlak sn, wav)
t_abs = 0.0
for i, s in enumerate(isler):
    wavs = [os.path.join(K, 'ses', f's{si:02d}-{k}.wav') for si, k in s['_kaynaklar']]
    ds = [sure(w) for w in wavs]
    c = []
    t = 1.0 if s['tip'] in KART else GIRIS
    for d in ds:
        c.append(round(t, 2))
        t += d + ARA
    toplam = round(t - ARA + CIKIS, 2)
    gecis = 'beyaz' if i == 0 or s['tip'] not in KART else 'aydinger'
    t_abs -= ORTUSME.get(gecis, 0) if i > 0 else 0
    atla = s['_giris_cumlesi']
    par = parametre(s['tip'], c[atla:], ds[atla:])
    gercek_tip = par.pop('tip', s['tip'])
    if s.get('bolum'):
        par['bolum'] = s['bolum']
    if s['tip'] == 'asBuilt':
        toplam = round(toplam + 2.2, 2)  # paftalar dizilip kaşe basılsın
    sahne = {'tip': gercek_tip, 'sure': toplam, 'gecis': gecis, **par,
             'altyazi': [{'t': c[k], 'sure': round(ds[k] + 0.2, 2), 'metin': s['cumleler'][k]} for k in range(len(ds))]}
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
