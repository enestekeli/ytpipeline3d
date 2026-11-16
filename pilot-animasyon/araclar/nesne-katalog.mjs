#!/usr/bin/env node
/**
 * Nesne kütüphanesi → KATALOG.md'nin nesne tablosu (2026-11-16). Tablo elle yazılmaz: nesneler.json
 * tek kaynaktır, bu betik iki işaret arasındaki bloğu yeniden üretir.
 *   node araclar/nesne-katalog.mjs          blok güncel mi (değilse çıkış kodu 1)
 *   node araclar/nesne-katalog.mjs --yaz    bloğu KATALOG.md'ye yaz
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KATALOG_YOLU = path.join(KOK, 'src', 'bina-kit', 'KATALOG.md');
export const BAS = '<!-- NESNELER:BAS (araclar/nesne-katalog.mjs --yaz üretir; elle düzenleme) -->';
export const SON = '<!-- NESNELER:SON -->';

const YER = {zemin: 'floor (`arka` / `sol` / `sag` wall behind it, or `zemin`)', duvar: 'wall (`arka` / `sol` / `sag`)', tavan: 'ceiling (`tavan`)'};
const olcu = (k) => `${(k[1] - k[0]).toFixed(2)} × ${(k[3] - k[2]).toFixed(2)} × ${(k[5] - k[4]).toFixed(2)}`;

export function nesneBlogu(katalog) {
	const satir = Object.entries(katalog.nesneler).map(([ad, n]) => {
		const capa = Object.entries(n.capalar).map(([c, d], i) => `\`${c}\`${i === 0 ? ' (default)' : ''} ${d}`).join('; ');
		const durum = Object.entries(n.durumlar ?? {}).map(([d, s]) => `\`${d}\` ${s.aciklama ?? s.tur}`).join('; ') || '—';
		const y = n.yer === 'tavan' ? '' : `, default y ${n.varsayilanY}`;
		// GLTF nesnesinin lisans izi tabloda kalsın (video açıklamasındaki CC0 kaynak listesi buradan)
		const kaynak = n.kaynak ? ` — ${n.kaynak.lisans} model by ${n.kaynak.yazar}, <${n.kaynak.url}>` : '';
		return `| \`${ad}\` | ${n.aciklama}${kaynak} | ${YER[n.yer]}${y} | ${olcu(n.kutu)} | ${capa} | ${durum} |`;
	});
	return [
		BAS,
		'',
		'**Room objects** (`odaKesit.odalar[].nesneler[].nesne`). Size is width × height × depth in m (depth = out from the wall). An object\'s anchors are named `"<id>.<anchor>"`; `"<id>"` alone is its default anchor. The id is the object name unless you give `id` (needed only for a second object of the same kind in one room).',
		'',
		'| object | what it is | goes on | size m | anchors | state fields |',
		'|---|---|---|---|---|---|',
		...satir,
		'',
		SON,
	].join('\n');
}

export function katalogGuncelle(md, katalog) {
	// dosyanın kendi satır sonu: Windows çalışma kopyasında git CRLF açar (core.autocrlf), LF blok "eski" sayılıyordu
	const blok = nesneBlogu(katalog).replace(/\n/g, md.includes('\r\n') ? '\r\n' : '\n');
	const a = md.indexOf(BAS);
	const b = md.indexOf(SON);
	if (a < 0 || b < a) throw new Error(`KATALOG.md içinde ${BAS} … ${SON} işaretleri yok`);
	return md.slice(0, a) + blok + md.slice(b + SON.length);
}

const dogrudan = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (dogrudan) {
	const katalog = JSON.parse(fs.readFileSync(path.join(KOK, 'src', 'bina-kit', 'nesneler', 'nesneler.json'), 'utf8'));
	const md = fs.readFileSync(KATALOG_YOLU, 'utf8');
	const yeni = katalogGuncelle(md, katalog);
	if (process.argv.includes('--yaz')) {
		fs.writeFileSync(KATALOG_YOLU, yeni);
		console.log('KATALOG.md nesne tablosu yazıldı');
	} else if (yeni !== md) {
		console.log('KATALOG.md nesne tablosu eski: node araclar/nesne-katalog.mjs --yaz');
		process.exit(1);
	} else console.log('KATALOG.md nesne tablosu güncel');
}
