/**
 * Bina kiti — sahne tipleri D: TEMEL KESİTİ (2026-11-11).
 *
 * Zemin altını gösteren kesit: bodrum, döşeme (slab), sürünme boşluğu (crawl space), İngiliz şerit
 * temeli; don hattı, kil zemin, su seviyesi, derinlik ölçüsü. Bir sahnede 1–3 temel yan yana
 * (ABD–İngiltere kıyası, bodrum/sürünme/döşeme üçlüsü). Kesit yüzü z = 0, zemin yüzü y = 0.
 *
 * Binme kuralı: hiçbir yüzey komşusuyla aynı düzlemde değil. Toprak blokları temel duvarına 1 cm
 * boşlukla yaklaşır; ön yüzler z = 0'da yan yana (üst üste değil). Sahne3D'nin ızgaralı zemini
 * KAPALI: zemin yüzünü toprak bloğunun üstü çizer (ikisi y = 0'da çakışırdı).
 * Etiketler yapının ekran kutusunun DIŞINDA bir sütunda (KenarEtiketleri); kılavuz çizgi çapaya iner.
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Agac, CizimIlerleme, Kenarli, Kutu, Manken, Mobilya, doku} from '../noki/parcalar';
import {Delta, RevizyonBulutu} from './pafta';
import type {SahneBilesen} from './sahneler-a';
import {PAFTA, RENK, Sahne3D, TEKNIK, type V3, ara, useYazi, yumusat} from './temel';
import {izdus} from '../noki/kamera';
import {denetimAcik, etiketDenetimi, type CapaGorunurlukSonucu} from './denetim';
import {capaKadrajOpakligi, capaKadrajda} from './sahne-cekirdegi';

// ---------------------------------------------------------------- ortak: dış etiket sütunu
export type DisEtiketGirdi = {
	ax: number;
	ay: number;
	metin: string;
	op: number;
	yon?: 'sol' | 'sag' | 'ust' | 'alt';
	renk?: string;
	/** Çapa yatay bir çizginin üstünde (don hattı, su): kılavuz başka etiketi kesmesin diye çapa çizgi boyunca sütunun hemen yanına kayar. */
	kayar?: {x0: number; x1: number};
	/** Sütun genişliği bu metne göre (sırayla değişen etiketlerde en uzunu: sütun zıplamasın). */
	genMetin?: string;
	/** Sabit taraf içi sıra (0 = en üst). Verilirse kesişme araması yapılmaz: kamera kayarken satırlar yer değiştirmez. */
	sira?: number;
	/** Girdinin dizideki yeri (sahne içi eşleme için). */
	no?: number;
	/** Satır yüksekliği içerik kutusuna oran olarak sabit (0 = kutu üstü, 1 = altı): kamera kayarken satır
	 *  çizgi eşiğinden atlamaz, içerikle birlikte ölçeklenir. */
	sabitY?: number;
	/** Çapa bir evin içindeyse kılavuz önce yatay çıkar: evin sol/sağ dış yüzünün hemen dışındaki nokta (ekran).
	 *  Kılavuz çapadan bu noktaya yatay, sonra etiket satırına gider (oda içinden çapraz geçip eşyaları kesmez). */
	cikisSol?: {x: number; y: number};
	cikisSag?: {x: number; y: number};
	/** Seçilen tarafın çıkışı (yerleşim doldurur). */
	cikis?: {x: number; y: number};
	/** Ortak çekirdeğin denetim için sakladığı, kadraj solması uygulanmamış opaklık. */
	hamOp?: number;
	/** Sahne3D ışın denetimindeki çapa kimliği ve o karedeki sonucu. */
	capaId?: string;
	capaGorunur?: boolean;
};
type Kutu2 = {x0: number; x1: number; y0: number; y1: number};

/** Etiketleri içerik kutusunun solunda/sağında iki sütuna dizer (çapanın hangi yarıda olduğuna göre),
 *  satırlar en az 62 px aralıklı; sütun kadraj içinde kalır. Kılavuz çizgi çapadan sütuna. */
export type EtiketYeri = {e: DisEtiketGirdi; x: number; y: number; yon: 'sol' | 'sag' | 'ust' | 'alt'};
// etiket yazısı 36 px (2026-11-13: 28 px telefonda okunmuyordu)
export const ETIKET_BOY = 36;
/** Sol üst antet şeridi (pafta kimliği; preflight güvenli alanı x < 0,32·1920, y < 0,12·1080). Etiket kutusu buraya girmez. */
export const ANTET = {x1: 615, y1: 130};
export const kenarYerlesim = (etiketler: DisEtiketGirdi[], kutu: Kutu2, boy = ETIKET_BOY, ustPay = 0, altY?: number, yasakY: number[] = [], engeller: Kutu2[] = []): EtiketYeri[] => {
	const orta = (kutu.x0 + kutu.x1) / 2;
	const yer: {e: DisEtiketGirdi; x: number; y: number; yon: 'sol' | 'sag' | 'ust' | 'alt'}[] = [];
	const genis = (m: string, renk?: string) => m.length * boy * 0.55 + 28 + (renk ? boy * 0.9 : 0); // kutunun yaklaşık genişliği (px)
	// yönü verilmemiş etiketler çapanın yarısına göre; bir taraf ötekinden 2+ fazlaysa merkeze en yakın
	// otomatik etiket karşı tarafa geçer (bir sütun kalabalıkken öteki boş kalmasın)
	const otoYon = new Map<DisEtiketGirdi, 'sol' | 'sag'>();
	for (const e of etiketler) if (!e.yon) otoYon.set(e, e.ax < orta ? 'sol' : 'sag');
	const say = (y: string) => etiketler.filter((e) => (e.yon ?? otoYon.get(e)) === y).length;
	for (let g = 0; g < etiketler.length; g++) {
		const fark = say('sol') - say('sag');
		if (Math.abs(fark) < 2) break;
		const kaynak = fark > 0 ? 'sol' : 'sag';
		// yalnız çapası ortadaki yarıda olan etiket karşıya geçer (kenardaki çapadan karşı sütuna kılavuz bütün çizimi keserdi)
		const aday = [...otoYon.entries()].filter(([e, y]) => y === kaynak && Math.abs(e.ax - orta) < (kutu.x1 - kutu.x0) * 0.25).sort((a, b) => (kaynak === 'sol' ? b[0].ax - a[0].ax : a[0].ax - b[0].ax))[0];
		if (!aday) break;
		otoYon.set(aday[0], kaynak === 'sol' ? 'sag' : 'sol');
	}
	const taraf = (e: DisEtiketGirdi) => e.yon ?? otoYon.get(e) ?? 'sag';
	// üst sıra: içeriğin üstünde, çapanın tam üzerinde (orta kolonun etiketi komşu kolonun üstünden geçmesin)
	const ust = etiketler.filter((e) => taraf(e) === 'ust').sort((a, b) => a.ax - b.ax);
	let sonX = -1e9;
	for (const e of ust) {
		const x = Math.max(e.ax, sonX + 420);
		sonX = x;
		// üst etiket antetin altında kalırsa (kutusunun solu antet genişliğinde) antetin altına iner
		const ustEn = x - genis(e.genMetin ?? e.metin, e.renk) / 2 < ANTET.x1 ? ANTET.y1 + boy * 0.85 + 8 : 130;
		yer.push({e, x, y: Math.max(ustEn, kutu.y0 - 46 - ustPay), yon: 'ust'});
	}
	// alt sıra: içeriğin (toprak bloğunun) altında; kılavuz yukarı, yalnız arka plandan geçer
	const alt = etiketler.filter((e) => taraf(e) === 'alt').sort((a, b) => a.ax - b.ax);
	sonX = -1e9;
	for (const e of alt) {
		const c = e.cikisSag ?? e.cikisSol;
		const x = Math.max(c ? c.x : e.ax, sonX + 420);
		sonX = x;
		yer.push({e: c ? {...e, cikis: c} : e, x, y: Math.min(800, (altY ?? kutu.y1) + 48), yon: 'alt'});
	}
	for (const yon of ['sol', 'sag'] as const) {
		const grup = etiketler.filter((e) => taraf(e) === yon).sort((a, b) => a.ay - b.ay);
		// sütun kadrajda kalır: en geniş etiket sığacak kadar içeri
		const enGenis = Math.max(0, ...grup.map((e) => genis(e.genMetin ?? e.metin, e.renk)));
		const x = yon === 'sol' ? Math.max(64 + enGenis, kutu.x0 - 60) : Math.min(1856 - enGenis, kutu.x1 + 60);
		// satırlar çapa yüksekliğinde, en az 62 px aralıklı; alt sınırı (altyazı bandı) aşan grup bütün
		// olarak yukarı kayar (tek tek sıkıştırılınca alttaki satırlar üst üste biniyordu)
		const ys: number[] = [];
		// ilk satır: sol sütun antet şeridinin altından başlar (150'de kutunun üstü 119 px'e, antede biniyordu)
		const ilkY = yon === 'sol' ? Math.max(150, Math.ceil(ANTET.y1 + boy * 0.85 + 8)) : 150;
		let son = ilkY - 62;
		// engeller (ağaç, insan): satır kutusu bunlara binmez — nesne yerinde kalır, etiket yol verir
		const xa = yon === 'sol' ? x - 24 - enGenis : x;
		const xb = yon === 'sol' ? x : x + 24 + enGenis;
		const engelde = (yy: number) => engeller.find((o) => xa < o.x1 && xb > o.x0 && yy - boy * 0.85 < o.y1 + 4 && yy + boy * 0.45 + 6 > o.y0 - 4);
		for (const e of grup) {
			let y = Math.max(e.ay, son + 62);
			// yatay çizgilerin (don hattı, su seviyesi) üstüne oturmaz: çizginin hemen altına iner
			// kutu y−0,85·boy … y+0,45·boy+6 arası; çizgiye 8 px'ten fazla yaklaşırsa çizginin altına iner
			for (const k of yasakY) if (y - boy * 0.85 < k + 8 && y + boy * 0.45 + 6 > k - 8) y = k + boy * 0.85 + 9;
			for (let t = 0; t < 4; t++) {
				const ob = engelde(y);
				if (!ob) break;
				y = ob.y1 + boy * 0.85 + 8;
			}
			ys.push(y);
			son = y;
		}
		const tasma = ys.length ? Math.max(0, ys[ys.length - 1] - 800) : 0;
		// yukarı kaydırma çizgi kaçınmasını bozabilir: son konumda çizgiye değen satır çizginin ÜSTÜNE alınır,
		// üstündeki satırlar 62 px aralığı koruyacak kadar yukarı itilir
		const sonY = ys.map((y, k) => Math.max(ilkY + k * 62, y - tasma));
		for (let k = sonY.length - 1; k >= 0; k--) {
			for (const c of yasakY) if (sonY[k] - boy * 0.85 < c + 10 && sonY[k] + boy * 0.45 + 6 > c - 10) sonY[k] = c - boy * 0.45 - 20;
			if (k < sonY.length - 1 && sonY[k] > sonY[k + 1] - 62) sonY[k] = sonY[k + 1] - 62;
		}
		// yukarı kaydırma bir satırı yeniden engelin üstüne getirdiyse satır engelin ÜSTÜNE alınır
		if (engeller.length)
			for (let k = sonY.length - 1; k >= 0; k--) {
				for (let t = 0; t < 4; t++) {
					const ob = engelde(sonY[k]);
					if (!ob) break;
					sonY[k] = ob.y0 - boy * 0.45 - 12;
				}
				if (k < sonY.length - 1 && sonY[k] > sonY[k + 1] - 62) sonY[k] = sonY[k + 1] - 62;
			}
		// satır yerleri sabit; etiketler bu yerlere kılavuzlar en az kesişecek sırayla dağıtılır (≤6 etikette tam arama)
		const capaX = (e: DisEtiketGirdi) => (e.kayar ? (yon === 'sol' ? Math.min(e.kayar.x1, Math.max(e.kayar.x0, x + 40)) : Math.max(e.kayar.x0, Math.min(e.kayar.x1, x - 40))) : e.ax);
		const kesisir = (a: [number, number, number, number], b: [number, number, number, number]) => {
			const yon3 = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
			const [x1, y1, x2, y2] = a;
			const [x3, y3, x4, y4] = b;
			return yon3(x1, y1, x2, y2, x3, y3) * yon3(x1, y1, x2, y2, x4, y4) < 0 && yon3(x3, y3, x4, y4, x1, y1) * yon3(x3, y3, x4, y4, x2, y2) < 0;
		};
		if (grup.length > 1 && grup.every((e) => e.sira !== undefined)) {
			const yeni = [...grup].sort((a, b) => a.sira! - b.sira!);
			grup.splice(0, grup.length, ...yeni);
		} else if (grup.length > 1 && grup.length <= 6) {
			const idx = grup.map((_, k) => k);
			let enIyi = idx.slice();
			let enIyiPuan = Infinity;
			const dene = (dizi: number[], kalan: number[]) => {
				if (!kalan.length) {
					const seg = dizi.map((g, k) => [capaX(grup[g]), grup[g].ay, x, sonY[k]] as [number, number, number, number]);
					// kırık kılavuz: çapa → çıkış (yatay) → satır
					const kirik = dizi.map((g, k) => {
						const e = grup[g];
						const c = yon === 'sol' ? e.cikisSol : e.cikisSag;
						return c ? [[capaX(e), e.ay, c.x, c.y], [c.x, c.y, x, sonY[k]]] : [[capaX(e), e.ay, x, sonY[k]]];
					}) as [number, number, number, number][][];
					let puan = 0;
					for (let a = 0; a < kirik.length; a++) for (let b = a + 1; b < kirik.length; b++) if (kirik[a].some((p1) => kirik[b].some((p2) => kesisir(p1, p2)))) puan += 1000;
					// bir kılavuz başka bir etiketin çapa noktasının 8 px yakınından geçmesin (iki çizgi o noktada birleşmiş görünür)
					const yakin = (q: number[], px: number, py: number) => {
						const dx = q[2] - q[0];
						const dy = q[3] - q[1];
						const t = Math.max(0, Math.min(1, ((px - q[0]) * dx + (py - q[1]) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
						return Math.hypot(q[0] + t * dx - px, q[1] + t * dy - py) < 8;
					};
					for (let a = 0; a < seg.length; a++) for (let b = 0; b < seg.length; b++) if (a !== b && kirik[a].some((q) => yakin(q, seg[b][0], seg[b][1]))) puan += 400;
					seg.forEach((q, k) => (puan += Math.abs(q[3] - grup[dizi[k]].ay) * 0.01));
					if (puan < enIyiPuan) {
						enIyiPuan = puan;
						enIyi = dizi.slice();
					}
					return;
				}
				for (const g of kalan) dene([...dizi, g], kalan.filter((q) => q !== g));
			};
			dene([], idx);
			const yeni = enIyi.map((g) => grup[g]);
			grup.splice(0, grup.length, ...yeni);
		}
		// sabit satırlar: son kadrajda hesaplanmış oranlar (karede karede yeniden hesaplanınca satırlar zıplıyordu)
		if (grup.length && grup.every((e) => e.sabitY !== undefined)) {
			const h = kutu.y1 - kutu.y0;
			grup.forEach((e, k) => (sonY[k] = kutu.y0 + e.sabitY! * h));
			// kamera yakınken alttaki satırlar 800 sınırına, üsttekiler 150'ye sıkışıp üst üste düşüyordu
			for (let k = 1; k < sonY.length; k++) sonY[k] = Math.max(sonY[k], sonY[k - 1] + 62);
			const tas2 = sonY.length ? Math.max(0, sonY[sonY.length - 1] - 800) : 0;
			for (let k = 0; k < sonY.length; k++) sonY[k] -= tas2;
			for (let k = 0; k < sonY.length; k++) sonY[k] = Math.max(sonY[k], ilkY + k * 62);
		}
		grup.forEach((e, k) => {
			// kayan çapa: çizginin sütuna en yakın noktası (sütunun 40 px içi), çizgi sınırları içinde
			const ax = e.kayar ? (yon === 'sol' ? Math.min(e.kayar.x1, Math.max(e.kayar.x0, x + 40)) : Math.max(e.kayar.x0, Math.min(e.kayar.x1, x - 40))) : e.ax;
			const cikis = yon === 'sol' ? e.cikisSol : e.cikisSag;
			yer.push({e: {...e, ax, cikis}, x, y: sonY[k], yon});
		});
	}
	return yer;
};

export const KenarEtiketleri: React.FC<{etiketler: DisEtiketGirdi[]; kutu: Kutu2; boy?: number; ustPay?: number; altY?: number; yasakY?: number[]}> = ({etiketler, kutu, boy = ETIKET_BOY, ustPay = 0, altY, yasakY = []}) => {
	const yazi = useYazi();
	const gorunenEtiketler = etiketler.map((e) => ({...e, hamOp: e.op, op: e.op * capaKadrajOpakligi(e.ax, e.ay) * (e.capaGorunur === false ? 0 : 1)}));
	const yer = kenarYerlesim(gorunenEtiketler, kutu, boy, ustPay, altY, yasakY);
	// denetim: etiket kutusu (yaklaşık) + kılavuz çizgisi
	const gen = (m: string, renk?: string) => m.length * boy * 0.55 + 28 + (renk ? boy * 0.9 : 0);
	etiketDenetimi(
		yer.map(({e, x, y, yon}) => {
			const w = gen(e.metin, e.renk);
			const h = boy * 1.3 + 6;
			const ortak = {op: e.op, hamOp: e.hamOp ?? e.op, capaKadrajda: capaKadrajda(e.ax, e.ay), capaId: e.capaId};
			if (yon === 'ust' || yon === 'alt') return {metin: e.metin, x0: x - w / 2, y0: y - boy * 0.85, x1: x + w / 2, y1: y - boy * 0.85 + h, kilavuz: [e.ax, e.ay, x, yon === 'ust' ? y + 22 : y - boy * 0.9], ...ortak};
			const uc = yon === 'sag' ? x + 18 : x - 18;
			const x0 = yon === 'sag' ? uc + 6 : uc - 6 - w;
			return {metin: e.metin, x0, y0: y - boy * 0.85, x1: x0 + w, y1: y - boy * 0.85 + h, kilavuz: e.cikis ? [e.ax, e.ay, e.cikis.x, e.cikis.y, x, y, uc, y] : [e.ax, e.ay, x, y, uc, y], ...ortak};
		}),
	);
	return (
		<>
			{yer.map(({e, x, y, yon}, i) => {
				if (yon === 'ust' || yon === 'alt') {
					return (
						<React.Fragment key={i}>
							<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: e.op}}>
								<polyline points={e.cikis ? `${e.ax},${e.ay} ${e.cikis.x},${e.cikis.y} ${x},${yon === 'ust' ? y + 22 : y - boy * 0.9}` : `${e.ax},${e.ay} ${x},${yon === 'ust' ? y + 22 : y - boy * 0.9}`} fill="none" stroke={RENK.yazi} strokeWidth={1.6} />
								<circle cx={e.ax} cy={e.ay} r={4} fill={RENK.yazi} />
							</svg>
							<div style={{position: 'absolute', left: x - 300, width: 600, top: y - boy * 0.85, textAlign: 'center', opacity: e.op, whiteSpace: 'nowrap'}}>
								<span style={{fontFamily: yazi, fontWeight: 600, fontSize: boy, lineHeight: `${boy * 1.3}px`, color: RENK.yazi, padding: '3px 11px', background: 'rgba(250,249,246,0.95)'}}>{e.metin}</span>
							</div>
						</React.Fragment>
					);
				}
				const uc = yon === 'sag' ? x + 18 : x - 18;
				return (
					<React.Fragment key={i}>
						<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: e.op}}>
							<polyline points={e.cikis ? `${e.ax},${e.ay} ${e.cikis.x},${e.cikis.y} ${x},${y} ${uc},${y}` : `${e.ax},${e.ay} ${x},${y} ${uc},${y}`} fill="none" stroke={RENK.yazi} strokeWidth={1.6} />
							<circle cx={e.ax} cy={e.ay} r={4} fill={RENK.yazi} />
						</svg>
						<div
							style={{
								position: 'absolute',
								left: yon === 'sag' ? uc + 6 : undefined,
								right: yon === 'sol' ? 1920 - uc + 6 : undefined,
								maxWidth: yon === 'sag' ? 1900 - uc : uc - 20,
								top: y - boy * 0.85,
								fontFamily: yazi,
								fontWeight: 600,
								fontSize: boy,
								lineHeight: `${boy * 1.3}px`,
								color: RENK.yazi,
								opacity: e.op,
								whiteSpace: 'nowrap',
								padding: '3px 11px',
								background: 'rgba(250,249,246,0.95)',
							}}
						>
							{e.renk ? <span style={{display: 'inline-block', width: boy * 0.6, height: boy * 0.6, background: e.renk, marginRight: boy * 0.3, verticalAlign: '-2px'}} /> : null}
							{e.metin}
						</div>
					</React.Fragment>
				);
			})}
		</>
	);
};

// ---------------------------------------------------------------- dokular
const tuval = (w: number, h: number, ciz: (g: CanvasRenderingContext2D) => void) => {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	ciz(c.getContext('2d')!);
	const t = new THREE.CanvasTexture(c);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
};
/** Toprak: taban rengi + seyrek nokta/çizgi (kesit taraması). */
const toprakDoku = (kil: boolean) =>
	tuval(256, 256, (g) => {
		g.fillStyle = kil ? '#c9a27e' : '#d8c8aa';
		g.fillRect(0, 0, 256, 256);
		g.fillStyle = kil ? 'rgba(90,55,30,0.30)' : 'rgba(80,65,45,0.28)';
		let s = kil ? 7 : 3;
		for (let i = 0; i < 160; i++) {
			s = (s * 9301 + 49297) % 233280;
			const x = (s / 233280) * 256;
			s = (s * 9301 + 49297) % 233280;
			const y = (s / 233280) * 256;
			g.beginPath();
			g.arc(x, y, kil ? 1.4 : 1.8, 0, Math.PI * 2);
			g.fill();
		}
		if (kil) {
			g.strokeStyle = 'rgba(90,55,30,0.22)';
			g.lineWidth = 1.5;
			for (let y = 18; y < 256; y += 36) {
				g.beginPath();
				g.moveTo(0, y);
				g.bezierCurveTo(80, y - 8, 170, y + 8, 256, y);
				g.stroke();
			}
		}
	});
/** Kaya: gri, düzensiz çatlaklı taş kesiti. */
const kayaDoku = () =>
	tuval(256, 256, (g) => {
		g.fillStyle = '#a7a39b';
		g.fillRect(0, 0, 256, 256);
		let s = 23;
		const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
		g.strokeStyle = 'rgba(60,56,50,0.45)';
		g.lineWidth = 2;
		for (let i = 0; i < 26; i++) {
			const x = r() * 256;
			const y = r() * 256;
			g.beginPath();
			g.moveTo(x, y);
			g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 40);
			g.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 60);
			g.stroke();
		}
		g.fillStyle = 'rgba(255,255,255,0.18)';
		for (let i = 0; i < 40; i++) g.fillRect(r() * 256, r() * 256, 6, 4);
	});
/** Beton: açık gri, ince agrega noktaları. */
const betonDoku = () =>
	tuval(128, 128, (g) => {
		g.fillStyle = '#d7d5d0';
		g.fillRect(0, 0, 128, 128);
		g.fillStyle = 'rgba(70,70,70,0.18)';
		let s = 11;
		for (let i = 0; i < 70; i++) {
			s = (s * 9301 + 49297) % 233280;
			const x = (s / 233280) * 128;
			s = (s * 9301 + 49297) % 233280;
			g.fillRect(x, (s / 233280) * 128, 2, 2);
		}
	});

// ---------------------------------------------------------------- tip ve ölçüler
export type TemelTip = 'bodrum' | 'doseme' | 'surunme' | 'serit';
export type TemelKolon = {
	tip: TemelTip;
	/** Temel tabanının zemin yüzünden derinliği (m). */
	derinlik?: number;
	/** Kolon başlığı (kolonun altında, kesitin içinde değil). */
	baslik?: string;
	/** Zemin: kum/toprak (varsayılan) ya da kil. */
	kil?: boolean;
	/** Temel kayaya oturur: temel altı (bu evin altı) kaya katmanı. */
	kaya?: boolean;
	/** Bodrum merdiveni (yalnız bodrum). */
	merdiven?: boolean;
	/** Ev: tuğla (İngiliz) ya da ahşap kaplama (Amerikan). */
	tugla?: boolean;
	/** Zemin üstü kat sayısı (1 ya da 2). */
	kat?: number;
	/** Kolonun belirme anı (sahne içi sn). */
	t?: number;
	/** Bu kolonun kendi don derinliği (m): yalnız bu evin altında kesikli kırmızı çizgi (kolonlar farklı iklimdeyse). */
	don?: number;
	/** Kolon don çizgisinin belirme anı (verilmezse kolonla birlikte). */
	donT?: number;
	/** Kömür kileri (yalnız bodrum): sol duvarda kömür kapağı + oluk + kömür yığını; kanepe/lamba yok, kiler duvarı tuğla. */
	komur?: boolean;
	/** Karlı çatı (dış açılışta kış). */
	kar?: boolean;
	/** Trench fill (İngiliz): duvar altındaki dar hendek zemine kadar dolu betonla doldurulur (yalnız serit). */
	dolgu?: boolean;
	/** Donmaya karşı korumalı sığ temel: temel yüzünde dikey + zeminde yatay yalıtım levhaları (doseme/serit). */
	yalitim?: boolean;
	/** Bitişik sıra ev (İngiliz terraced): iki yanda bitişik komşu duvarlar, önde kaldırım; ağaç/insan bu evin yanına konmaz. */
	sira?: boolean;
};

/** Sıra evin yanlarındaki bitişik komşu parçasının genişliği (m): komşu kolona ve onun saçağına değmez. */
const siraGen = (kolonlar: TemelKolon[], i: number, yon: -1 | 1) => {
	if (!kolonlar[i]?.sira) return 0;
	const j = i + yon;
	if (j < 0 || j >= kolonlar.length) return 2.4;
	// iki sıra ev yan yana: aradaki boşluğu yarı yarıya paylaşır (ortada 2 cm aralık); komşu müstakilse saçağından uzak durur
	return kolonlar[j].sira ? (ARA - 0.02) / 2 - 0.01 : Math.max(0, ARA - 0.8);
};
export type TemelKesitP = {
	/** Zengin görünüm (deneme): üst toprak bandı, donan zemin taraması, çimen, ağaç, ölçek insanı, eşyalar. */
	zengin?: boolean | 'bilgi' | 'tam';
	// varsayılan 'tam' (2026-11-12, kullanıcı: eşyalar kalsın, çakışma yer seçimiyle çözülsün)
	kolonlar: TemelKolon[];
	/** Don hattı: zemin yüzünden derinlik (m) ve etiket. Bütün kesit boyunca kesikli çizgi. */
	donHatti?: {derinlik: number; etiket?: string; t?: number};
	/** Su seviyesi (m, zemin yüzünden). */
	su?: {derinlik: number; etiket?: string; t?: number};
	/** Derinlik ölçüsü: hangi kolonun temel derinliği (0'dan), yazı. */
	olcu?: {kolon?: number; metin: string; t?: number; hedef?: 'temel' | 'don-hatti'};
	/** Etiketler: kolon numarası (0'dan) + çapa adı. */
	/** isaret: çapanın çevresine revizyon bulutu + delta numarası (anlatım "bulut/üçgen" dediğinde). */
	/** bitis: etiket bu anda söner (yakın planda işi biten etiket yeni vurguya karışmasın). */
	etiketler?: {t: number; kolon?: number; n: TemelCapa; metin: string; isaret?: boolean; bitis?: number}[];
	/** Kamera yakın planları (soğuk açılış): t anında kamera kolonun çapasına bakar; olcek = tam kadraj uzaklığına
	 *  oran (0,15–1); dy = bakış noktasını yukarı kaydır (m); n 'genel' = o an görünen evlerin tam kadrajı.
	 *  Son anahtardan sonra olağan kadraj (yeni kolon gelince genişleme) sürer. */
	/** goz: kamera yüksekliği (m, mutlak) — göz hizası dış çekim için (1,5–1,8 m). */
	yakin?: {t: number; kolon?: number; n?: TemelCapa | 'genel'; olcek?: number; dy?: number; dx?: number; goz?: number}[];
	/** Dışarıdan açılış: acilis anına kadar ev KAPALI görünür (ön cephe, pencereler, önde bahçe/kar);
	 *  acilis'te cephe ve ön bahçe 1,2 sn'de saydamlaşır, kesit açılır (referans kanalın "röntgen" anı). */
	dis?: {acilis: number; kar?: boolean};
	/** Yaygın cevap: üstte ortada yazı (sahnenin üstünde, kart değil); iptal anında üstü kırmızı çizilir. */
	cevap?: {t: number; metin: string; iptal?: number; bitis?: number};
	/** Bodrum dikişi vurgusu: döşemenin duvara değdiği çizgi odanın çevresinde kırmızı çizilerek gelir. */
	dikisVurgu?: {t: number; kolon?: number};
};
export type TemelCapa = 'dikis' | 'temel' | 'duvar' | 'doseme' | 'oda' | 'bosluk' | 'havalandirma' | 'zemin' | 'don-hatti' | 'ev' | 'merdiven' | 'pencere' | 'komur' | 'kapak' | 'oluk' | 'taban';
export const TEMEL_CAPALARI: TemelCapa[] = ['dikis', 'temel', 'duvar', 'doseme', 'oda', 'bosluk', 'havalandirma', 'zemin', 'don-hatti', 'ev', 'merdiven', 'pencere', 'komur', 'kapak', 'oluk', 'taban'];

const W = 5.6; // ev genişliği (dış yüzden dış yüze)
const ARA = 2.6; // kolonlar arası toprak
const L = 4.2; // kesit derinliği (z)
const DUVAR_H = 2.6; // zemin kat duvar yüksekliği
const VARSAYILAN_DERINLIK: Record<TemelTip, number> = {bodrum: 2.6, doseme: 0.45, surunme: 1.07, serit: 0.45};

type Olcu = {x0: number; x1: number; D: number; zeminUst: number; katUst: number; wt: number; fw: number; ustH: number};
/** Kolonun dikey ölçüleri: temel tabanı -D, zemin kat döşemesinin üstü katUst. */
const olcu = (k: TemelKolon, cx: number): Olcu => {
	const D = Math.max(0.3, k.derinlik ?? VARSAYILAN_DERINLIK[k.tip]);
	const katUst = k.tip === 'bodrum' ? 0.45 : k.tip === 'surunme' ? 0.75 : k.tip === 'serit' ? 0.3 : 0.14;
	return {x0: cx - W / 2, x1: cx + W / 2, D, zeminUst: 0, katUst, wt: k.tip === 'serit' ? 0.3 : 0.25, fw: 0.7, ustH: DUVAR_H * (k.kat === 2 ? 2 : 1)};
};

/** Kolonun çapa noktaları (sahne koordinatı, kesit yüzünün 2 cm önünde). */
const capalar = (k: TemelKolon, o: Olcu): Record<TemelCapa, V3> => {
	const z = 0.02;
	const ic = o.x0 + o.wt; // iç yüz
	const odaTaban = -o.D + 0.4;
	return {
		dikis: [ic + 0.02, k.tip === 'bodrum' ? odaTaban : o.katUst, z],
		temel: [o.x0 + o.wt / 2, -o.D + 0.08, z],
		// sığ temelde duvar çapası zemin hizasının hemen altında (temel çapasıyla aynı noktaya düşüyordu)
		duvar: [o.x0 + o.wt / 2, k.tip === 'bodrum' || o.D >= 1.0 ? -o.D / 2 : -0.06, z],
		doseme: [(o.x0 + o.x1) / 2 + 0.8, o.katUst - 0.06, z],
		// bodrumda oda çapası merdivenin sağında ve eşyaların (kanepe, lamba) üstünde: yatay kılavuz eşyaya değmez
		oda: [(o.x0 + o.x1) / 2 + (k.tip === 'bodrum' ? 0.6 : 0), k.tip === 'bodrum' ? Math.min(odaTaban + 1.85, o.katUst - 0.45) : o.katUst + DUVAR_H / 2 + 0.35, z],
		bosluk: [(o.x0 + o.x1) / 2, k.tip === 'surunme' ? (o.katUst - 0.15 - 0.15) / 2 : o.katUst / 2, z],
		havalandirma: [o.x1 - o.wt / 2, k.tip === 'surunme' ? 0.32 : o.katUst - 0.1, z],
		zemin: [o.x1 + 0.9, 0, z],
		'don-hatti': [o.x0 - 0.9, 0, z], // y sahnede donHatti'ndan alınır
		ev: [(o.x0 + o.x1) / 2, o.katUst + o.ustH + 0.9, z],
		// en alt basamak ("the bottom step"), merdivenin derinliğinde
		merdiven: k.tip === 'bodrum' ? [ic + 0.25 + 8 * 0.26 + 0.14, odaTaban + 0.5 * ((o.katUst - 0.15 - odaTaban) / 9), -L + 0.75] : [o.x0 + o.wt + 1.0, o.katUst, z],
		// dış cephedeki bodrum penceresi (zemin hizasında); bodrum yoksa zemin kat penceresi
		pencere: k.tip === 'bodrum' ? [(o.x0 + o.x1) / 2 + 1.35, 0.24, 0.1] : [(o.x0 + o.x1) / 2 + 1.35, o.katUst + 1.4, 0.1],
		// kömür kileri (komur: true): yığının tepesi, kaldırımdaki kapak, oluğun ortası (z: kilerin önündeki yığın hizası)
		komur: [ic + 1.25, odaTaban + 0.01 + 0.4, k.sira ? -0.7 : -L + 2.15],
		// sıra evde kapak komşunun önündeki kaldırımda (evin açık kesitinin önüne düşünce içeride gibi görünüyordu)
		kapak: k.sira ? [o.x0 - 0.55, 0.1, 0.55] : [o.x0 - 0.5, 0.1, -L + 2.15],
		// bodrum döşemesinin üstü (ortada; merdivenle kanepenin arası) — bodrum yoksa zemin kat döşemesi
		taban: k.tip === 'bodrum' ? [(o.x0 + o.x1) / 2 - 0.1, odaTaban + 0.01, z] : [(o.x0 + o.x1) / 2 - 0.1, o.katUst, z],
		oluk: [ic + 0.6, (o.katUst - 0.65 + odaTaban + 0.61) / 2, k.sira ? -0.7 : -L + 2.15],
	};
};

// ---------------------------------------------------------------- 3D parçalar
/** x0..x1, y0..y1, z0..z1 kutusu. */
const K: React.FC<{a: [number, number, number, number, number, number]; renk?: string; map?: THREE.Texture | null; cizgi?: number; golge?: boolean; opak?: number; parla?: string; denetim?: import('./denetim').DenetimVeri}> = ({a, renk, map, cizgi = 0.45, golge = true, opak, parla, denetim}) => {
	const [x0, x1, y0, y1, z0, z1] = a;
	if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return null;
	return <Kutu b={[x1 - x0, y1 - y0, z1 - z0]} k={[(x0 + x1) / 2, y0, (z0 + z1) / 2]} renk={renk} map={map} cizgi={cizgi} golgeAt={golge} opak={opak} parla={parla} denetim={denetim} />;
};

/** Dış açılıştaki komşu ev: sade kutu ev (düz çatı + kar), cephe z = zOn; saydamlaşabilir. */
const KomsuEv: React.FC<{x: number; zOn: number; h: number; u: number; kar: boolean}> = ({x, zOn, h, u, kar}) => {
	const y0 = 0.075;
	const z0 = zOn - 5.6;
	const pen = (px: number, py: number, key: string) => (
		<React.Fragment key={key}>
			<K a={[px - 0.6, px + 0.6, py, py + 0.95, zOn + 0.005, zOn + 0.03]} renk="#f0d3a2" parla="#5a3c18" cizgi={0.5} golge={false} opak={u} />
		</React.Fragment>
	);
	return (
		<group>
			<K a={[x - 2.6, x + 2.6, y0, y0 + h, z0, zOn]} renk="#ece9e3" cizgi={0.45} golge={false} opak={u} />
			<K a={[x - 2.72, x + 2.72, y0 + h + 0.005, y0 + h + 0.2, z0 - 0.12, zOn + 0.12]} renk={kar ? '#f7f8f6' : '#cfcac2'} cizgi={0.45} golge={false} opak={u} />
			{pen(x - 1.3, y0 + 0.9, 'a')}
			{pen(x + 1.3, y0 + 0.9, 'b')}
			{h > 4 ? pen(x - 1.3, y0 + 3.4, 'c') : null}
			{h > 4 ? pen(x + 1.3, y0 + 3.4, 'd') : null}
		</group>
	);
};

/** Bitişik sıra evin komşu parçaları: tuğla kütle (yalnız zemin üstü, çimenin 5 mm üstünden), arduvaz başlık, ön pencereler;
 *  önde kaldırım şeridi (kesit yüzünün 1 cm önünde). Komşu duvar evin duvarına 1 cm boşlukla yaslanır. */
const SiraKomsu: React.FC<{o: Olcu; sol: number; sag: number}> = ({o, sol, sag}) => {
	const y1 = o.katUst + o.ustH;
	const ikiKat = o.ustH > DUVAR_H + 0.1;
	const parca: React.ReactNode[] = [];
	const blok = (a: number, b: number, key: string) => {
		if (b - a < 0.3) return;
		// komşunun üstü evin saçağının altında kalır (saçak alt yüzü duvar dışında ~y1−0,22): 8 cm boşluk
		parca.push(<K key={`${key}g`} a={[a, b, 0.07, y1 - 0.45, -L, 0]} renk="#c48a6c" cizgi={0.45} />);
		parca.push(<K key={`${key}c`} a={[a, b, y1 - 0.44, y1 - 0.3, -L - 0.05, 0.05]} renk="#7d7f86" cizgi={0.45} />);
		const cx = (a + b) / 2;
		const w = Math.min(0.9, (b - a) * 0.45);
		for (const yy of ikiKat ? [o.katUst + 0.95, o.katUst + DUVAR_H + 0.85] : [o.katUst + 0.95])
			parca.push(<K key={`${key}p${yy}`} a={[cx - w / 2, cx + w / 2, yy, yy + 0.95, 0.005, 0.03]} renk="#f0d3a2" cizgi={0.5} golge={false} />);
	};
	if (sol > 0) blok(o.x0 - 0.01 - sol, o.x0 - 0.01, 'sl');
	if (sag > 0) blok(o.x1 + 0.01, o.x1 + 0.01 + sag, 'sg');
	// kaldırım: evin ve komşularının önünde
	parca.push(<K key="kd" a={[o.x0 - sol - 0.01, o.x1 + sag + 0.01, 0, 0.065, 0.01, 1.3]} renk="#cfccc6" cizgi={0.3} golge={false} />);
	parca.push(<K key="kb" a={[o.x0 - sol - 0.01, o.x1 + sag + 0.01, 0, 0.12, 1.31, 1.45]} renk="#bdb9b2" cizgi={0.35} golge={false} />);
	return <group>{parca}</group>;
};

/** Kar yağışı: sn'ye bağlı deterministik taneler (instanced). */
const KarYagisi: React.FC<{sn: number; x0: number; x1: number; u: number}> = ({sn, x0, x1, u}) => {
	const N = 520;
	const ref = React.useRef<THREE.InstancedMesh>(null);
	const tohum = useMemo(() => Array.from({length: N}, (_, i) => {
		const r = (k: number) => {
			const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
			return v - Math.floor(v);
		};
		return {x: x0 + (x1 - x0) * r(1), z: -6 + 20 * r(2), y0: 12 * r(3), hiz: 0.55 + 0.4 * r(4), salin: r(5) * 6.28};
	}), [x0, x1]);
	React.useLayoutEffect(() => {
		const m = ref.current;
		if (!m) return;
		const o = new THREE.Object3D();
		tohum.forEach((t, i) => {
			const y = 12 - ((t.y0 + sn * t.hiz) % 12);
			o.position.set(t.x + Math.sin(sn * 0.7 + t.salin) * 0.25, y + 0.1, t.z);
			o.scale.setScalar(1);
			o.updateMatrix();
			m.setMatrixAt(i, o.matrix);
		});
		m.instanceMatrix.needsUpdate = true;
	}, [sn, tohum]);
	return (
		<instancedMesh ref={ref} args={[undefined, undefined, N]}>
			<sphereGeometry args={[0.035, 5, 4]} />
			<meshBasicMaterial color="#ffffff" transparent opacity={0.9 * u} depthWrite={false} />
		</instancedMesh>
	);
};

/** Kapalı ev cephesi (dışarıdan açılış): kesit yüzünün 1 cm önünde, z 0,01…0,07. Çatı altındaki üçgen
 *  çatının alt yüzünün 8–16 cm altında kalır (çatıya girmez); pencereler cephenin 1 cm önünde. */
const DisCephe: React.FC<{k: TemelKolon; o: Olcu; u: number}> = ({k, o, u}) => {
	const y0 = o.katUst + 0.005;
	const y1 = o.katUst + o.ustH;
	const cx = (o.x0 + o.x1) / 2;
	const sirt = y1 + 0.12 + (W / 2) * 0.62;
	const tugla = k.tugla ?? k.tip === 'serit';
	const geo = useMemo(() => {
		const sh = new THREE.Shape();
		sh.moveTo(o.x0 - 0.005, y0);
		sh.lineTo(o.x1 + 0.005, y0);
		sh.lineTo(o.x1 + 0.005, y1 - 0.1);
		sh.lineTo(cx, sirt - 0.3);
		sh.lineTo(o.x0 - 0.005, y1 - 0.1);
		sh.closePath();
		const g = new THREE.ExtrudeGeometry(sh, {depth: 0.06, bevelEnabled: false});
		g.translate(0, 0, 0.01);
		return g;
	}, [o.x0, o.x1, y0, y1, cx, sirt]);
	const ikiKat = o.ustH > DUVAR_H + 0.1;
	const cam = '#f0d3a2';
	const parla = '#5a3c18';
	const pencere = (x: number, y: number, w: number, h: number, key: string, renk = cam, p2: string | undefined = parla) => (
		<React.Fragment key={key}>
			<K a={[x - w / 2, x + w / 2, y, y + h, 0.071, 0.09]} renk={renk} parla={p2} cizgi={0.5} golge={false} opak={u} />
			<K a={[x - w / 2 - 0.06, x + w / 2 + 0.06, y - 0.08, y - 0.01, 0.071, 0.12]} renk="#e2e1dd" cizgi={0.4} golge={false} opak={u} />
		</React.Fragment>
	);
	return (
		<group>
			<Kenarli geo={geo} renk={tugla ? '#c98f70' : '#f3f1ec'} cizgi={0.45} golgeAt={false} opak={u} tekYuz />
			{/* temel duvarının zemin üstündeki kısmı (beton), bahçenin 5 mm üstünden */}
			{o.katUst > 0.2 ? <K a={[o.x0, o.x1, 0.07, o.katUst - 0.005, 0.01, 0.07]} renk={BETON} cizgi={0.45} golge={false} opak={u} /> : null}
			{/* bodrum penceresi: zemin hizasında, gri ışık */}
			{k.tip === 'bodrum' ? pencere(cx + 1.35, 0.11, 1.0, 0.26, 'bp', '#c3ccd1', '#2e3438') : null}
			{/* kat çizgisi */}
			{ikiKat ? <K a={[o.x0 - 0.005, o.x1 + 0.005, y0 + DUVAR_H - 0.05, y0 + DUVAR_H + 0.02, 0.071, 0.1]} renk="#d8d4cc" cizgi={0.35} golge={false} opak={u} /> : null}
			{/* zemin kat: kapı + pencere; üst kat: iki pencere */}
			<K a={[cx - 2.0, cx - 1.05, y0 + 0.02, y0 + 2.05, 0.071, 0.1]} renk="#9a6b43" cizgi={0.5} golge={false} opak={u} />
			{pencere(cx + 1.0, y0 + 0.95, 1.5, 1.05, 'z1')}
			{ikiKat ? pencere(cx - 1.3, y0 + DUVAR_H + 0.85, 1.1, 1.0, 'u1') : null}
			{ikiKat ? pencere(cx + 1.3, y0 + DUVAR_H + 0.85, 1.1, 1.0, 'u2') : null}
		</group>
	);
};

const BETON = '#d9d7d2';
const AHSAP = '#e6c38e';

const UstYapi: React.FC<{o: Olcu; tugla?: boolean; kar?: boolean}> = ({o, tugla, kar}) => {
	const blok = useMemo(() => {
		const t = doku('blok').clone();
		t.needsUpdate = true;
		t.repeat.set(3, 3);
		return t;
	}, []);
	const duvarRenk = tugla ? '#c98f70' : '#f3f1ec';
	const y0 = o.katUst;
	const y1 = y0 + o.ustH;
	const ikiKat = o.ustH > DUVAR_H + 0.1;
	const egim = 0.62;
	const sacak = 0.35;
	const uz = W / 2 + sacak;
	const cL = uz / Math.cos(Math.atan(egim));
	const aci = Math.atan(egim);
	const cx = (o.x0 + o.x1) / 2;
	return (
		<group>
			{/* duvarlar: dış yüz kolon kenarında, 0,2 m */}
			<K a={[o.x0, o.x0 + 0.2, y0 + 0.01, y1, -L, 0]} renk={duvarRenk} map={tugla ? blok : null} />
			<K a={[o.x1 - 0.2, o.x1, y0 + 0.01, y1, -L, 0]} renk={duvarRenk} map={tugla ? blok : null} />
			{/* arka iç duvar */}
			<K a={[o.x0 + 0.21, o.x1 - 0.21, y0 + 0.01, y1, -L, -L + 0.1]} renk="#e9e7e2" cizgi={0.35} />
			{/* iki katlıda ara kat döşemesi (duvarların arasında, 1 cm pay) */}
			{ikiKat ? <K a={[o.x0 + 0.21, o.x1 - 0.21, y0 + DUVAR_H - 0.12, y0 + DUVAR_H + 0.12, -L + 0.11, -0.02]} renk={AHSAP} cizgi={0.5} /> : null}
			{/* tavan kirişi + çatı */}
			<K a={[o.x0 + 0.21, o.x1 - 0.21, y1 - 0.24, y1, -L + 0.11, -0.02]} renk={AHSAP} cizgi={0.5} />
			{[-1, 1].map((s) => {
				// sırt: duvarın 0,12 m üstünden W/2 · eğim kadar yukarıda; yarı çatı sırttan saçak ucuna.
				// iki yarı sırtta iç içe girmesin: her yarı 0,06·sin(açı) dışa kayar (alt iç köşeler sırtta buluşur)
				const sirt = y1 + 0.12 + (W / 2) * egim;
				const kay = 0.06 * Math.sin(aci) + 0.005;
				return (
					<group key={s} position={[cx + s * (uz / 2 + kay), sirt - (uz * egim) / 2, -L / 2]} rotation={[0, 0, -s * aci]}>
							<Kutu b={[cL, 0.12, L + 0.1]} k={[0, -0.06, 0]} renk={kar ? '#f1f2f0' : '#bdb9b2'} cizgi={0.45} />
					</group>
				);
			})}
			{/* sırt şeridi: iki yarının üst iç köşelerinin üstünde (yarılar sırttan aşağı eğildiği için onlara girmez) */}
			<Kutu b={[2 * (0.12 * Math.sin(aci) + 0.005) + 0.04, 0.07, L + 0.1]} k={[cx, y1 + 0.12 + (W / 2) * egim + 0.06 * Math.cos(aci) + 0.002, -L / 2]} renk="#aaa59d" cizgi={0.45} />
		</group>
	);
};

const Kolon: React.FC<{k: TemelKolon; o: Olcu; tabanY: number; toprakCz: number; siraSol?: number; siraSag?: number}> = ({k, o, tabanY, toprakCz, siraSol = 0, siraSag = 0}) => {
	const toprak = useMemo(() => {
		const t = toprakDoku(!!k.kil);
		t.repeat.set(2, 2);
		return t;
	}, [k.kil]);
	const beton = useMemo(() => {
		const t = betonDoku();
		t.repeat.set(2, 2);
		return t;
	}, []);
	const zt = -L - 0.6; // toprak bloğu arka yüzü
	const e = 0.01; // yüzey ayırma payı
	const kayaDokusu = useMemo(() => {
		const t = kayaDoku();
		t.repeat.set(2, 2);
		return t;
	}, []);
	const {x0, x1, D, wt, fw, katUst} = o;
	const ic0 = x0 + wt;
	const ic1 = x1 - wt;
	const fx0 = x0 - (fw - wt) / 2; // temel ayağı taşar
	const fx1 = x1 + (fw - wt) / 2;
	const parca: React.ReactNode[] = [];
	// temel altı toprak (bütün kolon)
	parca.push(
		<CizimIlerleme.Provider key="alt" value={toprakCz}>
			{k.kaya ? <K a={[fx0 - 0.6, fx1 + 0.6, tabanY, -D, zt, 0]} renk="#ffffff" map={kayaDokusu} cizgi={0.25} golge={false} /> : <K a={[fx0 - 0.6, fx1 + 0.6, tabanY, -D, zt, 0]} renk="#ffffff" map={tdA(!!k.kil, [fx0 - 0.6, fx1 + 0.6, tabanY, -D])} cizgi={0} golge={false} />}
		</CizimIlerleme.Provider>,
	);
	// (yanlardaki toprak şeritleri TemelKesit'te: y ≥ -D)
		// temel ayakları (iki duvarın altı); trench fill'de ayak yok, hendek zemine kadar dolu beton
	const dolgu = !!k.dolgu && k.tip === 'serit';
	for (const [a, b] of [
		[fx0, fx0 + fw],
		[fx1 - fw, fx1],
	] as const) {
		if (dolgu) parca.push(<K key={`ay${a}`} a={[a, b, -D, -0.16, -L, 0]} renk={BETON} map={beton} />);
		else parca.push(<K key={`ay${a}`} a={[a, b, -D, -D + 0.3, -L, 0]} renk={BETON} map={beton} />);
	}
	// yalıtım (korumalı sığ temel): temel duvarının dış yüzünde dikey levha + dışa uzanan yatay kanat (toprağın içinde,
	// kesit yüzünden 1 cm önde görünür; temele değmez: 1 cm boşluk)
	if (k.yalitim)
		for (const yon of [-1, 1] as const) {
			const dis = yon < 0 ? fx0 : fx1;
			const vx0 = yon < 0 ? dis - 0.13 : dis + 0.01;
			const vx1 = yon < 0 ? dis - 0.01 : dis + 0.13;
			parca.push(<K key={`yv${yon}`} a={[vx0, vx1, -D + 0.05, -0.02, -L, 0.012]} renk="#4f86c6" cizgi={0.5} golge={false} denetim={{disi: true}} />);
			const hx0 = yon < 0 ? dis - 1.3 : dis + 0.14;
			const hx1 = yon < 0 ? dis - 0.14 : dis + 1.3;
			parca.push(<K key={`yh${yon}`} a={[hx0, hx1, -0.54, -0.42, -L, 0.012]} renk="#4f86c6" cizgi={0.5} golge={false} denetim={{disi: true}} />);
		}
	if (k.tip === 'bodrum') {
		// temel duvarı: ayağın üstünden zemin kat döşemesine
			const kilerTugla = !!k.komur;
			parca.push(<K key="d0" a={[x0, ic0, -D + 0.3 + e, katUst - 0.15, -L, 0]} renk={kilerTugla ? '#b98468' : BETON} map={kilerTugla ? null : beton} />);
			parca.push(<K key="d1" a={[ic1, x1, -D + 0.3 + e, katUst - 0.15, -L, 0]} renk={kilerTugla ? '#b98468' : BETON} map={kilerTugla ? null : beton} />);
			if (k.komur) {
				// kömür kileri: sol duvarın iç yüzünde kapak açıklığı (tavana yakın), açıklıktan inen oluk, dipte kömür yığını.
				// merdiven arkada (z −L+0,25…−L+1,25); oluk ve yığın önde (z −L+1,55…), birbirine değmez.
				const ust = katUst - 0.2;
				// sıra evde kömür kaldırımdan önden iner (oluk kesit yüzünün hemen arkasında); müstakilde sol duvardan
				const zc = k.sira ? -0.7 : -L + 2.15;
				if (!k.sira) parca.push(<K key="ka" a={[ic0 + e, ic0 + 0.02, ust - 0.42, ust, zc - 0.32, zc + 0.32]} renk="#2f2c29" cizgi={0.4} golge={false} />);
				const yT = -D + 0.4 + 0.01; // yığın tabanı (döşemenin 1 cm üstü)
				const yH = 0.55;
				const xY = ic0 + 1.25;
				parca.push(
					<mesh key="ky" position={[xY, yT + yH / 2, zc]} castShadow receiveShadow>
						<coneGeometry args={[0.6, yH, 9]} />
						<meshStandardMaterial color="#34312e" roughness={1} flatShading />
					</mesh>,
				);
				// oluk: açıklığın altından yığının tepesine (iki uçta 3–5 cm boşluk)
				const a0: V3 = [ic0 + 0.06, ust - 0.45, zc];
				const a1: V3 = [xY - 0.12, yT + yH + 0.05, zc];
				const boyO = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
				const aciO = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
				parca.push(
					<group key="ko" position={[(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, zc]} rotation={[0, 0, aciO]}>
						<Kutu b={[boyO, 0.04, 0.5]} k={[0, -0.02, 0]} renk="#8d8a85" cizgi={0.45} />
					</group>,
				);
			}
			// içerideki dolgu + bodrum döşemesi (dikiş: döşemenin duvara değdiği yer, 2 cm geri)
		parca.push(<CizimIlerleme.Provider key="dol" value={toprakCz}><K a={[fx0 + fw + e, fx1 - fw - e, -D, -D + 0.3, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
		// bodrum döşemesi temel ayaklarının ÜSTÜNDE (ayakla aynı hacmi paylaşmaz)
		parca.push(<K key="bd" a={[ic0 + e, ic1 - e, -D + 0.3 + e, -D + 0.4, -L, 0]} renk="#cfcdc8" map={beton} cizgi={0.6} />);
		// arka bodrum duvarı (odanın içi görünsün)
		parca.push(<K key="ab" a={[ic0 + e, ic1 - e, -D + 0.4 + e, katUst - 0.15, -L, -L + 0.2]} renk={k.komur ? '#b98468' : '#cfcdc8'} map={k.komur ? null : beton} cizgi={0.35} />);
		if (k.komur)
			parca.push(
				<mesh key="kk" position={k.sira ? [x0 - 0.55, 0.085, 0.55] : [x0 - 0.5, 0.085, -L + 2.15]} castShadow>
					<cylinderGeometry args={[0.26, 0.26, 0.03, 20]} />
					<meshStandardMaterial color="#3d3a36" roughness={0.6} metalness={0.3} />
				</mesh>,
			);
		// tavana yakın küçük bodrum penceresi (arka duvarın önünde, cam + çerçeve çizgisi)
		{
			const cxp = (x0 + x1) / 2;
			const wy1 = katUst - 0.15 - 0.1;
			parca.push(<K key="pc" a={[cxp + 0.85, cxp + 1.85, wy1 - 0.42, wy1, -L + 0.2 + e, -L + 0.22]} renk="#aab6bb" cizgi={0.6} />);
		}
		if (k.merdiven) {
			const n = 9;
			const h = (katUst - 0.15 - (-D + 0.4)) / n;
			for (let i = 0; i < n; i++) {
				const y = -D + 0.4 + i * h;
				const x = ic0 + 0.25 + (n - 1 - i) * 0.26;
				// basamak bodrum döşemesinden yükselir (havada küp değil); komşu basamakla 5 mm aralık
				parca.push(<K key={`m${i}`} a={[x, x + 0.255, -D + 0.4 + e, y + h, -L + 0.25, -L + 1.25]} renk={AHSAP} cizgi={0.5} />);
			}
		}
	} else if (k.tip === 'surunme') {
		parca.push(<K key="d0" a={[x0, ic0, -D + 0.3 + e, katUst - 0.15, -L, 0]} renk={BETON} map={beton} />);
		parca.push(<K key="d1" a={[ic1, x1, -D + 0.3 + e, katUst - 0.15, -L, 0]} renk={BETON} map={beton} />);
		// havalandırma ızgarası: sağ duvarın kesit yüzünde, zeminin üstünde
		parca.push(<K key="hv" a={[ic1 + 0.04, x1 - 0.04, 0.2, 0.42, 0.002, 0.012]} renk="#5d5a55" cizgi={0.3} golge={false} />);
		// iç zemin: ayakların arası, zemin yüzünün 15 cm altına kadar
		parca.push(<CizimIlerleme.Provider key="dol" value={toprakCz}><K a={[fx0 + fw + e, fx1 - fw - e, -D, -0.15, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
		parca.push(<CizimIlerleme.Provider key="dol2" value={toprakCz}><K a={[ic0 + e, fx0 + fw - e, -D + 0.3 + e, -0.15, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
		parca.push(<CizimIlerleme.Provider key="dol3" value={toprakCz}><K a={[fx1 - fw + e, ic1 - e, -D + 0.3 + e, -0.15, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
	} else {
		// döşeme ve şerit: duvar ayağın üstünden zemin kat döşemesine; iç dolgu zemin yüzüne kadar
		const tugla = k.tip === 'serit';
		const duvarUst = k.tip === 'doseme' ? 0.0 : katUst - 0.15;
		const dAlt = dolgu ? -0.16 + e : -D + 0.3 + e;
		parca.push(<K key="d0" a={[x0, ic0, dAlt, duvarUst, -L, 0]} renk={tugla ? '#c98f70' : BETON} map={tugla ? null : beton} />);
		parca.push(<K key="d1" a={[ic1, x1, dAlt, duvarUst, -L, 0]} renk={tugla ? '#c98f70' : BETON} map={tugla ? null : beton} />);
		parca.push(<CizimIlerleme.Provider key="dol" value={toprakCz}><K a={[fx0 + fw + e, fx1 - fw - e, -D, -e, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
			if (!dolgu) {
			parca.push(<CizimIlerleme.Provider key="dol2" value={toprakCz}><K a={[ic0 + e, fx0 + fw - e, -D + 0.3 + e, -e, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
			parca.push(<CizimIlerleme.Provider key="dol3" value={toprakCz}><K a={[fx1 - fw + e, ic1 - e, -D + 0.3 + e, -e, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} /></CizimIlerleme.Provider>);
		}
		if (k.tip === 'doseme') {
			// beton döşeme (slab) doğrudan dolgu üstünde; duvarlar döşemenin üstünde başlar
			parca.push(<K key="sl" a={[x0, x1, 0.0 + e, katUst, -L, 0]} renk="#cfcdc8" map={beton} cizgi={0.6} />);
		} else {
			// şerit temelde zemin kat: dolgu üstünde beton döşeme, tuğla duvarın içinde
			parca.push(<K key="sl" a={[ic0 + e, ic1 - e, 0.0 + e, katUst - 0.15, -L, 0]} renk="#cfcdc8" map={beton} cizgi={0.6} />);
		}
	}
	// zemin kat döşemesi (bodrum ve sürünmede ahşap kat; şeritte beton üstü kaplama)
	if (k.tip === 'bodrum' && k.merdiven) {
		// merdivenin üstünde zemin katta açıklık (merdiven tavana dayanmasın): açıklık x ic0+0,05…ic0+1,45, z −L…−L+1,35
		const ax0 = ic0 + 0.05;
		const ax1 = ic0 + 1.45;
		parca.push(<K key="kat" a={[x0 + e, ax0, katUst - 0.15 + e, katUst, -L, 0]} renk={AHSAP} cizgi={0.55} />);
		parca.push(<K key="kat2" a={[ax1, x1 - e, katUst - 0.15 + e, katUst, -L, 0]} renk={AHSAP} cizgi={0.55} />);
		parca.push(<K key="kat3" a={[ax0 + e, ax1 - e, katUst - 0.15 + e, katUst, -L + 1.35, 0]} renk={AHSAP} cizgi={0.55} />);
	} else if (k.tip !== 'doseme') parca.push(<K key="kat" a={[x0 + e, x1 - e, katUst - 0.15 + e, katUst, -L, 0]} renk={k.tip === 'serit' ? '#ddd9d0' : AHSAP} cizgi={0.55} />);
	return (
		<group>
			{parca}
			<UstYapi o={o} tugla={k.tugla ?? k.tip === 'serit'} kar={k.kar} />
			{k.sira ? <SiraKomsu o={o} sol={siraSol} sag={siraSag} /> : null}
		</group>
	);
};

/** Kolon henüz çizilmeden önce onun yerini dolduran düz toprak: AraToprak şeritleriyle hacim paylaşmaz
 *  (ayak katmanı fx0..fx1 × −D..−D+0,3; üstü x0..x1 × −D+0,31..0; alt blok −D'nin altı). */
const YerToprak: React.FC<{o: Olcu; tabanY: number; kil: boolean}> = ({o, tabanY, kil}) => {
	const toprak = useMemo(() => {
		const t = toprakDoku(kil);
		t.repeat.set(2, 2);
		return t;
	}, [kil]);
	const zt = -L - 0.6;
	const tas = (o.fw - o.wt) / 2;
	return (
		<group>
			<K a={[o.x0 - tas - 0.6, o.x1 + tas + 0.6, tabanY, -o.D - 0.01, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} />
			<K a={[o.x0 - tas, o.x1 + tas, -o.D, -o.D + 0.3, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} />
			<K a={[o.x0, o.x1, -o.D + 0.31, 0, zt, 0]} renk="#ffffff" map={toprak} cizgi={0} golge={false} />
		</group>
	);
};

/** Toprak dokusu parça boyuna göre: aynı desen ölçeği her parçada (parça sınırı dikiş gibi görünmesin). */
const TOPRAK_ONBELLEK = new Map<string, THREE.Texture>();
const toprakBoyut = (kil: boolean, w: number, h: number) => {
	const anahtar = `${kil ? 1 : 0}:${Math.round(w * 4)}:${Math.round(h * 4)}`;
	let t = TOPRAK_ONBELLEK.get(anahtar);
	if (!t) {
		const kok = TOPRAK_ONBELLEK.get(kil ? 'kok1' : 'kok0') ?? toprakDoku(kil);
		TOPRAK_ONBELLEK.set(kil ? 'kok1' : 'kok0', kok);
		t = kok.clone();
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.repeat.set(Math.max(0.2, w / 2.5), Math.max(0.2, h / 2.5));
		t.needsUpdate = true;
		TOPRAK_ONBELLEK.set(anahtar, t);
	}
	return t;
};
const tdA = (kil: boolean, a: number[]) => toprakBoyut(kil, a[1] - a[0], a[3] - a[2]);

/** Kolonlar arası ve kenarlardaki toprak (zemin yüzü y = 0). */
const AraToprak: React.FC<{araliklar: [number, number, number, boolean][]}> = ({araliklar}) => {
	const toprak = useMemo(() => {
		const t = toprakDoku(false);
		t.repeat.set(3, 2);
		return t;
	}, []);
	const kilT = useMemo(() => {
		const t = toprakDoku(true);
		t.repeat.set(3, 2);
		return t;
	}, []);
	return (
		<>
			{araliklar.map(([a, b, y0, kil], i) => (
				<K key={i} a={[a, b, y0, 0, -L - 0.6, 0]} renk="#ffffff" map={toprakBoyut(kil, b - a, -y0)} cizgi={0} golge={false} />
			))}
		</>
	);
};

// ---------------------------------------------------------------- sahne
// sahne başına etiket sırası/satırı + eşya yerleri (her karede yeniden hesaplanmasın)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const YERLESIM_ONBELLEK = new Map<string, {sab: Map<number, any>; es: any}>();

export const TemelKesit: SahneBilesen<TemelKesitP> = ({sn, sure, p, kamera}) => {
	const kolonlar = (p.kolonlar ?? []).slice(0, 3);
	const n = Math.max(1, kolonlar.length);
	const adim = W + ARA;
	const cxs = kolonlar.map((_, i) => (i - (n - 1) / 2) * adim);
	const ol = kolonlar.map((k, i) => olcu(k, cxs[i]));
	const enDerin = Math.max(p.donHatti?.derinlik ?? 0, p.su?.derinlik ?? 0, ...ol.map((o) => o.D));
	const tabanY = -enDerin - 1.0;
	// kolonların dış toprağı: aralıklar (temel ayağı taşmasını hesaba kat, 1 cm pay)
	const fwTasma = (0.7 - 0.25) / 2 + 0.6;
	const xSol = (cxs[0] ?? 0) - W / 2 - fwTasma - 7;
	const xSag = (cxs[n - 1] ?? 0) + W / 2 + fwTasma + 7;
	// Toprak parçaları [x0, x1, y0, kil]: hepsi y0..0. Kolonun altını (-D altı) Kolon çizer; yanındaki
	// şeritler temel ayağının ÜSTÜNDEN başlar (ayakla ve alt toprakla aynı hacmi paylaşmaz, 1 cm pay).
	const araliklar: [number, number, number, boolean][] = [];
	let sol = xSol;
	ol.forEach((o, i) => {
		const kil = !!kolonlar[i].kil;
		const dolgu = !!kolonlar[i].dolgu && kolonlar[i].tip === 'serit';
		const tas = (o.fw - o.wt) / 2;
		const k0 = o.x0 - tas - 0.6;
		const k1 = o.x1 + tas + 0.6;
		araliklar.push([sol, k0 - 0.01, tabanY, kil]);
		araliklar.push([k0, o.x0 - tas - 0.01, -o.D, kil]);
		// Trench-fill beton zemine yakın seviyeye kadar çıkar; klasik ayaktaki "üst toprak"
		// şeritleri burada beton hacmine girerdi. Dolguda hendek üstünü açık bırak.
		if (!dolgu) {
			araliklar.push([o.x0 - tas, o.x0 - 0.01, -o.D + 0.31, kil]);
			araliklar.push([o.x1 + 0.01, o.x1 + tas, -o.D + 0.31, kil]);
		}
		araliklar.push([o.x1 + tas + 0.01, k1, -o.D, kil]);
		sol = k1 + 0.01;
	});
	araliklar.push([sol, xSag, tabanY, !!kolonlar[n - 1]?.kil]);
	// başlıklar sırtın üstünde durur: dikey sığdırma onları da kapsar (yoksa kadraj tavanına itilip çatıya biniyordu)
	const yukseklik = Math.max(...ol.map((o) => o.katUst + o.ustH)) + 1.9 + (kolonlar.some((k) => k.baslik) ? 1.5 : 0);
	const genislik = n * W + (n - 1) * ARA + 3;
	const etiketVar = (p.etiketler ?? []).length > 0 || !!p.donHatti || !!p.su;
	const merkezY = (yukseklik + tabanY + 0.6) / 2;
	const yKap = yukseklik - (tabanY + 0.6);
	// etiketler yan sütunlarda: tek kolonda içerik genişliğin ~%56'sı, iki-üç kolonda ~%66'sı
	// yan sütunlar en uzun etiket sığacak kadar geniş: içerik payı etiket boyuna göre küçülür
	const metinler = [...(p.etiketler ?? []).map((e) => e.metin), p.donHatti?.etiket, p.su?.etiket, p.olcu?.metin].filter((m): m is string => !!m);
	const enUzunPx = Math.max(0, ...metinler.map((m) => m.length * ETIKET_BOY * 0.53 + 24));
	const kapsam = !etiketVar ? 0.8 : Math.min(n === 1 ? 0.56 : 0.66, 1 - (2 * (enUzunPx + 130)) / 1920);
	// görünen kolon kümesine göre kadraj (tek kolon sol üçte birde, kalan toprak boş durmasın)
	const kadraj = (gorunen: number[]) => {
		const r = Math.max(1, gorunen.length);
		const x0 = Math.min(...gorunen.map((i) => ol[i].x0));
		const x1 = Math.max(...gorunen.map((i) => ol[i].x1));
		const gen = x1 - x0 + 3;
		const kap = !etiketVar ? 0.8 : Math.min(r === 1 ? 0.56 : 0.66, 1 - (2 * (enUzunPx + 130)) / 1920);
		return {cx: (x0 + x1) / 2, d: Math.max(gen / (0.953 * kap), yKap / (0.536 * 0.74))};
	};
	const d = kadraj(kolonlar.map((_, i) => i)).d;
	const kt = kolonlar.map((k) => Math.max(0, k.t ?? 0));
	const sira = kolonlar.map((_, i) => i).sort((a, b) => kt[a] - kt[b]);
	const asamalar: {t: number; g: number[]}[] = [];
	sira.forEach((i, k) => {
		const g = sira.slice(0, k + 1);
		if (kt[i] <= 0.8 || !asamalar.length) {
			if (asamalar.length) asamalar[0].g = g;
			else asamalar.push({t: 0, g});
		} else asamalar.push({t: kt[i], g});
	});
	const sonT = Math.max(sure, (asamalar[asamalar.length - 1]?.t ?? 0) + 2);
	// yaklaşma: sahne boyunca uzaklık %7 azalır, yatay hafif kayar (durgun kare kalmaz)
	const an = (t: number, k: {cx: number; d: number}) => {
		const f = Math.min(1, t / Math.max(1, sonT));
		const dd = k.d * (1.03 - 0.07 * f);
		return {t, p: [k.cx + dd * (0.04 - 0.07 * f), merkezY + dd * 0.07, dd] as V3, h: [k.cx, merkezY, -0.5] as V3};
	};
	const anlar: {t: number; p: V3; h: V3}[] = [];
	asamalar.forEach((a, k) => {
		const kd = kadraj(a.g);
		if (k === 0) anlar.push(an(0, kd));
		else {
			const onceki = kadraj(asamalar[k - 1].g);
			const t0 = Math.max(anlar[anlar.length - 1].t + 0.3, a.t - 0.1);
			anlar.push(an(t0, onceki));
			anlar.push(an(t0 + 1.6, kd));
		}
	});
	anlar.push(an(Math.max(sonT, anlar[anlar.length - 1].t + 0.5), kadraj(asamalar[asamalar.length - 1].g)));
	// yakın plan anahtarları (soğuk açılış): çapaya bakan kamera; son anahtardan sonra olağan kadraj
	const kam = (() => {
		if (kamera || !p.yakin?.length) return kamera ?? anlar;
		const yk = [...p.yakin].sort((a, b) => a.t - b.t);
		const anahtar = yk.map((y) => {
			const gorunen = kolonlar.map((_, i) => i).filter((i) => kt[i] <= y.t + 0.05);
			if (!y.n || y.n === 'genel') return an(y.t, kadraj(gorunen.length ? gorunen : [sira[0]]));
			const i = Math.min(n - 1, Math.max(0, y.kolon ?? 0));
			const c = capalar(kolonlar[i], ol[i])[y.n] ?? capalar(kolonlar[i], ol[i]).temel;
			const h: V3 = [c[0] + (y.dx ?? 0), c[1] + (y.dy ?? 0), c[2]];
			const dd = d * Math.min(1, Math.max(0.15, y.olcek ?? 0.35));
				return {t: y.t, p: [h[0] + dd * 0.04, y.goz ?? h[1] + dd * 0.08, h[2] + dd] as V3, h};
		});
		const sonYk = anahtar[anahtar.length - 1].t;
		const devam = anlar.filter((a) => a.t > sonYk + 0.3);
		const yol = [...anahtar, ...devam];
		if (yol.length < 2) yol.push({...anahtar[anahtar.length - 1], t: sonYk + 1});
		return yol;
	})();
	// ilk kolon(lar) (t ≤ 0,8) sahne başında hazır: düz kesmeyle girilen sahnede yarım saniye boş toprak bloğu görünüyordu
	const kolonU = kolonlar.map((k) => (k.t === undefined || k.t <= 0.8 ? 1 : ara(sn, [k.t, k.t + 1.0], [0, 1])));
	// derinlik ölçüsü kolonun DIŞ yanında: en sağdaki kolonda sağda (etiketi sağ sütuna gider, kılavuz komşu evi kesmez)
	// don hattı / su çizgisi ve etiketleri bütün kolonlar çizilmeye başlayınca görünür
	const cizgiKapi = 1;
	// yatay çizgiler (don hattı, su) evlerin 1,4 m dışında biter: yan sütundaki etiket kutularının altına girmez
	const cizgiX0 = ol[0].x0 - 1.4;
	const cizgiX1 = ol[n - 1].x1 + 1.4;
	// ölçü don hattı varsa zeminden don hattına (yazı don derinliğini söyler), yoksa temel tabanına
	const donVar = !!p.donHatti || kolonlar.some((k) => k.don !== undefined);
	const olcuD = (i: number) => ((p.olcu?.hedef ?? (donVar ? 'don-hatti' : 'temel')) === 'don-hatti' ? (kolonlar[i].don ?? p.donHatti?.derinlik ?? ol[i].D) : ol[i].D);
	// ölçü çubuğu etiket sütununun karşı yanında: tek kolonda sağda, çok kolonda iki ev arasındaki boşlukta
	// (etiket kılavuzları çubuğu kesmesin)
	const olcuSag = (i: number) => (n === 1 ? true : i < n - 1);
	const olcuX = (i: number) => (olcuSag(i) ? ol[i].x1 + (ol[i].fw - ol[i].wt) / 2 + 0.35 : ol[i].x0 - (ol[i].fw - ol[i].wt) / 2 - 0.35);
				type Izd = (v: V3) => {x: number; y: number};
				const kutuKur = (P: Izd) => {
					const noktalar: {x: number; y: number}[] = [];
					ol.forEach((o) => {
						for (const x of [o.x0 - 0.6, o.x1 + 0.6]) for (const y of [-o.D - 0.1, o.katUst + o.ustH + 1.9]) noktalar.push(P([x, y, 0]));
					});
					return {x0: Math.min(...noktalar.map((q) => q.x)), x1: Math.max(...noktalar.map((q) => q.x)), y0: Math.min(...noktalar.map((q) => q.y)), y1: Math.max(...noktalar.map((q) => q.y))};
				};
				const capaNokta = (e: {kolon?: number; n: TemelCapa}): [number, V3] => {
					const i = Math.min(n - 1, Math.max(0, e.kolon ?? 0));
					let c = capalar(kolonlar[i], ol[i])[e.n] ?? capalar(kolonlar[i], ol[i]).temel;
					// en sağdaki evin etiketleri sağ sütunda: duvar/temel/dikiş çapası sağ duvara aynalanır (kılavuz evi boydan boya geçmesin)
					if (n >= 2 && i === n - 1 && (e.n === 'duvar' || e.n === 'temel' || e.n === 'dikis')) c = [ol[i].x0 + ol[i].x1 - c[0], c[1], c[2]];
					const donD = kolonlar[i].don ?? p.donHatti?.derinlik ?? ol[i].D;
					return [i, e.n === 'don-hatti' ? [c[0], -donD, c[2]] : e.n === 'zemin' ? [c[0], 0.02, c[2]] : c];
				};
				const yatayUc = (P: Izd, x0: number, x1: number, d: number) => {
					const uc = [P([x0, -d, 0.03]).x, P([x1, -d, 0.03]).x];
					return {x0: Math.min(...uc), x1: Math.max(...uc)};
				};
				const girdiKur = (P: Izd, gorunurluk: CapaGorunurlukSonucu = {}) => {
					const g: DisEtiketGirdi[] = [];
					const kullanilan = new Map<string, number>();
					for (const [no, e] of (p.etiketler ?? []).entries()) {
						const [i, nokta0] = capaNokta(e);
						// aynı kolonda aynı çapaya ikinci etiket: oda içinde 0,6 m yana, diğerlerinde 0,3 m yukarı (kılavuzlar birleşmesin)
						const anahtar = `${i}:${e.n}`;
						const kac = kullanilan.get(anahtar) ?? 0;
						kullanilan.set(anahtar, kac + 1);
						const ic2 = e.n === 'oda' || e.n === 'doseme' || e.n === 'bosluk';
						void ic2;
						const nokta: V3 = kac === 0 ? nokta0 : [nokta0[0] + 0.25 * kac, nokta0[1] + 0.45 * kac, nokta0[2]];
						const s = P(nokta);
						const duvarCapa = e.n === 'duvar' || e.n === 'temel' || e.n === 'dikis' || e.n === 'merdiven';
						const yon = n === 1 ? (duvarCapa ? 'sol' : undefined) : n === 2 ? (i === 0 ? 'sol' : 'sag') : i === 0 ? 'sol' : i === 2 ? 'sag' : 'alt';
						const kd = kolonlar[i].don;
						// çapa evin içindeyse kırık kılavuz: evin dış yüzünün 0,55 m dışına yatay çıkış
						const icinde = e.n !== 'zemin' && e.n !== 'ev' && e.n !== 'don-hatti' && nokta[0] > ol[i].x0 - 0.05 && nokta[0] < ol[i].x1 + 0.05;
						const olcuBurada = !!p.olcu && Math.min(n - 1, Math.max(0, p.olcu.kolon ?? 0)) === i;
						const solX = olcuBurada && !olcuSag(i) ? Math.min(ol[i].x0 - 0.55, olcuX(i) - 0.45) : ol[i].x0 - 0.55;
						const sagX = olcuBurada && olcuSag(i) ? Math.max(ol[i].x1 + 0.55, olcuX(i) + 0.45) : ol[i].x1 + 0.55;
						const cikisSol = icinde ? P([solX, nokta[1], nokta[2]]) : undefined;
						const cikisSag = icinde ? P([sagX, nokta[1], nokta[2]]) : undefined;
						const kay = e.n !== 'don-hatti' ? undefined : kd !== undefined ? yatayUc(P, ol[i].x0 - 1.4, ol[i].x1 + 1.4, kd) : p.donHatti ? yatayUc(P, cizgiX0, cizgiX1, p.donHatti.derinlik) : undefined;
						g.push({ax: s.x, ay: s.y, metin: e.metin, op: yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * kolonU[i] * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0])), yon, kayar: kay, cikisSol, cikisSag, capaId: `etiket-${no}`, capaGorunur: gorunurluk[`etiket-${no}`]?.gorunur});
					}
					if (p.donHatti?.etiket) {
						const s = P([n === 1 ? ol[0].x0 - 1.4 : xSol + 5.5, -p.donHatti.derinlik, 0.03]);
						g.push({ax: s.x, ay: s.y, kayar: yatayUc(P, cizgiX0, cizgiX1, p.donHatti.derinlik), metin: p.donHatti.etiket, op: (p.donHatti.t === undefined ? 1 : ara(sn, [p.donHatti.t + 0.6, p.donHatti.t + 1.1], [0, 1])) * cizgiKapi, yon: 'sol', capaId: 'don', capaGorunur: gorunurluk.don?.gorunur});
					}
					if (p.su?.etiket) {
						const s = P([xSag - 5.5, -p.su.derinlik, 0.03]);
						g.push({ax: s.x, ay: s.y, kayar: yatayUc(P, cizgiX0, cizgiX1, p.su.derinlik), metin: p.su.etiket, op: (p.su.t === undefined ? 1 : ara(sn, [p.su.t + 0.6, p.su.t + 1.1], [0, 1])) * cizgiKapi, yon: 'sag', capaId: 'su', capaGorunur: gorunurluk.su?.gorunur});
					}
					if (p.olcu) {
						const i = Math.min(n - 1, Math.max(0, p.olcu.kolon ?? 0));
						const s = P([olcuX(i), -olcuD(i) / 2, 0.03]);
						if (n === 1) g.push({ax: s.x, ay: s.y, metin: p.olcu.metin, op: p.olcu.t === undefined ? 1 : ara(sn, [p.olcu.t + 0.6, p.olcu.t + 1.1], [0, 1]), yon: 'sag', capaId: 'olcu', capaGorunur: gorunurluk.olcu?.gorunur});
					}
					g.forEach((q, k) => (q.no = k));
					return g;
				};
				const etkinCapalar: Record<string, V3> = {};
				const etkinKullanim = new Map<string, number>();
				for (const [no, e] of (p.etiketler ?? []).entries()) {
					const [i, nokta0] = capaNokta(e);
					const anahtar = `${i}:${e.n}`;
					const kac = etkinKullanim.get(anahtar) ?? 0;
					etkinKullanim.set(anahtar, kac + 1);
					const op = yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * kolonU[i] * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]));
					if (op > 0.5) etkinCapalar[`etiket-${no}`] = kac === 0 ? nokta0 : [nokta0[0] + 0.25 * kac, nokta0[1] + 0.45 * kac, nokta0[2]];
				}
				if (p.donHatti?.etiket && (p.donHatti.t === undefined || sn >= p.donHatti.t)) etkinCapalar.don = [n === 1 ? ol[0].x0 - 1.4 : xSol + 5.5, -p.donHatti.derinlik, 0.03];
				if (p.su?.etiket && (p.su.t === undefined || sn >= p.su.t)) etkinCapalar.su = [xSag - 5.5, -p.su.derinlik, 0.03];
				if (p.olcu && n === 1 && (p.olcu.t === undefined || sn >= p.olcu.t)) {
					const i = Math.min(n - 1, Math.max(0, p.olcu.kolon ?? 0));
					etkinCapalar.olcu = [olcuX(i), -olcuD(i) / 2, 0.03];
				}
				const yasakKur = (P: Izd) => [p.donHatti?.derinlik, p.su?.derinlik, ...kolonlar.map((k) => k.don)].filter((d): d is number => d !== undefined).map((d) => P([0, -d, 0.03]).y);
				const ustPayi = kolonlar.some((k) => k.baslik) ? 64 : 0;
	// ---- etiket yerleşimi sahnenin İLK ve SON kadrajında bir kez kurulur (sıra, taraf, satır); süs eşyaları
	// (ağaç, ölçek insanı) bu iki kadrajda hiçbir etiket kutusuna ve kılavuz çizgisine değmeyen yere konur
	const kameraAn = (a: {p: V3; h: V3}): Izd => (v) => izdus({p: a.p, h: a.h, fov: 30}, v);
	const Pson = kameraAn(anlar[anlar.length - 1]);
	const Pbas = kameraAn(anlar[0]);
	type Sabit = {yon: 'sol' | 'sag' | 'ust' | 'alt'; sira: number; sabitY?: number};
	const sabitKur = (engeller: {x0: number; y0: number; x1: number; y1: number}[]) => {
		const sabitler = new Map<number, Sabit>();
		const son = girdiKur(Pson);
		const kSon = kutuKur(Pson);
		const sayi: Record<string, number> = {};
		for (const y of kenarYerlesim(son, kSon, ETIKET_BOY, ustPayi, Pson([0, tabanY, 0]).y, yasakKur(Pson), engeller)) {
			if (y.e.no === undefined) continue;
			sayi[y.yon] = (sayi[y.yon] ?? -1) + 1;
			sabitler.set(y.e.no, {yon: y.yon, sira: sayi[y.yon], sabitY: y.yon === 'sol' || y.yon === 'sag' ? (y.y - kSon.y0) / Math.max(1, kSon.y1 - kSon.y0) : undefined});
		}
		return sabitler;
	};
	// yerleşim sahne başına bir kez hesaplanır (sahne parametreleri + süre + kamera aynıysa önbellekten)
	const onbellekAnahtar = JSON.stringify([p, sure, kamera ?? null]);
	const onbellek = YERLESIM_ONBELLEK.get(onbellekAnahtar);
	let sabitler = onbellek ? onbellek.sab : sabitKur([]);
	const sabitle = (g: DisEtiketGirdi[]) => {
		if (kamera) return g;
		for (const q of g) {
			const s = q.no === undefined ? undefined : sabitler.get(q.no);
			if (s) Object.assign(q, s);
		}
		return g;
	};
	type Dortgen = {x0: number; y0: number; x1: number; y1: number};
	const etiketEngelleri = (P: Izd) => {
		const yer = kenarYerlesim(sabitle(girdiKur(P)), kutuKur(P), ETIKET_BOY, ustPayi, P([0, tabanY, 0]).y, yasakKur(P));
		const kutular: Dortgen[] = [];
		const cizgiler: number[][] = [];
		for (const {e, x, y, yon} of yer) {
			const w = e.metin.length * ETIKET_BOY * 0.55 + 28;
			const h = ETIKET_BOY * 1.3 + 6;
			if (yon === 'ust' || yon === 'alt') {
				kutular.push({x0: x - w / 2, y0: y - 24, x1: x + w / 2, y1: y - 24 + h});
				if (e.cikis) cizgiler.push([e.ax, e.ay, e.cikis.x, e.cikis.y], [e.cikis.x, e.cikis.y, x, yon === 'ust' ? y + 22 : y - 25]);
				else cizgiler.push([e.ax, e.ay, x, yon === 'ust' ? y + 22 : y - 25]);
			} else {
				const uc = yon === 'sag' ? x + 18 : x - 18;
				const x0 = yon === 'sag' ? uc + 6 : uc - 6 - w;
				kutular.push({x0, y0: y - 24, x1: x0 + w, y1: y - 24 + h});
				if (e.cikis) cizgiler.push([e.ax, e.ay, e.cikis.x, e.cikis.y], [e.cikis.x, e.cikis.y, x, y], [x, y, uc, y]);
				else cizgiler.push([e.ax, e.ay, x, y], [x, y, uc, y]);
			}
		}
		// revizyon bulutları (ve deltaları) da engel
		for (const e of p.etiketler ?? []) {
			if (!e.isaret) continue;
			const [, nokta] = capaNokta(e);
			const c = P(nokta);
			kutular.push({x0: c.x - 70, y0: c.y - 70, x1: c.x + 70, y1: c.y + 70});
		}
		// ölçü çubuğu da engel
		if (p.olcu) {
			const i = Math.min(n - 1, Math.max(0, p.olcu.kolon ?? 0));
			const a = P([olcuX(i), 0, 0.03]);
			const b = P([olcuX(i), -olcuD(i), 0.03]);
			kutular.push({x0: a.x - (n > 1 && !olcuSag(i) ? 40 : 14), y0: a.y, x1: a.x + (n > 1 && olcuSag(i) ? 40 : 14), y1: b.y});
		}
		return {kutular, cizgiler};
	};
	const ekranKutu = (P: Izd, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Dortgen => {
		const q = [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => P([x, y, z]))));
		return {x0: Math.min(...q.map((v) => v.x)), x1: Math.max(...q.map((v) => v.x)), y0: Math.min(...q.map((v) => v.y)), y1: Math.max(...q.map((v) => v.y))};
	};
	const kesisir = (a: number[], b: number[]) => {
		const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
		return o(a[0], a[1], a[2], a[3], b[0], b[1]) * o(a[0], a[1], a[2], a[3], b[2], b[3]) < 0 && o(b[0], b[1], b[2], b[3], a[0], a[1]) * o(b[0], b[1], b[2], b[3], a[2], a[3]) < 0;
	};
	const cizgiDortgen = (s: number[], r: Dortgen) => {
		const ic = (x: number, y: number) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
		if (ic(s[0], s[1]) || ic(s[2], s[3])) return true;
		return [[r.x0, r.y0, r.x1, r.y0], [r.x1, r.y0, r.x1, r.y1], [r.x1, r.y1, r.x0, r.y1], [r.x0, r.y1, r.x0, r.y0]].some((k) => kesisir(s, k));
	};
	const zg = p.zengin ?? 'tam';
	// eşya yer seçimi (o anki etiket yerleşimine göre); aşağıda etiket yerleşimiyle karşılıklı birkaç tur çalışır
	const esyaSec = () => {
		if (zg !== 'tam' && zg !== true) return null;
		// kamera aşamaları: her anahtar karede (geçişlerin başı ve sonu) etiket engelleri
		const Ps = anlar.map((a) => kameraAn(a));
		const eng = Ps.map((P) => etiketEngelleri(P));
		const dolu: Dortgen[][] = Ps.map(() => []);
		const yakinKolon = (x: number) => ol.reduce((en, o, i) => (Math.abs((o.x0 + o.x1) / 2 - x) < Math.abs((ol[en].x0 + ol[en].x1) / 2 - x) ? i : en), 0);
		// eşya, yanındaki kolon çizilince belirir: o kolon görünmeden önceki kamera aşamaları sayılmaz
		const gorunur = (k: number, j: number) => anlar[k].t >= kt[j] + 0.9 || kt[j] <= 0.8;
		// jZ: eşyanın belirdiği kolon (ağaç: ilk kolon; insan: bulunduğu kolon)
		const puan = (kutu3: [number, number, number, number, number, number], cizgiCeza = 3, jZ?: number) => {
			let ceza = 0;
			const j = jZ ?? yakinKolon((kutu3[0] + kutu3[1]) / 2);
			Ps.forEach((P, k) => {
				if (!gorunur(k, j)) return;
				const r0 = ekranKutu(P, ...kutu3);
				// 30 px güvenlik payı: etiketler eşyaya göre yeniden kurulunca ve kamera aşamaları arasında birkaç px oynar
				const r = {x0: r0.x0 - 30, y0: r0.y0 - 30, x1: r0.x1 + 30, y1: r0.y1 + 30};
				// kadraj dışına taşma hafif (kenarda kesik ağaç olağan), tamamen dışarıda kalma ağır
				if (r.x1 < 80 || r.x0 > 1840) ceza += 50;
				else if (r.x0 < 30 || r.x1 > 1890 || r.y0 < 70) ceza += 60;
				// yazı kutusuna değmek kesin yasak (100); ince kılavuz çizgisinin üstünden geçmesi hafif (3)
				for (const q of [...eng[k].kutular, ...dolu[k]]) if (r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0) ceza += 100;
				for (const s of eng[k].cizgiler) if (cizgiDortgen(s, r)) ceza += cizgiCeza;
			});
			return ceza;
		};
		const cezalar: number[] = [];
		const ayir = (kutu3: [number, number, number, number, number, number]) => Ps.forEach((P, k) => dolu[k].push(ekranKutu(P, ...kutu3)));
		// saçak 0,35 m + 0,4 m pay: ağaç tepesi saçağa / duvara girmez
		const evlerden = (x0: number, x1: number) => ol.every((o, i) => x1 < o.x0 - siraGen(kolonlar, i, -1) - 0.8 || x0 > o.x1 + siraGen(kolonlar, i, 1) + 0.8);
		// ağaç: tepe yarıçapı R = o, yükseklik 3,6·o; kesit yüzünün (z = 0) önüne ve saçaklara girmez
		const agacAday = (yan: -1 | 1) => {
			const c: {x: number; z: number; o: number; j: number; kutu: [number, number, number, number, number, number]}[] = [];
			for (const o of [1.3, 1.05, 0.85, 0.65])
				for (const ara2 of [0.2, 0.8, 1.6, 2.6, 3.8, 5.2, 7.0, 9.0])
					for (const z of [-(o + 0.15), -L / 2, -L + 0.4]) {
						const x = yan < 0 ? ol[0].x0 - 0.45 - ara2 - o : ol[n - 1].x1 + 0.45 + ara2 + o;
						if (x - o < xSol + 0.2 || x + o > xSag - 0.2 || !evlerden(x - o, x + o)) continue;
						c.push({x, z, o, j: kt.indexOf(Math.min(...kt)), kutu: [x - o, x + o, 0, 3.6 * o + 0.07, z - o, z + o]});
					}
			return c;
		};
		const sec = <T extends {kutu: [number, number, number, number, number, number]}>(adaylar: T[], ek: (a: T) => number = () => 0, cizgiCeza = 3) => {
			let en: T | null = null;
			let enP = Infinity;
			for (const a of adaylar) {
				const pp = puan(a.kutu, cizgiCeza, (a as {j?: number}).j) + ek(a);
				if (pp < enP) {
					enP = pp;
					en = a;
				}
				if (pp === 0) break;
			}
			if (en) ayir(en.kutu);
			cezalar.push(enP);
			return en;
		};
		// evlerin arasındaki boşlukta küçük ağaç (saçaklardan 0,45 m uzak, saçak altında kalır)
		const boslukAday = () => {
			const c: {x: number; z: number; o: number; j: number; kutu: [number, number, number, number, number, number]}[] = [];
			for (let i = 0; i + 1 < n; i++) {
				const x = (ol[i].x1 + ol[i + 1].x0) / 2;
				for (const o of [0.7, 0.55])
					for (const z of [-(o + 0.15), -L / 2, -L + 0.4]) {
						if (!evlerden(x - o, x + o)) continue;
						c.push({x, z, o, j: kt.indexOf(Math.min(...kt)), kutu: [x - o, x + o, 0, 3.6 * o + 0.07, z - o, z + o]});
					}
			}
			return c;
		};
		// ikinci ağaç ilkinin karşısında; yer yoksa evler arasında ya da aynı tarafta (ilkine değmeden)
		const hepsi = [...agacAday(-1), ...agacAday(1), ...boslukAday()];
		const ortaX = (ol[0].x0 + ol[n - 1].x1) / 2;
		// evin arkasında kalıp yarısı örtülen ağaç "ısırılmış" görünür: evle ekranda üst üste gelmesi eksi puan (yalnız ağaç)
		const ortusme = (kutu3: [number, number, number, number, number, number], jA?: number) => {
			let c = 0;
			const j = jA ?? kt.indexOf(Math.min(...kt));
			Ps.forEach((P, k) => {
				if (!gorunur(k, j)) return;
				const r0 = ekranKutu(P, ...kutu3);
				for (const [i, o] of ol.entries()) {
					if (!gorunur(k, i)) continue;
					const e = ekranKutu(P, o.x0 - 0.4, o.x1 + 0.4, 0, o.katUst + o.ustH + (W / 2) * 0.62 + 0.3, -L, 0);
					// ağacın evin ARKASINDA kalan kısmı (tepe, evin arkasında örtülür) ağır ceza
					if (r0.x0 < e.x1 && r0.x1 > e.x0 && r0.y0 < e.y1 && r0.y1 > e.y0 && kutu3[5] < -L + 0.2) c += 40;
					else if (r0.x0 < e.x1 && r0.x1 > e.x0 && r0.y0 < e.y1 && r0.y1 > e.y0) c += 25;
				}
			});
			return c;
		};
		const ilk = sec(hepsi, (a) => ortusme(a.kutu));
		// ikinci: ilkine 3B'de değmeyen en temiz yer; ilkinin tarafındaysa küçük eksi puan (iki yana dağılsın)
		// ikinci ağaç en yakın evle birlikte belirir (sıkışık açılış kadrajında yer aramaz)
		const ikinci = sec(
			hepsi.filter((a) => !ilk || Math.abs(a.x - ilk.x) > a.o + ilk.o + 0.4).map((a) => ({...a, j: yakinKolon(a.x)})),
			(a) => ortusme(a.kutu, a.j) + (ilk && Math.sign(a.x - ortaX) === Math.sign(ilk.x - ortaX) ? 2 : 0),
		);
		const agaclar = [ilk, ikinci].filter((a): a is NonNullable<typeof a> => !!a);
		// ölçek insanı: önce çimende, olmazsa zemin kat odasında (kapı önü), olmazsa bodrumda
		const insanAday: {k: V3; kutu: [number, number, number, number, number, number]}[] = [];
		for (const yan of [-1, 1] as const)
			for (const ara2 of [0.5, 1.2, 2.2, 3.4])
				for (const z of [-0.6, -1.6]) {
					const x = yan < 0 ? ol[0].x0 - 0.45 - ara2 : ol[n - 1].x1 + 0.45 + ara2;
					if (x < xSol + 0.4 || x > xSag - 0.4 || !evlerden(x - 0.3, x + 0.3)) continue;
					insanAday.push({k: [x, 0.065, z], kutu: [x - 0.3, x + 0.3, 0.065, 1.9, z - 0.3, z + 0.3]});
				}
		ol.forEach((o) => {
			const cxo = (o.x0 + o.x1) / 2;
			// odanın iki yarısı da aday (kılavuz odanın ortasına iniyorsa insan karşı yarıda durur); masa z −L+0,85…−L+1,55'te, insan önde
			for (const dx of [1.6, 0.4, -0.7, -1.7]) insanAday.push({k: [cxo + dx, o.katUst + 0.005, -1.0], kutu: [cxo + dx - 0.3, cxo + dx + 0.3, o.katUst, o.katUst + 1.85, -1.3, -0.7]});
		});
		// insanın üstünden kılavuz geçmesi ağaçtakinden ağır (insan küçük ve önde; çizgi onu kesiyor gibi görünür)
		const insan = sec(insanAday, () => 0, 40);
		// eslint-disable-next-line no-console
		if (denetimAcik()) console.log('DENETIMESYA ' + JSON.stringify({cezalar}));
		// ağaçlar kolonların dışında durur: ilk kolonla birlikte belirir (sonra gelen evin yanı boş toprak kalmasın)
		// ağaçlar kolonların dışında durur: ilk kolonla birlikte belirir (sahne başında arsa boş kalmasın)
		const ilkKolon = kt.indexOf(Math.min(...kt));
		return {agaclar, insan, insanJ: insan ? yakinKolon(insan.k[0]) : 0};
	};
	type EsyaYer = NonNullable<ReturnType<typeof esyaSec>>;
	const esyaListe = (es: EsyaYer) => [...es.agaclar.map((a) => ({k3: a.kutu, j: a.j})), ...(es.insan ? [{k3: es.insan.kutu, j: es.insanJ}] : [])];
	// her kamera aşamasındaki eşya kutusu, içerik kutusuna göre oranlanıp son kadraja taşınır (etiket satırları da
	// içerik kutusuna göre sabit): hangi aşamada olursa olsun satır eşyaya binmez
	const engelHesap = (es: EsyaYer) => {
		const kSon = kutuKur(Pson);
		const engel: {x0: number; y0: number; x1: number; y1: number}[] = [];
		anlar.forEach((an2) => {
			const P = kameraAn(an2);
			const kk = kutuKur(P);
			for (const e of esyaListe(es)) {
				if (!(an2.t >= kt[e.j] + 0.9 || kt[e.j] <= 0.8)) continue;
				const r = ekranKutu(P, ...e.k3);
				const fx = (v: number) => kSon.x0 + ((v - kk.x0) / Math.max(1, kk.x1 - kk.x0)) * (kSon.x1 - kSon.x0);
				const fy = (v: number) => kSon.y0 + ((v - kk.y0) / Math.max(1, kk.y1 - kk.y0)) * (kSon.y1 - kSon.y0);
				engel.push({x0: Math.min(fx(r.x0), r.x0) - 16, y0: fy(r.y0) - 16, x1: Math.max(fx(r.x1), r.x1) + 16, y1: fy(r.y1) + 16});
			}
		});
		return engel;
	};
	// son durum ölçümü: her kamera aşamasında (eşya görünürken) etiket kutusu × eşya ve kılavuz × eşya
	const carpSay = (es: EsyaYer) => {
		let kutuCarp = 0;
		let cizgiCarp = 0;
		anlar.forEach((an2) => {
			const P = kameraAn(an2);
			const e2 = etiketEngelleri(P);
			for (const e of esyaListe(es)) {
				if (!(an2.t >= kt[e.j] + 0.9 || kt[e.j] <= 0.8)) continue;
				const r = ekranKutu(P, ...e.k3);
				kutuCarp += e2.kutular.filter((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0).length;
				cizgiCarp += e2.cizgiler.filter((c) => cizgiDortgen(c, r)).length;
			}
		});
		return {kutuCarp, cizgiCarp};
	};
	// eşya ↔ etiket karşılıklı turlar: eşya yerini seçer, etiketler eşyaya yol verir; yazı kutusu çakışması
	// kalmayan ilk düzen alınır (en çok 4 tur; kalmazsa en az çakışan)
	let esyaYerleri: ReturnType<typeof esyaSec> = onbellek ? onbellek.es : esyaSec();
	if (!onbellek && esyaYerleri && !kamera) {
		let enIyi = {es: esyaYerleri, sab: sabitler, c: {kutuCarp: Infinity, cizgiCarp: Infinity}};
		for (let tur = 0; tur < 4; tur++) {
			sabitler = sabitKur(engelHesap(esyaYerleri));
			const c = carpSay(esyaYerleri);
			if (c.kutuCarp * 100 + c.cizgiCarp < enIyi.c.kutuCarp * 100 + enIyi.c.cizgiCarp) enIyi = {es: esyaYerleri, sab: sabitler, c};
			if (c.kutuCarp === 0 && c.cizgiCarp === 0) break;
			esyaYerleri = esyaSec() ?? esyaYerleri;
		}
		esyaYerleri = enIyi.es;
		sabitler = enIyi.sab;
		// eslint-disable-next-line no-console
		if (denetimAcik()) console.log('DENETIMSON ' + JSON.stringify(enIyi.c));
	}
	if (!onbellek) YERLESIM_ONBELLEK.set(onbellekAnahtar, {sab: sabitler, es: esyaYerleri});
	// anlık toprak parçaları: henüz çizilmemiş kolonun yeri komşu toprakla tek parça (dikiş / kazı izi kalmaz)
	const topraklar: [number, number, number, boolean][] = [];
	{
		let sol2 = xSol;
		ol.forEach((o, i) => {
			if (kolonU[i] <= 0) return;
			const kil = !!kolonlar[i].kil;
			const dolgu = !!kolonlar[i].dolgu && kolonlar[i].tip === 'serit';
			const tas = (o.fw - o.wt) / 2;
			const k0 = o.x0 - tas - 0.6;
			const k1 = o.x1 + tas + 0.6;
			topraklar.push([sol2, k0, tabanY, kil]);
			topraklar.push([k0, o.x0 - tas, -o.D, kil]);
			if (!dolgu) {
				topraklar.push([o.x0 - tas, o.x0 - 0.01, -o.D + 0.31, kil]);
				topraklar.push([o.x1 + 0.01, o.x1 + tas, -o.D + 0.31, kil]);
			}
			topraklar.push([o.x1 + tas, k1, -o.D, kil]);
			sol2 = k1;
		});
		const sonKil = [...kolonlar].reverse().find((_, j) => kolonU[n - 1 - j] > 0)?.kil ?? kolonlar[n - 1]?.kil;
		topraklar.push([sol2, xSag, tabanY, !!sonKil]);
	}
		// yatay çizgi parçaları: [x0, x1] boyunca, görünen evlerin iç HAVASI (bodrum odası, sürünme boşluğu) hariç
		const cizgiParcalari = (x0: number, x1: number, d: number) => {
			const atla = ol
				.map((o, i) => {
					if (kolonU[i] <= 0) return null;
					const k = kolonlar[i];
					const hava = k.tip === 'bodrum' ? d < o.D - 0.4 : k.tip === 'surunme' ? d < 0.15 : false;
					return hava ? ([o.x0 + o.wt + 0.01, o.x1 - o.wt - 0.01] as [number, number]) : null;
				})
				.filter((q): q is [number, number] => !!q)
				.sort((a, b) => a[0] - b[0]);
			const parca: [number, number][] = [];
			let bas3 = x0;
			for (const [a, b] of atla) {
				if (b <= bas3 || a >= x1) continue;
				if (a > bas3) parca.push([bas3, Math.min(a, x1)]);
				bas3 = Math.max(bas3, b);
			}
			if (bas3 < x1) parca.push([bas3, x1]);
			return parca;
		};
		const ustCz = React.useContext(CizimIlerleme);
		// dışarıdan açılış: 1 = ev kapalı, 0 = kesit açık
		const disU = p.dis ? 1 - yumusat(ara(sn, [p.dis.acilis, p.dis.acilis + 1.2], [0, 1])) : 0;
		const cimRenk = p.dis?.kar ? '#f4f5f2' : '#a9b98d';
		// yaygın cevap yazısı gelince kolon başlıkları söner ve geri gelmez (üst şeritte iki yazı üst üste gelmesin)
		const cevapOp = p.cevap ? yumusat(ara(sn, [p.cevap.t, p.cevap.t + 0.5], [0, 1])) * (p.cevap.bitis === undefined ? 1 : ara(sn, [p.cevap.bitis, p.cevap.bitis + 0.5], [1, 0])) : 0;
		return (
		<Sahne3D
			sn={sn}
			kamera={kam}
			zemin={false}
			sis={[d * 2.2, d * 4]}
			golgeAlan={Math.max(14, genislik)}
			isik={[-18, 30, 34]}
			capalar={etkinCapalar}
			ust={(an, izd, capaGorunurluk) => {
				// içerik kutusu (ekran): toprak kesitinin görünen kısmı değil, yapılar + don hattı ucu
				const kutu0 = kutuKur(izd);
				// yakın planda içerik kutusu ekranı aşar: etiket sütunları ekranın içinde kalsın diye kutu ekrana kırpılır
				// (taşma arttıkça yumuşak geçiş; olağan kadrajda değişiklik yok)
				const kutu = (() => {
					if (!p.yakin?.length) return kutu0;
					const kenar = Math.min(620, enUzunPx + 150);
					const hedef = {x0: Math.max(kutu0.x0, kenar), x1: Math.min(kutu0.x1, 1920 - kenar), y0: Math.max(kutu0.y0, 150), y1: Math.min(kutu0.y1, 880)};
					const tasma = Math.max(kenar - kutu0.x0, kutu0.x1 - (1920 - kenar), 150 - kutu0.y0, kutu0.y1 - 880);
					const w = Math.min(1, Math.max(0, tasma / 150));
					if (w <= 0) return kutu0;
					return {x0: kutu0.x0 + (hedef.x0 - kutu0.x0) * w, x1: kutu0.x1 + (hedef.x1 - kutu0.x1) * w, y0: kutu0.y0 + (hedef.y0 - kutu0.y0) * w, y1: kutu0.y1 + (hedef.y1 - kutu0.y1) * w};
				})();
				const ciz: React.ReactNode[] = [];
				if (zg) {
					const donD = p.donHatti?.derinlik ?? Math.max(0, ...kolonlar.map((k) => k.don ?? 0));
					const donU = p.donHatti?.t === undefined ? 1 : yumusat(ara(sn, [p.donHatti.t, p.donHatti.t + 1.2], [0, 1]));
					// bantlar: bütün toprak genişliği, görünen evlerin içi hariç (tek parça; kolon gelmeden önce yarım kalmaz).
					// belirmekte olan kolonun yerinde bant kolon çizildikçe söner.
					const bantlar: [number, number, number][] = [];
					{
						let bas2 = xSol;
						ol.forEach((o, i) => {
							if (kolonU[i] <= 0) return;
							bantlar.push([bas2, o.x0, 1]);
							if (kolonU[i] < 1) bantlar.push([o.x0, o.x1, 1 - kolonU[i]]);
							bas2 = o.x1;
						});
						bantlar.push([bas2, xSag, 1]);
					}
					const dortgen = (a: number, b: number, d0: number, d1: number) => {
						const q = [izd([a, -d0, 0.02]), izd([b, -d0, 0.02]), izd([b, -d1, 0.02]), izd([a, -d1, 0.02])];
						return q.map((v) => `${v.x},${v.y}`).join(' ');
					};
					ciz.push(
						<svg key="zng" width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
							<defs>
								<pattern id="donTarama" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
									<line x1="0" y1="0" x2="0" y2="14" stroke="#5b8fc2" strokeWidth="2.2" />
								</pattern>
							</defs>
							{bantlar.flatMap(([a2, b2, op], k) => {
								// kolon bölgeleri: komşu iki evin ortası sınır; her bölgede o evin don derinliği
								const sinir = [xSol, ...ol.slice(0, -1).map((o, i) => (o.x1 + ol[i + 1].x0) / 2), xSag];
								return ol.map((_, i) => {
									const z0 = Math.max(a2, sinir[i]);
									const z1 = Math.min(b2, sinir[i + 1]);
									if (z1 <= z0) return null;
									// gelmemiş evin bölgesi en yakın görünen evin derinliğini alır (derinlik önceden belli olmasın)
									let iz = i;
									if (kolonU[i] <= 0) {
										const gorunen = ol.map((_, j) => j).filter((j) => kolonU[j] > 0);
										if (gorunen.length) iz = gorunen.reduce((en, j) => (Math.abs(j - i) < Math.abs(en - i) ? j : en), gorunen[0]);
									}
									const d0 = kolonlar[iz].don ?? p.donHatti?.derinlik ?? 0;
									const d = kolonlar[i].kaya && kolonU[i] > 0 ? Math.min(d0, ol[i].D) : d0;
									return (
										<React.Fragment key={`bt${k}-${i}`}>
											<polygon points={dortgen(z0, z1, 0, 0.32)} fill="#5a3f26" opacity={0.42 * op} />
											{d > 0 ? <polygon points={dortgen(z0, z1, 0, d)} fill="#9cc3e6" opacity={0.55 * donU * op} /> : null}
											{d > 0 ? <polygon points={dortgen(z0, z1, 0, d)} fill="url(#donTarama)" opacity={0.6 * donU * op} /> : null}
										</React.Fragment>
									);
								});
							})}
						</svg>,
					);
				}
				// kolonun kendi don hattı: yalnız o evin altında
				kolonlar.forEach((k, i) => {
					if (k.don === undefined) return;
					const kx0 = ol[i].x0 - (i > 0 ? ARA / 2 - 0.05 : 1.4);
					const kx1 = ol[i].x1 + (i < n - 1 ? ARA / 2 - 0.05 : 1.4);
					const kd = k.don;
					ciz.push(
						<svg key={`kdon${i}`} width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: kolonU[i] * (k.donT === undefined ? 1 : yumusat(ara(sn, [k.donT, k.donT + 0.8], [0, 1])))}}>
							{cizgiParcalari(kx0, kx1, kd).map(([q0, q1], j) => {
								const a = izd([q0, -kd, 0.03]);
								const b = izd([q1, -kd, 0.03]);
								return <line key={j} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={PAFTA.redline} strokeWidth={3} strokeDasharray="16 10" />;
							})}
						</svg>,
					);
				});
				// don hattı: bütün kesit boyunca kesikli kırmızı çizgi (soldan sağa çizilerek gelir)
				if (p.donHatti) {
					const u = (p.donHatti.t === undefined ? 1 : yumusat(ara(sn, [p.donHatti.t, p.donHatti.t + 0.8], [0, 1]))) * cizgiKapi;
					const ucX = cizgiX0 + (cizgiX1 - cizgiX0) * u;
					ciz.push(
						<svg key="don" width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: u}}>
							{cizgiParcalari(cizgiX0, cizgiX1, p.donHatti.derinlik).map(([q0, q1], k) => {
								if (q0 >= ucX) return null;
								const a = izd([q0, -p.donHatti!.derinlik, 0.03]);
								const b = izd([Math.min(q1, ucX), -p.donHatti!.derinlik, 0.03]);
								return <line key={k} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={PAFTA.redline} strokeWidth={3} strokeDasharray="16 10" />;
							})}
						</svg>,
					);
				}
		if (p.su) {
				const u = (p.su.t === undefined ? 1 : yumusat(ara(sn, [p.su.t, p.su.t + 0.8], [0, 1]))) * cizgiKapi;
				// su dolgusu: çizgiden en derin temelin altına kadar, evlerin iç havası hariç (suyun duvarı sardığı görünsün)
				{
					const dAlt = Math.max(...ol.map((o) => o.D)) + 0.3;
					ciz.push(
						<svg key="suDolgu" width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: u}}>
							{cizgiParcalari(xSol + 0.3, xSag - 0.3, p.su.derinlik).map(([q0, q1], k) => {
								const q = [izd([q0, -p.su!.derinlik, 0.02]), izd([q1, -p.su!.derinlik, 0.02]), izd([q1, -dAlt, 0.02]), izd([q0, -dAlt, 0.02])];
								return <polygon key={k} points={q.map((v) => `${v.x},${v.y}`).join(' ')} fill="#5f9ad6" opacity={0.3} />;
							})}
						</svg>,
					);
				}
					const a = izd([cizgiX0, -p.su.derinlik, 0.03]);
					const b = izd([cizgiX1, -p.su.derinlik, 0.03]);
					ciz.push(
						<svg key="su" width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: u}}>
							{cizgiParcalari(cizgiX0, cizgiX1, p.su.derinlik).map(([q0, q1], k) => {
								const a2 = izd([q0, -p.su!.derinlik, 0.03]);
								const b2 = izd([q1, -p.su!.derinlik, 0.03]);
								return <line key={k} x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} stroke={PAFTA.mavi} strokeWidth={3} />;
							})}
							{[0.2, 0.5, 0.8].filter((f) => cizgiParcalari(cizgiX0, cizgiX1, p.su!.derinlik).some(([q0, q1]) => { const xf = cizgiX0 + (cizgiX1 - cizgiX0) * f; return xf > q0 + 0.3 && xf < q1 - 0.3; })).map((f) => {
								const x = a.x + (b.x - a.x) * f;
								const y = a.y + (b.y - a.y) * f;
								return <path key={f} d={`M ${x - 12} ${y - 14} L ${x + 12} ${y - 14} L ${x} ${y - 2} Z`} fill={PAFTA.mavi} />;
							})}
						</svg>,
					);
				}
				// derinlik ölçüsü: kolonun sol dış yüzünün 1,4 m solunda, zeminden temel tabanına
				if (p.olcu) {
					const i = Math.min(n - 1, Math.max(0, p.olcu.kolon ?? 0));
					const o = ol[i];
					const u = p.olcu.t === undefined ? 1 : yumusat(ara(sn, [p.olcu.t, p.olcu.t + 0.8], [0, 1]));
					const x = olcuX(i);
					const a = izd([x, 0, 0.03]);
					const b = izd([x, -olcuD(i), 0.03]);
					const yz = a.y + (b.y - a.y) * u;
					ciz.push(
						<svg key="olcu" width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: u}}>
							<line x1={a.x} y1={a.y} x2={a.x} y2={yz} stroke={PAFTA.grafit} strokeWidth={2} />
							<line x1={a.x - 12} y1={a.y} x2={a.x + 12} y2={a.y} stroke={PAFTA.grafit} strokeWidth={2} />
							<line x1={a.x - 12} y1={yz} x2={a.x + 12} y2={yz} stroke={PAFTA.grafit} strokeWidth={2} />
						</svg>,
					);
					// iki ev arasındaki ölçünün yazısı çubuğa yaslı, dikey (teknik çizim ölçü yazısı gibi)
					if (n > 1)
						ciz.push(
							<div key="olcuY" style={{position: 'absolute', left: olcuSag(i) ? a.x + 16 : undefined, right: olcuSag(i) ? undefined : 1920 - a.x + 16, top: (a.y + b.y) / 2, transform: 'translateY(-50%) rotate(180deg)', writingMode: 'vertical-rl', opacity: ara(sn, [(p.olcu.t ?? 0) + 0.6, (p.olcu.t ?? 0) + 1.1], [0, 1]), whiteSpace: 'nowrap', fontFamily: TEKNIK, fontWeight: 600, fontSize: 22, color: PAFTA.grafit, background: 'rgba(250,249,246,0.92)', padding: '6px 1px'}}>
								{p.olcu.metin}
							</div>,
						);
				}
				// kolon başlıkları: kolonun altında, ekranda temel tabanının altında
				kolonlar.forEach((k, i) => {
					if (!k.baslik) return;
					const o = ol[i];
					const s = izd([(o.x0 + o.x1) / 2, o.katUst + o.ustH + 0.12 + (W / 2) * 0.62 + 0.85, 0.03]);
					ciz.push(
						<div key={`b${i}`} style={{position: 'absolute', left: s.x - 220, width: 440, top: Math.max(110, s.y - 44), textAlign: 'center', opacity: kolonU[i] * (p.yakin?.length ? ara(s.y - 44, [30, 110], [0, 1]) : 1) * (p.cevap ? 1 - yumusat(ara(sn, [p.cevap.t, p.cevap.t + 0.5], [0, 1])) : 1), fontFamily: TEKNIK, fontWeight: 700, fontSize: 32, color: PAFTA.grafit, whiteSpace: 'nowrap'}}>
							<span style={{padding: '2px 12px', background: 'rgba(250,249,246,0.95)'}}>{k.baslik}</span>
						</div>,
					);
				});
				// etiketler (dış sütun)
				const girdiler = sabitle(girdiKur(izd, capaGorunurluk));
				// taraf ve satır sırası sahnenin SON kadrajında bir kez kurulur: kamera kayarken / yeni ev girerken
				// etiketler yer değiştirmez (her karede ayrı arama sırayı zıplatıyordu)
				// işaretler: revizyon bulutu + delta
				let isaretNo = 0;
				const deltalar: {x: number; y: number}[] = [];
				const bulutlar: {x: number; y: number}[] = [];
				// delta üçgeni kılavuz çizgisinin KARŞI yanında (etiket soldaysa sağ üstte): kılavuz üçgenin içinden geçmesin
				const deltaYer = (s: {x: number; y: number}, yon?: string) => {
					const sag = yon !== 'sag';
					const adaylar = sag
						? [{x: s.x + 43, y: s.y - 43}, {x: s.x + 43, y: s.y + 43}, {x: s.x - 43, y: s.y - 43}, {x: s.x - 43, y: s.y + 43}]
						: [{x: s.x - 43, y: s.y - 43}, {x: s.x - 43, y: s.y + 43}, {x: s.x + 43, y: s.y - 43}, {x: s.x + 43, y: s.y + 43}];
					const yer = adaylar.find((a) => deltalar.every((q) => Math.hypot(q.x - a.x, q.y - a.y) > 70)) ?? adaylar[0];
					deltalar.push(yer);
					return yer;
				};
				for (const [ei, e] of (p.etiketler ?? []).entries()) {
					if (!e.isaret) continue;
					const [i, nokta] = capaNokta(e);
					void i;
					const s = izd(nokta);
					const u = yumusat(ara(sn, [e.t, e.t + 0.7], [0, 1])) * kolonU[i];
					isaretNo += 1;
					const dy = deltaYer(s, girdiler[ei]?.yon);
					const ortak = bulutlar.find((b) => Math.hypot(b.x - s.x, b.y - s.y) < 2 * 38 + 10);
					if (!ortak) bulutlar.push({x: s.x, y: s.y});
					ciz.push(
						<React.Fragment key={`is${isaretNo}`}>
							{ortak ? null : <RevizyonBulutu x={s.x} y={s.y} r={38} u={u} />}
							<Delta x={dy.x} y={dy.y} n={isaretNo} op={ara(u, [0.6, 1], [0, 1])} />
						</React.Fragment>,
					);
				}
					ciz.push(<KenarEtiketleri key="et" etiketler={girdiler} kutu={kutu} ustPay={ustPayi} altY={izd([0, tabanY, 0]).y} yasakY={yasakKur(izd)} />);
					// yaygın cevap: üstte ortada, sahnenin üstünde; iptal anında üstü soldan sağa kırmızı çizilir
					if (p.cevap) {
						const c = p.cevap;
						const op = yumusat(ara(sn, [c.t, c.t + 0.5], [0, 1])) * (c.bitis === undefined ? 1 : ara(sn, [c.bitis, c.bitis + 0.5], [1, 0]));
						if (op > 0) {
							const boy = 40;
							const w = c.metin.length * boy * 0.56 + 36;
							const u = c.iptal === undefined ? 0 : yumusat(ara(sn, [c.iptal, c.iptal + 0.5], [0, 1]));
							ciz.push(
								<div key="cevap" style={{position: 'absolute', left: 0, right: 0, top: 58, textAlign: 'center', opacity: op}}>
									<span style={{display: 'inline-block', padding: '6px 18px', background: 'rgba(250,249,246,0.94)', fontFamily: TEKNIK, fontWeight: 700, fontSize: boy, color: u > 0.5 ? '#8a8680' : PAFTA.grafit, whiteSpace: 'nowrap'}}>{c.metin}</span>
								</div>,
							);
							if (u > 0)
								ciz.push(
									<svg key="cevapIptal" width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
										<line x1={960 - w / 2} y1={92} x2={960 - w / 2 + w * u} y2={86} stroke={RENK.kirmizi} strokeWidth={6} strokeLinecap="round" />
									</svg>,
								);
						}
					}
				return <>{ciz}</>;
			}}
		>
				<AraToprak araliklar={topraklar} />
				{/* dışarıdan açılış: ön bahçe (kesit toprağının önünü örter) + kapalı cepheler; acilis'te saydamlaşır */}
				{disU > 0.002 ? (
					<>
						<Kutu b={[xSag - xSol, 0.065, 30]} k={[(xSol + xSag) / 2, 0, 15.01]} renk={cimRenk} cizgi={0} golgeAt={false} opak={disU} parla={p.dis?.kar ? '#4a4a47' : undefined} />
						{p.dis?.kar ? <KarYagisi sn={sn} x0={xSol + 4} x1={xSag - 4} u={disU} /> : null}
						{/* arka bahçe: kesit toprağının arkasından ufka (toprak bloğuyla hacim paylaşmaz) */}
						<Kutu b={[xSag - xSol + 40, 0.065, 40]} k={[(xSol + xSag) / 2, 0, -L - 0.61 - 20]} renk={cimRenk} cizgi={0} golgeAt={false} opak={disU} parla={p.dis?.kar ? '#4a4a47' : undefined} />
						{(() => {
							// komşular: açılışta görünen evlerin iki yanında (2,4 m ara) ve arka sırada; sonra gelen kolonlar açılıştan sonra belirir
							const g = kolonlar.map((_, i) => i).filter((i) => kt[i] <= 0.8);
							if (!g.length) return null;
							const sol0 = Math.min(...g.map((i) => ol[i].x0));
							const sag0 = Math.max(...g.map((i) => ol[i].x1));
							const kar = !!p.dis?.kar;
							return (
								<>
									<KomsuEv x={sol0 - 2.4 - 2.6} zOn={0.07} h={5.2} u={disU} kar={kar} />
									<KomsuEv x={sol0 - 2.4 - 5.2 - 2.4 - 2.6} zOn={0.07} h={2.8} u={disU} kar={kar} />
									<KomsuEv x={sag0 + 2.4 + 2.6} zOn={0.07} h={2.8} u={disU} kar={kar} />
									<KomsuEv x={sag0 + 2.4 + 5.2 + 2.4 + 2.6} zOn={0.07} h={5.2} u={disU} kar={kar} />
									<KomsuEv x={(sol0 + sag0) / 2 - 4.2} zOn={-L - 7} h={5.2} u={disU} kar={kar} />
									<KomsuEv x={(sol0 + sag0) / 2 + 4.6} zOn={-L - 7} h={2.8} u={disU} kar={kar} />
								</>
							);
						})()}
						{kolonlar.map((k, i) => {
							if (kolonU[i] <= 0) return null;
							const cx3 = (ol[i].x0 + ol[i].x1) / 2;
							return (
								<React.Fragment key={`dc${i}`}>
									<DisCephe k={k} o={ol[i]} u={disU * kolonU[i]} />
									{/* kapıya giden yol: bahçenin 1 cm üstünde */}
									<K a={[cx3 - 1.8, cx3 - 1.25, 0.075, 0.09, 0.13, 6]} renk="#d6d3cd" cizgi={0.3} golge={false} opak={disU * kolonU[i]} />
								</React.Fragment>
							);
						})}
					</>
				) : null}
				{/* dikiş vurgusu: bodrum döşemesinin duvara değdiği çizgi, odanın çevresinde (sol duvar → arka → sağ duvar) */}
			{p.dikisVurgu && kolonlar[Math.min(n - 1, p.dikisVurgu.kolon ?? 0)]?.tip === 'bodrum'
				? (() => {
						const i = Math.min(n - 1, p.dikisVurgu.kolon ?? 0);
						const o = ol[i];
						const u = yumusat(ara(sn, [p.dikisVurgu.t, p.dikisVurgu.t + 2.4], [0, 1])) * kolonU[i];
						if (u <= 0) return null;
						const y = -o.D + 0.4 + 0.03;
						const a0 = o.x0 + o.wt + 0.04;
						const a1 = o.x1 - o.wt - 0.04;
						const zb = -L + 0.2 + 0.04;
						const zf = -0.02;
						const seg: [V3, V3][] = [
							[[a0, y, zf], [a0, y, zb]],
							[[a0, y, zb], [a1, y, zb]],
							[[a1, y, zb], [a1, y, zf]],
						];
						const boy = seg.map(([a, b]) => Math.hypot(b[0] - a[0], b[2] - a[2]));
						let kalan = u * boy.reduce((s2, v) => s2 + v, 0);
						return seg.map(([a, b], k) => {
							const l = Math.min(boy[k], kalan);
							kalan -= l;
							if (l <= 0.001) return null;
							const f = l / boy[k];
							const e2: V3 = [a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f];
							return (
								<mesh key={`dv${k}`} position={[(a[0] + e2[0]) / 2, y, (a[2] + e2[2]) / 2]} userData={{denetim: {disi: true}}}>
									<boxGeometry args={[Math.max(0.05, Math.abs(e2[0] - a[0])), 0.05, Math.max(0.05, Math.abs(e2[2] - a[2]))]} />
									<meshBasicMaterial color="#e8892b" toneMapped={false} />
								</mesh>
							);
						});
					})()
				: null}
			{esyaYerleri ? (
				<>
					{/* çimen: dış toprak şeritlerinin üstünde, 5 mm boşlukla (toprak yüzüyle eş düzlem değil) */}
					{(() => {
						const c: [number, number][] = [];
						let bas4 = xSol;
						ol.forEach((o, i) => {
							if (kolonU[i] <= 0) return;
							c.push([bas4, o.x0 - 0.01]);
							bas4 = o.x1 + 0.01;
						});
						c.push([bas4, xSag]);
						return c.filter(([a, b]) => b - a > 0.05);
					})().map(([a, b], k) => (
							<Kutu key={`cm${k}`} b={[b - a - 0.02, 0.06, L + 0.58]} k={[(a + b) / 2, 0.005, -(L + 0.6) / 2]} renk={cimRenk} cizgi={0} />
						))}
					{/* ağaç ve ölçek insanı: etiketlere/kılavuzlara değmeyen yerde (esyaYerleri) */}
					{/* dış açılışta ağaç ve insan yok (komşu evlerin yerine düşerlerdi); kesit açılınca belirirler */}
						{esyaYerleri.agaclar.map((a, k) => (kolonU[a.j] * (1 - disU) > 0.02 ? <Agac key={`ag${k}`} k={[a.x, 0.065, a.z]} o={a.o * yumusat(kolonU[a.j] * (1 - disU))} /> : null))}
					{esyaYerleri.insan && kolonU[esyaYerleri.insanJ] > 0.6 && disU < 0.05 ? <Manken k={esyaYerleri.insan.k} don={0.5} renk="#d8c2a0" /> : null}
					{kolonlar.map((k, i) => {
						if (kolonU[i] < 0.999) return null;
						const o = ol[i];
						const cx2 = (o.x0 + o.x1) / 2;
						return (
							<group key={`es${i}`}>
								{k.tip === 'bodrum' && !k.komur ? (
									<>
										{/* kanepe sağ duvara yaslı, yüzü sola: merdivenin ayağı boş kalır */}
										<Mobilya tip="kanepe" k={[cx2 + 2.55 - 0.45, -o.D + 0.41, -L + 1.45]} don={-Math.PI / 2} />
										<Mobilya tip="lamba" k={[cx2 + 2.25, -o.D + 0.41, -0.45]} />
									</>
								) : null}
								<Mobilya tip="masa" k={[cx2 - 0.2, o.katUst + 0.005, -L + 1.2]} />
								{o.ustH > DUVAR_H + 0.1 ? <Mobilya tip="yatak" k={[cx2 + 0.9, o.katUst + DUVAR_H + 0.125, -L + 1.3]} /> : null}
							</group>
						);
					})}
				</>
			) : null}
			{kolonlar.map((k, i) =>
				kolonU[i] > 0 ? (
					<CizimIlerleme.Provider key={i} value={Math.min(ustCz, kolonU[i])}>
						<Kolon k={k} o={ol[i]} tabanY={tabanY} toprakCz={ustCz} siraSol={siraGen(kolonlar, i, -1)} siraSag={siraGen(kolonlar, i, 1)} />
					</CizimIlerleme.Provider>
				) : null,
			)}
		</Sahne3D>
	);
};
