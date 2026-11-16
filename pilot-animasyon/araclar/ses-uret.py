"""Senaryodaki her sahne için edge-tts ile ses + kelime zamanlarını üretir (bedava).

Çıktı: public/ses/<id>.mp3 ve src/zamanlama.json (sahne süreleri + kelimeler).
"""
import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts

KOK = Path(__file__).resolve().parent.parent
SES_DIR = KOK / "public" / "ses"


def sure_olc(yol: Path) -> float:
    cikti = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(yol)],
        capture_output=True, text=True, check=True,
    )
    return float(cikti.stdout.strip())


async def sahne_sesi(metin: str, ses: str, hiz: str, yol: Path) -> list[dict]:
    iletisim = edge_tts.Communicate(metin, ses, rate=hiz, boundary="WordBoundary")
    kelimeler = []
    with yol.open("wb") as f:
        async for parca in iletisim.stream():
            if parca["type"] == "audio":
                f.write(parca["data"])
            elif parca["type"] == "WordBoundary":
                kelimeler.append({
                    "kelime": parca["text"],
                    "bas": parca["offset"] / 1e7,
                    "son": (parca["offset"] + parca["duration"]) / 1e7,
                })
    return kelimeler


async def main() -> None:
    senaryo = json.loads((KOK / "senaryo.json").read_text(encoding="utf-8"))
    SES_DIR.mkdir(parents=True, exist_ok=True)
    sahneler = []
    for s in senaryo["sahneler"]:
        yol = SES_DIR / f"{s['id']}.mp3"
        kelimeler = await sahne_sesi(s["metin"], senaryo["ses"], senaryo["hiz"], yol)
        sahneler.append({"id": s["id"], "sure": round(sure_olc(yol), 3), "kelimeler": kelimeler})
        print(s["id"], sahneler[-1]["sure"], "sn,", len(kelimeler), "kelime")
    (KOK / "src").mkdir(exist_ok=True)
    (KOK / "src" / "zamanlama.json").write_text(
        json.dumps({"sahneler": sahneler}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("toplam", round(sum(s["sure"] for s in sahneler), 2), "sn")


asyncio.run(main())
