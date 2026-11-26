import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {derle} from '../pilot-animasyon/araclar/plan-derle.mjs';
import {dogru, esit, grup, test} from './yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMA = JSON.parse(fs.readFileSync(path.join(KOK, 'pilot-animasyon/src/bina-kit/katalog.sema.json'), 'utf8'));
const VIDEO = fs.readFileSync(path.join(KOK, 'pilot-animasyon/src/bina-kit/BinaVideo.tsx'), 'utf8');
const UCBOYUT = fs.readFileSync(path.join(KOK, 'pilot-animasyon/src/bina-kit/aciklik-sistemi-3d.tsx'), 'utf8');
const kopya = (x) => JSON.parse(JSON.stringify(x));

const zaman = {sure: 38, birimler: [
	{bas: 0, bit: 7, metin: 'The shutters beside the window are too narrow.'},
	{bas: 7, bit: 15, metin: 'A working pair closes over the full opening.'},
	{bas: 15, bit: 23, metin: 'Louvers pass air and shed rain.'},
	{bas: 23, bit: 31, metin: 'Plastic fills a steel mold.'},
	{bas: 31, bit: 38, metin: 'That is the answer.'},
]};

const taslak = {baslik: 'Shutters', kalip: 'sokum', sahneler: [
	{birim: 0, tip: 'aciklikSistemi', rol: 'kahraman', p: {baslik: 'Can they close?', sistemler: [
		{etiket: 'DECORATIVE', panel: 'kalip', montaj: 'sabit', genislikOrani: 0.28},
		{etiket: 'WORKING', panel: 'lamelli', montaj: 'menteseli', genislikOrani: 0.5},
	], kapat: {t: 'b1'}}},
	{birim: 2, tip: 'aciklikSistemi', p: {mod: 'kesit', sistemler: [{panel: 'lamelli', lamelYon: 'dogru'}], hava: {t: 'b2'}, yagmur: {t: 'b2+1'}}},
	{birim: 3, tip: 'aciklikSistemi', p: {mod: 'uretim', sistemler: [{panel: 'kalip'}], kaliplama: {t: 'b3'}}},
	{birim: 4, tip: 'asBuilt', p: {cevap: 'Decorative shutters no longer close.'}},
]};

export default async function aciklikSistemiTestleri() {
	grup('genel cephe açıklığı sistemi');

	await test('şema hareketli panel, lamel, iç kapama ve etki kiplerini sunar', () => {
		const p = SEMA.tipler.aciklikSistemi.p;
		esit(p.mod.secenek, ['cephe', 'bina', 'kesit', 'uretim', 'etki']);
		dogru(p.sistemler.oge.alanlar.panel.secenek.includes('kalip'));
		dogru(p.sistemler.oge.alanlar.montaj.secenek.includes('menteseli'));
		dogru(Boolean(p.kapat && p.hava && p.yagmur && p.darbe && p.kaliplama));
		dogru(p.sistemler.oge.alanlar.icKapama.secenek.includes('kepenk') && Boolean(p.binalar && p.cepheEtiketleri));
		dogru(p.sistemler.oge.alanlar.ekler.oge.alanlar.tur.secenek.includes('firtinaPenceresi'));
	});

	await test('üretim eşlemesi SVG pafta yerine ortak 3D açıklık çekirdeğini kullanır', () => {
		dogru(/aciklikSistemi:\s*AciklikSistemi3D/.test(VIDEO));
		dogru(/Sahne3D/.test(UCBOYUT) && /KepenkKanadi3D/.test(UCBOYUT) && /KepenkliPencere3D/.test(UCBOYUT));
		dogru(/Math\.PI \* u/.test(UCBOYUT) && /-Math\.PI \* u/.test(UCBOYUT), 'iki kanat zıt yönde 3D menteşe yayı çizmelidir');
	});

	await test('A/B kapanma, lamel kesiti ve üretim aynı genel tip ile derlenir', () => {
		const r = derle(kopya(taslak), zaman, {});
		esit(r.hatalar.filter((h) => /aciklikSistemi/.test(h)), []);
	});

	await test('oran, panel türü ve sistem sayısı şemada sınırlandırılır', () => {
		const bozuk = kopya(taslak);
		bozuk.sahneler[0].p.sistemler[0].genislikOrani = 0.9;
		bozuk.sahneler[0].p.sistemler[0].panel = 'tek-kullanim';
		bozuk.sahneler[0].p.sistemler.push({panel: 'tahta'});
		const h = derle(bozuk, zaman, {}).hatalar.join('\n');
		dogru(/genislikOrani/.test(h) && /panel/.test(h) && /at most 2/.test(h), h);
	});
}
