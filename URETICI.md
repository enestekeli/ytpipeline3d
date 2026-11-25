# Kod Üretici Paketi

Bir kanalın görüntüsünü kodla üreten motor bağımsız sözleşmedir. Remotion, Three.js ve Blender aynı arabirimin arkasına bağlanabilir.

## Kanal tanımı

`kanallar/<kanal>/ayarlar.json` içindeki `uretici` alanı paket klasörünü gösterir. Paket tanımı en az şunları sağlar:

- motor ve proje yolu,
- sahne kataloğu,
- taslak derleme komutu,
- taslak/final render komutları,
- isteğe bağlı preflight, kit turu ve önbellek ayarları.

Kanal workflow'u tipik olarak `sceneplan → coderender → videoqc` ile biter. Kod üretici
kanalında senaryo tamamlandığı anda ve TTS başlamadan hemen önce katalog uygunluğu ayrıca
denetlenir; kit açığı pahalı ses/render aşamalarına taşınmaz.

## Katalog

Katalog modele yalnız isim listesi vermez. Her sahne için ne zaman seçileceğini, parametreleri, çapaları, olay zamanlarını, güvenli alanları ve çizilebilen nesne/mekanizmaları açıklar. Şema ile katalog aynı yetenekleri konuşmalıdır.

Yeni videoda eksik görülen şey senaryodan çıkarılmaz. Plan cevabı şu üst seviye alanı kullanır:

```json
{
  "sahneler": [],
  "kitIhtiyaclari": [
    {
      "birim": 12,
      "iddia": "Anlatımda aynen geçen somut iddia",
      "eksik": "Kitin dürüstçe gösteremediği mekanizma veya nesne",
      "onerilen": "Önce mevcut genel sahneyi/nesneyi genişleten çözüm",
      "kabul": ["Karede gözle doğrulanabilir ölçüt"]
    }
  ]
}
```

Liste boş değilse derleme ve render başlamaz. Operatör/ajan önce genel kabiliyeti ekler, katalog + şema + çizim + testleri beraber günceller ve `uretici_kontrol` çalıştırır. Sonra aynı senaryo yeniden planlanır.

## Üretici komutları

Derleyici taslak JSON ile ses zamanlamasını alır ve kesin plan üretir. Başarısızlıkta makine-okunur hata listesi döndürür. Render komutu plan, profil ve çıktı yolunu alır. Süreç son satırda `SONUC:{...}` biçiminde sonuç verebilir; yardımcının gerçek başarı ölçütü çıktı dosyası ve taramadır.

Taslak profil QC için düşük çözünürlük/fps kullanır. Final profil yayın çözünürlüğünü kullanır. Sahne bazlı önbellek anahtarı sahnenin gerçek girdilerinden türetilmelidir; değişmeyen sahne yeniden çizilmemelidir.

## Preflight ve tarama

Preflight final renderdan önce planın örnek karelerini üretir. Kanalın güvenli alanları ve denetim kuralları üretici paketinden gelir. Kritik bulgu renderı durdurur; uyarı raporda kalır.

Final video sesle birleştirilir ve otomatik taranır. Tarama raporu video yolu, ölçümler, kritik bulgular, uyarılar, şüpheli zamanlar ve kontak tabakalarını içerir.

## Kurulum kontrolü

MCP:

```text
uretici_kontrol(kare: true)
```

HTTP:

```text
POST /uretici/kanal/<kanal>/kontrol
```

Kontrol paket tanımını, FFmpeg'i, kataloğu, workflow adımlarını, örnek kabul/ret derlemesini ve istenirse gerçek örnek kareyi doğrular.
