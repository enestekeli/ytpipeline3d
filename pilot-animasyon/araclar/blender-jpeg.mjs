// JPEG doğrulaması iki katmanlı:
//  1) jpegBoyut / jpegYapi: başlık ve segment yapısı (SOI, DQT, SOF, DHT, SOS, veri, EOI) + gerçek piksel boyutu.
//     Ucuz, her karede çalışır; yanlış çözünürlüğü ve piksel verisi olmayan başlık kabuklarını reddeder.
//  2) jpegCozDogrula: gerçek çözme. Bir kare grubu TEK FFmpeg sürecinde çözülür (kare başına süreç yok);
//     aynı içerik (SHA-256) süreç içinde bir kez çözülür.
// Viewport önizlemesi, Eevee cache çıktısı, medya kopyası ve prova kareleri bunu kullanır (Faz 10D T11, 10D.2).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const ARITMETIK = new Set([0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

/** Segment yapısı. {genislik, yukseklik} ya da {hata}. Piksel verisi (SOS sonrası entropi verisi) zorunlu. */
export function jpegYapi(b) {
  if (!Buffer.isBuffer(b) || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return {hata: 'JPEG imzası yok'};
  if (b.at(-2) !== 0xff || b.at(-1) !== 0xd9) return {hata: 'JPEG bitişi (EOI) yok'};
  let i = 2, sof = null, dqt = false, dht = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return {hata: 'JPEG segmenti bozuk'};
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd8 || m === 0xd9) return {hata: sof ? 'JPEG tarama verisi yok' : 'JPEG SOF yok'};
    const L = b.readUInt16BE(i + 2);
    if (L < 2 || i + 2 + L > b.length) return {hata: 'JPEG segment uzunluğu bozuk'};
    if (SOF.has(m)) {
      if (sof) return {hata: 'JPEG birden fazla SOF'};
      if (L < 8) return {hata: 'JPEG SOF kısa'};
      const yukseklik = b.readUInt16BE(i + 5), genislik = b.readUInt16BE(i + 7), bilesen = b[i + 9];
      if (!genislik || !yukseklik || !bilesen || L !== 8 + 3 * bilesen) return {hata: 'JPEG SOF geçersiz'};
      sof = {m, genislik, yukseklik, bilesen};
    } else if (m === 0xdb) dqt = true;
    else if (m === 0xc4) dht = true;
    else if (m === 0xda) {
      if (!sof) return {hata: 'JPEG SOF yok'};
      const ns = b[i + 4];
      if (!ns || ns > sof.bilesen || L !== 6 + 2 * ns) return {hata: 'JPEG SOS geçersiz'};
      if (!dqt) return {hata: 'JPEG niceleme tablosu yok'};
      if (!dht && !ARITMETIK.has(sof.m)) return {hata: 'JPEG Huffman tablosu yok'};
      // Tarama başlığından sonra EOI'ye kadar entropi verisi olmalı (yalnız başlık kabuğu kabul edilmez).
      if (b.length - 2 - (i + 2 + L) < 2) return {hata: 'JPEG piksel verisi yok'};
      return {genislik: sof.genislik, yukseklik: sof.yukseklik};
    }
    i += 2 + L;
  }
  return {hata: sof ? 'JPEG tarama verisi yok' : 'JPEG SOF yok'};
}

/** Geriye uyumlu: Buffer → {genislik, yukseklik} ya da null. */
export function jpegBoyut(b) {
  const r = jpegYapi(b);
  return r.hata ? null : r;
}

/** Dosyayı okur; yapı bozuksa ya da boyut beklenenden farklıysa hata. Buffer döner (hash için). */
export async function jpegDogrula(yol, genislik, yukseklik, ad = yol) {
  const b = await fs.readFile(yol);
  const d = jpegYapi(b);
  if (d.hata) throw Error(`Blender JPEG geçersiz (${d.hata}): ${ad}`);
  if (d.genislik !== genislik || d.yukseklik !== yukseklik)
    throw Error(`Blender JPEG çözünürlüğü ${d.genislik}x${d.yukseklik}, beklenen ${genislik}x${yukseklik}: ${ad}`);
  return b;
}

const cozulen = new Set(); // süreç içi: başarıyla çözülmüş içeriklerin SHA-256'sı
const ffmpegYolu = () => process.env.FFMPEG || 'ffmpeg';

function calistir(exe, args, timeoutMs) {
  return new Promise((resolve) => {
    const p = spawn(exe, args, {windowsHide: true});
    let out = '', err = '';
    const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    p.on('error', (e) => { clearTimeout(t); resolve({kod: -1, out, err: e.message}); });
    p.on('close', (kod) => { clearTimeout(t); resolve({kod, out, err}); });
  });
}

/**
 * Gerçek çözme doğrulaması: dosyalar tek FFmpeg sürecinde (concat) çözülür; her dosya tam bir kare vermeli.
 * ogeler: [{yol, ad?, b?}] — b verilirse SHA-256 ondan hesaplanır (zaten okunmuş baytlar).
 */
export async function jpegCozDogrula(ogeler, {ffmpeg = ffmpegYolu(), timeoutMs = 5 * 60_000} = {}) {
  const bekleyen = [], grupHashleri = new Set();
  for (const o of ogeler) {
    const b = o.b || await fs.readFile(o.yol);
    const h = createHash('sha256').update(b).digest('hex');
    // Identical static frames have identical compressed bytes. Decode once per hash,
    // including duplicates within the same batch, without retaining JPEG buffers.
    if (!cozulen.has(h) && !grupHashleri.has(h)) {
      grupHashleri.add(h);
      bekleyen.push({yol:o.yol,ad:o.ad,h});
    }
  }
  if (!bekleyen.length) return;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-jpeg-coz-'));
  try {
    const liste = path.join(tmp, 'liste.txt');
    await fs.writeFile(liste, 'ffconcat version 1.0\n' + bekleyen.map((o) =>
      `file '${path.resolve(o.yol).replace(/\\/g, '/').replace(/'/g, "'\\''")}'\nduration 1`).join('\n') + '\n');
    const r = await calistir(ffmpeg, ['-hide_banner', '-v', 'error', '-xerror', '-f', 'concat', '-safe', '0', '-i', liste,
      '-map', '0:v:0', '-fps_mode', 'passthrough', '-f', 'framecrc', '-'], timeoutMs);
    const kare = r.out.split(/\r?\n/).filter((s) => s && !s.startsWith('#')).length;
    if (r.kod !== 0 || r.err.trim() || kare !== bekleyen.length) {
      const ad = bekleyen.map((o) => o.ad || path.basename(o.yol));
      throw Error(`Blender JPEG çözülemedi (${kare}/${bekleyen.length} kare): ${ad.length > 3 ? ad.slice(0, 3).join(', ') + '…' : ad.join(', ')}` +
        (r.err.trim() ? ' — ' + r.err.trim().split(/\r?\n/)[0].slice(0, 160) : ''));
    }
    for (const o of bekleyen) cozulen.add(o.h);
  } finally {
    await fs.rm(tmp, {recursive: true, force: true});
  }
}
/** Test yardımcısı: süreç içi çözülmüş içerik önbelleğini boşaltır. */
export const jpegCozOnbellekTemizle = () => cozulen.clear();
