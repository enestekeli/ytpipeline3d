"""Remotion için varlıkları hazırlar (hepsi yerel, bedava).

- public/gorsel/<sahne>.jpg : seçilen Flow çizimi
- public/kagit/<sahne>.jpg  : aynı görselin çizgileri silinmiş boş kâğıdı (çizim bunun üstünde belirir)
- src/genlik.json           : her sahne sesinin kare başına ses yüksekliği (ağız oynatma için)
- public/sfx/tik.wav, kalem.wav : efekt sesleri (FFmpeg ile sentez)
"""
import json
import shutil
import subprocess
from array import array
from pathlib import Path

from PIL import Image, ImageFilter

KOK = Path(__file__).resolve().parent.parent
SECIM = {"s1": "s1a", "s2": "s2b", "s3": "s3a", "s4": "s4a", "s5": "s5b"}
FPS = 30


def bos_kagit(kaynak: Path, hedef: Path) -> None:
    # Mürekkep piksellerini kâğıdın ortanca rengiyle doldur, sonra bulanıklaştır:
    # kâğıdın tonu ve kenar kararması kalır, çizgiler kaybolur.
    im = Image.open(kaynak).convert("RGB")
    murekkep = im.convert("L").point(lambda v: 255 if v < 215 else 0).filter(ImageFilter.MaxFilter(5))
    kagit_pikselleri = sorted(im.getdata(), key=sum)
    ortanca = kagit_pikselleri[int(len(kagit_pikselleri) * 0.6)]
    im.paste(Image.new("RGB", im.size, ortanca), mask=murekkep)
    im.filter(ImageFilter.GaussianBlur(40)).save(hedef, quality=92)


def genlik(ses: Path) -> list[float]:
    ham = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(ses), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
        capture_output=True, check=True,
    ).stdout
    ornek = array("h", ham)
    adim = 8000 / FPS
    rms = []
    i = 0.0
    while int(i) < len(ornek):
        parca = ornek[int(i):int(i + adim)]
        rms.append((sum(v * v for v in parca) / max(len(parca), 1)) ** 0.5)
        i += adim
    tepe = sorted(rms)[int(len(rms) * 0.95)] or 1
    yumusak, onceki = [], 0.0
    for v in rms:
        hedef = min(v / tepe, 1.0)
        onceki = hedef if hedef > onceki else onceki * 0.6 + hedef * 0.4
        yumusak.append(round(onceki, 3))
    return yumusak


def sfx() -> None:
    d = KOK / "public" / "sfx"
    d.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                    "sine=frequency=1800:duration=0.06,afade=t=out:st=0.004:d=0.05",
                    "-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.6:duration=0.02",
                    "-filter_complex", "[1]highpass=f=2500[n];[0][n]amix=inputs=2:duration=longest,volume=2.2",
                    str(d / "tik.wav")], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                    "anoisesrc=color=pink:amplitude=0.5:duration=4",
                    "-af", "bandpass=f=3200:width_type=h:w=2600,tremolo=f=7:d=0.8,volume=0.35",
                    str(d / "kalem.wav")], check=True)


def main() -> None:
    for alt in ("gorsel", "kagit"):
        (KOK / "public" / alt).mkdir(parents=True, exist_ok=True)
    genlikler = {}
    for sahne, dosya in SECIM.items():
        kaynak = KOK / "flow" / f"{dosya}.jpg"
        shutil.copyfile(kaynak, KOK / "public" / "gorsel" / f"{sahne}.jpg")
        bos_kagit(kaynak, KOK / "public" / "kagit" / f"{sahne}.jpg")
        genlikler[sahne] = genlik(KOK / "public" / "ses" / f"{sahne}.mp3")
        print(sahne, "hazır,", len(genlikler[sahne]), "kare genlik")
    (KOK / "src" / "genlik.json").write_text(json.dumps(genlikler), encoding="utf-8")
    sfx()
    print("sfx hazır")


main()
