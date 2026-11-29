/**
 * Bina kiti — sahne tipleri B: işaretli ev, malzeme blokları, nokta harita, vurgulu sıra,
 * sokak, kesit (yağmur/ıslaklık/ölçü), başlık kartı.
 */
import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import * as THREE from 'three';
import {KESIT, IslakDuvar, KesitEv, Yagmur} from '../noki/kesit';
import {Agac, Araba, BlokDuvar, Direk, EskiEv, type EvPencereleri, GunesEv, Kutu, KutuEv, P, RanchEv, Serit, Teller} from '../noki/parcalar';
import type {SahneBilesen} from './sahneler-a';
import {kameraBeklet, kameraOrnekle} from './sahne-cekirdegi';
import type {Anahtar} from '../noki/kamera';
import {KenarEtiketleri} from './sahneler-d';
import {Delta, RevizyonBulutu} from './pafta';
import {Etiket, Kimlik, KirmiziDaire, MONO, PAFTA, RENK, SERIF, Sahne3D, Sayi, TEKNIK, type V3, ara, tohumlu, useYazi, yumusat} from './temel';

type EvTip = 'kutu' | 'egimli' | 'kirma' | 'besik' | 'ranch';
const Ev: React.FC<{tip: EvTip; k: V3; h?: number; kar?: boolean; buz?: boolean; kisa?: boolean; leke?: number; baca?: boolean; pvc?: boolean; metalBoru?: boolean; kutuBaca?: boolean; tuglaOn?: boolean; tuglaTum?: boolean; pencereler?: EvPencereleri}> = ({tip, k, h, kar, buz, kisa, leke, baca, pvc, metalBoru, kutuBaca, tuglaOn, tuglaTum, pencereler}) =>
	tip === 'kutu' ? (
		<KutuEv k={k} w={5.4} d={6.0} h={h ?? 5.8} />
	) : tip === 'egimli' ? (
		<GunesEv k={k} w={5.4} d={6.0} hAlt={5.4} hUst={7.1} />
	) : tip === 'ranch' ? (
		<RanchEv k={k} />
	) : tip === 'kirma' ? (
		<EskiEv k={k} w={6.6} d={6.2} baca={baca} pvc={pvc} metalBoru={metalBoru} kutuBaca={kutuBaca} tuglaOn={tuglaOn} tuglaTum={tuglaTum} pencereler={pencereler} />
	) : (
		<EskiEv k={k} w={6.6} d={6.2} tip="beşik" kar={kar} buz={buz} o={kisa ? 0.3 : 0.9} yan={kisa ? 0.06 : 0.4} leke={leke} baca={baca} pvc={pvc} metalBoru={metalBoru} kutuBaca={kutuBaca} tuglaOn={tuglaOn} tuglaTum={tuglaTum} pencereler={pencereler} />
	);

// ================================================================ 6. İŞARETLİ EV
export type IsaretliEvP = {
	ev?: EvTip;
	/** kirma / besik: duvar başına pencere düzeni {on, sag, sol, arka}: normal | az | yok | camDuvar | cok. */
	pencereler?: EvPencereleri;
	/** t'de pencere düzeni bu hale geçer (ör. yan duvar boşalır). */
	pencereDegisim?: {t: number; pencereler: EvPencereleri};
	/** Sağ köşede küçük plan: evin her yüzündeki pencere sayısı sırayla yazılır, en azı vurgulanır; çevre = her yüzün baktığı şey. */
	sayim?: {t: number; on: number; sag: number; sol: number; arka: number; adim?: number; vurgu?: 'on' | 'sag' | 'sol' | 'arka'; cevre?: {on?: string; sag?: string; sol?: string; arka?: string}};
	/** Evin çevresinde N / E / S / W harfleri; kuzey = hangi yüz kuzeye bakar (varsayılan arka). ruzgar: hâkim rüzgârın geldiği yön (ok o yönden eve), soguk: soğuk taraf (harf mavi, altında etiket). */
	pusula?: {t: number; kuzey?: 'on' | 'arka' | 'sag' | 'sol'; ruzgar?: 'N' | 'E' | 'S' | 'W'; ruzgarEtiket?: string; soguk?: 'N' | 'E' | 'S' | 'W'; sogukEtiket?: string};
	/** Sağ yanda yakın komşu ev: duvarlar arası aralik (ft); t'de belirir. */
	komsu?: {t?: number; aralik: number};
	/** Beşik çatıda kar örtüsü / saçakta buz sırtı + sarkıtlar. */
	kar?: boolean;
	buz?: boolean;
	/** Beşik ev: kısa saçak (0,3 m) ve neredeyse çıplak kalkan kenarı (yeni ev). */
	kisaSacak?: boolean;
	/** Beşik ev: üst yan pencerenin köşesinden inen koyu yağmur izi, t'de aşağı uzar. */
	leke?: {t: number};
	/** kirma/besik: çatıdan çıkan tuğla baca / yan duvarda iki beyaz PVC kombi borusu. */
	baca?: boolean;
	pvc?: boolean;
	/** çatıdan çıkan metal baca borusu / yan duvarda sidingli şömine kutusu (kirma, besik). */
	metalBoru?: boolean;
	kutuBaca?: boolean;
	/** kirma/besik: ön duvar tek sıra tuğla kaplama (köşeden 0,6 m döner), yanlar ve arka siding. */
	tuglaOn?: boolean;
	/** kirma/besik: dört duvar tuğla (eski dolu tuğla ev görünümü). */
	tuglaTum?: boolean;
	/** n: 3D nokta (ev merkezine göre), r: piksel yarıçap, etiket: yan yazı. */
	isaretler: {t: number; n: V3; r?: number; etiket?: string; carpi?: boolean}[];
	/** yakın plan: t'de kamera n noktasına olcek × genel uzaklıktan bakar; n yoksa genel kadraja döner. */
	yakin?: {t: number; n?: V3; olcek?: number}[];
};

/** Evin kaba sınır kutusu (saçak dahil): etiketler bunun dışına yerleşir. */
const EV_KUTU: Record<EvTip, {w: number; d: number; h: number}> = {
	kutu: {w: 5.6, d: 6.2, h: 6.1},
	egimli: {w: 5.6, d: 6.2, h: 7.2},
	kirma: {w: 8.4, d: 8.0, h: 7.6},
	besik: {w: 8.4, d: 8.0, h: 7.6},
	ranch: {w: 10.3, d: 8.4, h: 4.5},
};

/** Ev ekranda nerede: 8 köşenin izdüşümü → piksel sınırları. */
const ekranKutusu = (tip: EvTip, izd: (n: V3) => {x: number; y: number}) => {
	const {w, d, h} = EV_KUTU[tip];
	const n = [-1, 1].flatMap((sx) => [0, h].flatMap((y) => [-1, 1].map((sz) => izd([(sx * w) / 2, y, (sz * d) / 2]))));
	return {x0: Math.min(...n.map((q) => q.x)), x1: Math.max(...n.map((q) => q.x)), y0: Math.min(...n.map((q) => q.y)), y1: Math.max(...n.map((q) => q.y))};
};

/** Kutulu etiket, ev siluetinin dışında bir sütunda; daireden sütuna kılavuz çizgi. */
const DisEtiket: React.FC<{ax: number; ay: number; r: number; x: number; y: number; yon: 'sol' | 'sag'; metin: string; op: number}> = ({ax, ay, r, x, y, yon, metin, op}) => {
	const aci = Math.atan2(y - ay, x - ax);
	const bx = ax + Math.cos(aci) * r;
	const by = ay + Math.sin(aci) * r;
	const uc = yon === 'sag' ? x + 24 : x - 24;
	const yazi = useYazi();
	return (
		<>
			<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
				<polyline points={`${bx},${by} ${x},${y} ${uc},${y}`} fill="none" stroke={RENK.yazi} strokeWidth={1.6} />
			</svg>
			<div
				style={{
					position: 'absolute',
					left: yon === 'sag' ? uc + 8 : undefined,
					right: yon === 'sol' ? 1920 - uc + 8 : undefined,
					top: y - 22,
					fontFamily: yazi,
					fontWeight: 700,
					fontSize: 28,
					lineHeight: '36px',
					color: RENK.yazi,
					opacity: op,
					whiteSpace: 'nowrap',
					padding: '4px 12px',
					background: 'rgba(250,249,246,0.95)',
				}}
			>
				{metin}
			</div>
		</>
	);
};

const EV_GENEL: Anahtar[] = [
	{t: 0, p: [11.5, 7.2, 19], h: [0, 3.6, 0]},
	{t: 12, p: [10.5, 7.0, 17.5], h: [0, 3.6, 0]},
];
/** isaretliEv yakın planı: genel bakış yönünden noktaya olcek × genel uzaklıkla; anahtarlar arasında kamera bekler. */
/** Komşu ev varken genel bakış: iki evin arasındaki boşluğun önünden, evin sağ yan duvarı komşunun arkasında kalmaz. */
const komsuGenel = (aralik: number): Anahtar[] => {
	const g = Math.max(aralik * 0.3048, 1.9);
	return [
		{t: 0, p: [3.3 + g + 2.4, 5.8, 14.5], h: [2.2, 2.9, -0.6], fov: 46},
		{t: 12, p: [3.3 + g + 2.0, 5.6, 13.6], h: [2.2, 2.9, -0.6], fov: 46},
	];
};
const evYakinKamera = (yakin: NonNullable<IsaretliEvP['yakin']>, sure: number, temel: Anahtar[] = EV_GENEL): Anahtar[] => {
	const genel = (t: number): Anahtar => {
		const u = Math.min(1, t / 12);
		const [a, b] = temel;
		return {t, p: [a.p[0] + (b.p[0] - a.p[0]) * u, a.p[1] + (b.p[1] - a.p[1]) * u, a.p[2] + (b.p[2] - a.p[2]) * u], h: a.h};
	};
	const anahtar = [...yakin].sort((x, y) => x.t - y.t).map((y): Anahtar => {
		const g = genel(y.t);
		if (!y.n) return g;
		const o = Math.min(1, Math.max(0.15, y.olcek ?? 0.4));
		return {t: y.t, p: [y.n[0] + (g.p[0] - g.h[0]) * o, y.n[1] + (g.p[1] - g.h[1]) * o, y.n[2] + (g.p[2] - g.h[2]) * o], h: y.n};
	});
	if (anahtar[0].t > 0.3) anahtar.unshift(genel(0));
	const yol = kameraBeklet(anahtar);
	const son = yol[yol.length - 1];
	return kameraOrnekle([...yol, {...son, t: Math.max(sure, son.t + 1)}]);
};

/** Köşe planı: ev bir kare, her yüzün yanında pencere sayısı sırayla, en azı kırmızı; dışında baktığı şey. */
const SayimPlani: React.FC<{sn: number; s: NonNullable<IsaretliEvP['sayim']>}> = ({sn, s}) => {
	const yazi = useYazi();
	const adim = s.adim ?? 0.9;
	const sira: ('on' | 'sag' | 'arka' | 'sol')[] = ['on', 'sag', 'arka', 'sol'];
	const sayilar = {on: s.on, sag: s.sag, sol: s.sol, arka: s.arka};
	const enAz = s.vurgu ?? sira.reduce((a, b) => (sayilar[b] < sayilar[a] ? b : a), 'on' as const);
	const op0 = ara(sn, [s.t, s.t + 0.5], [0, 1]);
	const C = {x: 1600, y: 330};
	const K = 150;
	const yer = {on: [C.x, C.y + K / 2 + 40], arka: [C.x, C.y - K / 2 - 40], sag: [C.x + K / 2 + 92, C.y], sol: [C.x - K / 2 - 92, C.y]} as const;
	const dis = {on: [C.x, C.y + K / 2 + 92], arka: [C.x, C.y - K / 2 - 92], sag: [C.x + K / 2 + 92, C.y + 52], sol: [C.x - K / 2 - 92, C.y + 52]} as const;
	return (
		<div style={{position: 'absolute', inset: 0, opacity: op0, fontFamily: yazi}}>
			<div style={{position: 'absolute', left: C.x - 250, top: C.y - 230, width: 500, height: 440, background: 'rgba(250,249,246,.94)', border: `2px solid ${PAFTA.grafit}`}} />
			<div style={{position: 'absolute', left: C.x - K / 2, top: C.y - K / 2, width: K, height: K, border: `4px solid ${PAFTA.grafit}`, background: '#efe9dc'}} />
			{sira.map((y, i) => {
				const t = s.t + 0.5 + i * adim;
				const o = ara(sn, [t, t + 0.4], [0, 1]);
				const vur = y === enAz && sn >= s.t + 0.5 + 4 * adim;
				return <React.Fragment key={y}>
					<div style={{position: 'absolute', left: yer[y][0] - 40, top: yer[y][1] - 30, width: 80, textAlign: 'center', fontFamily: MONO, fontSize: 48, fontWeight: 700, color: vur ? RENK.kirmizi : PAFTA.grafit, opacity: o}}>{sayilar[y]}</div>
					{s.cevre?.[y] ? <div style={{position: 'absolute', left: dis[y][0] - 80, top: dis[y][1] - 14, width: 160, textAlign: 'center', fontSize: 22, fontWeight: 700, color: PAFTA.grafitAcik, opacity: o}}>{s.cevre[y]}</div> : null}
				</React.Fragment>;
			})}
		</div>
	);
};

/** Ev çevresinde pusula. Sol üstte pusula gülü (yönler kameraya göre izdüşümden: harfler zemindeki gerçek yönü gösterir),
 *  kameranın gördüğü yüzlerin önünde zeminde harf; rüzgâr gülde ve (o yüz görünüyorsa) evin önünde üç mavi ok; soğuk taraf mavi. Ev 8,4 × 8 m. */
const EvPusulasi: React.FC<{sn: number; s: NonNullable<IsaretliEvP['pusula']>; izd: (v: V3) => {x: number; y: number}; kam: V3}> = ({sn, s, izd, kam}) => {
	const yazi = useYazi();
	const op = ara(sn, [s.t, s.t + 0.5], [0, 1]);
	const yuz = {on: [0, 1], arka: [0, -1], sag: [1, 0], sol: [-1, 0]} as const;
	const kz = yuz[s.kuzey ?? 'arka'];
	// yukarıdan (x sağ, z aşağı) saat yönü 90°: (x, z) → (-z, x)
	const yon = {N: [kz[0], kz[1]], E: [-kz[1], kz[0]], S: [-kz[0], -kz[1]], W: [kz[1], -kz[0]]} as Record<'N' | 'E' | 'S' | 'W', number[]>;
	const H = ['N', 'E', 'S', 'W'] as const;
	const nokta = (h: (typeof H)[number], m: number): V3 => [yon[h][0] * m, 0.1, yon[h][1] * m];
	// yüz görünür mü: dışa normal kameraya dönük
	const gorunur = (h: (typeof H)[number]) => {
		const f = nokta(h, 4.2);
		return yon[h][0] * (kam[0] - f[0]) + yon[h][1] * (kam[2] - f[2]) > 0.5;
	};
	const MAVI = '#4f7f96';
	const KOYU = '#2f5f76';
	const harf = (h: string, x: number, y: number, r: number, sog: boolean, o: number) => (
		<div key={h + x} style={{position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, lineHeight: `${2 * r}px`, textAlign: 'center', borderRadius: r, background: sog ? '#cfe1ea' : 'rgba(250,249,246,.94)', border: `3px solid ${sog ? MAVI : PAFTA.grafit}`, fontFamily: MONO, fontSize: r * 1.05, fontWeight: 700, color: sog ? KOYU : PAFTA.grafit, opacity: o}}>{h}</div>
	);
	// pusula gülü: ekranda zemin yönlerinin izdüşümü
	const G = {x: 190, y: 250};
	const R = 84;
	const m0 = izd([0, 0, 0]);
	const ekranYon = (h: (typeof H)[number]) => {
		const q = izd(nokta(h, 3));
		const L = Math.hypot(q.x - m0.x, q.y - m0.y) || 1;
		return [(q.x - m0.x) / L, (q.y - m0.y) / L];
	};
	const ru = s.ruzgar ? yumusat(ara(sn, [s.t + 0.8, s.t + 1.8], [0, 1])) : 0;
	const okCiz = (a: {x: number; y: number}, b: {x: number; y: number}, ara_: number, kal: number, key: string) => {
		const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
		const ex = (b.x - a.x) / L;
		const ey = (b.y - a.y) / L;
		return [-ara_, 0, ara_].map((k, i) => (
			<g key={key + i} stroke={MAVI} fill={MAVI} strokeWidth={kal} strokeLinecap="round">
				<line x1={a.x - ey * k} y1={a.y + ex * k} x2={b.x - ey * k - ex * 14} y2={b.y + ex * k - ey * 14} />
				<path d={`M ${b.x - ey * k} ${b.y + ex * k} L ${b.x - ey * k - ex * 22 - ey * 9} ${b.y + ex * k - ey * 22 + ex * 9} L ${b.x - ey * k - ex * 22 + ey * 9} ${b.y + ex * k - ey * 22 - ex * 9} Z`} stroke="none" />
			</g>
		));
	};
	const gulOk = s.ruzgar && ru > 0.02 ? (() => {
		const [dx, dy] = ekranYon(s.ruzgar);
		const a = {x: G.x + dx * (R + 70), y: G.y + dy * (R + 70)};
		const b0 = {x: G.x + dx * (R + 26), y: G.y + dy * (R + 26)};
		return okCiz(a, {x: a.x + (b0.x - a.x) * ru, y: a.y + (b0.y - a.y) * ru}, 12, 4, 'g');
	})() : null;
	// sahnedeki rüzgâr oku: o yüz görünüyorsa, başlangıcı kadraj güvenli alanında kalacak kadar kısa
	const sahneOk = s.ruzgar && ru > 0.02 && gorunur(s.ruzgar) ? (() => {
		const ic = (q: {x: number; y: number}) => q.x > 60 && q.x < 1860 && q.y > 140 && q.y < 820;
		let m = 9.5;
		while (m > 6.6 && !ic(izd(nokta(s.ruzgar!, m)))) m -= 0.2;
		if (m <= 6.6) return null;
		const a = izd(nokta(s.ruzgar!, m));
		const b0 = izd(nokta(s.ruzgar!, 5.0));
		return okCiz(a, {x: a.x + (b0.x - a.x) * ru, y: a.y + (b0.y - a.y) * ru}, 20, 5, 's');
	})() : null;
	return (
		<>
			{/* gül */}
			<div style={{position: 'absolute', left: G.x - R - 70, top: G.y - R - 60, width: 2 * R + 140, height: 2 * R + 182, background: 'rgba(250,249,246,.9)', border: `2px solid ${PAFTA.grafit}`, opacity: op}} />
			<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
				<circle cx={G.x} cy={G.y} r={R - 26} fill="none" stroke={PAFTA.grafitAcik} strokeWidth={2} />
				{H.map((h) => {
					const [dx, dy] = ekranYon(h);
					return <line key={h} x1={G.x} y1={G.y} x2={G.x + dx * (R - 30)} y2={G.y + dy * (R - 30)} stroke={h === 'N' ? RENK.kirmizi : PAFTA.grafitAcik} strokeWidth={h === 'N' ? 5 : 2} />;
				})}
				{gulOk}
				{sahneOk}
			</svg>
			{H.map((h) => {
				const [dx, dy] = ekranYon(h);
				return harf(h, G.x + dx * R, G.y + dy * R, 20, s.soguk === h, op);
			})}
			{s.soguk ? <div style={{position: 'absolute', left: G.x - 120, width: 240, top: G.y + R + 34, textAlign: 'center', fontFamily: yazi, fontSize: 22, fontWeight: 800, color: KOYU, opacity: ara(sn, [s.t + 0.6, s.t + 1.1], [0, 1])}}>{s.soguk} · {s.sogukEtiket ?? 'Cold side'}</div> : null}
			{s.ruzgar ? <div style={{position: 'absolute', left: G.x - 120, width: 240, top: G.y + R + (s.soguk ? 62 : 34), textAlign: 'center', fontFamily: yazi, fontSize: 22, fontWeight: 800, color: KOYU, opacity: ara(sn, [s.t + 1.4, s.t + 1.9], [0, 1])}}>{s.ruzgar} · {s.ruzgarEtiket ?? 'Prevailing wind'}</div> : null}
			{/* zeminde, görünen yüzlerin önünde */}
			{H.filter(gorunur).map((h) => {
				const q = izd(nokta(h, 5.6));
				if (q.x < 60 || q.x > 1860 || q.y < 140 || q.y > 820) return null;
				return harf(h, q.x, q.y, 26, s.soguk === h, op);
			})}
		</>
	);
};

export const IsaretliEv: SahneBilesen<IsaretliEvP> = ({sn, sure, p, kamera}) => {
	const tip = p.ev ?? 'kutu';
	const pafta = React.useContext(Kimlik) === 'pafta';
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? (p.yakin?.length ? evYakinKamera(p.yakin, sure, p.komsu ? komsuGenel(p.komsu.aralik) : EV_GENEL) : p.komsu ? komsuGenel(p.komsu.aralik) : EV_GENEL)}
			golgeAlan={14}
			ust={(an, izd) => {
				const kutu = ekranKutusu(tip, izd);
				const orta = (kutu.x0 + kutu.x1) / 2;
				const noktalar = p.isaretler.map((m, i) => ({m, i, s: izd(m.n), r: m.r ?? 46}));
				// sol/sağ sütun: daire hangi yarıdaysa; satırlar y'ye göre sıralı, en az 64 px aralık
				const yer = new Map<number, {x: number; y: number; yon: 'sol' | 'sag'}>();
				for (const yon of ['sol', 'sag'] as const) {
					const grup = noktalar.filter((q) => q.m.etiket && (yon === 'sol' ? q.s.x < orta - 40 : q.s.x >= orta - 40)).sort((a, b) => a.s.y - b.s.y);
					// sütun hem evin hem de bu taraftaki tüm dairelerin dışında: kutu daireye binmez
					const sutunX = yon === 'sag' ? Math.max(kutu.x1, ...grup.map((q) => q.s.x + q.r)) + 40 : Math.min(kutu.x0, ...grup.map((q) => q.s.x - q.r)) - 40;
					// sütun kadrajda kalır: en uzun etiket sığacak kadar içeride
					const enGenis = Math.max(0, ...grup.map((q) => (q.m.etiket ?? '').length * 15 + 60));
					const x = yon === 'sag' ? Math.min(sutunX, 1880 - enGenis) : Math.max(sutunX, 40 + enGenis);
					let son = -1e9;
					const ys: number[] = [];
					for (const q of grup) {
						const y = Math.max(130, q.s.y - q.r * 0.4, son + 64);
						son = y;
						ys.push(y);
					}
					// alt sınır (altyazı payı üstü): taşarsa bütün grup yukarı kayar
					const kay = Math.max(0, (ys[ys.length - 1] ?? 0) - 800);
					grup.forEach((q, j) => {
						let y = Math.max(110, ys[j] - kay);
						// sütun kadraja sığmak için içeri kaydıysa etiket kutusu dairenin üstüne binebilir: satırı dairenin altına al
						const kutuBas = yon === 'sag' ? x : x - enGenis;
						const kutuSon = yon === 'sag' ? x + enGenis : x;
						if (kutuSon > q.s.x - q.r - 12 && kutuBas < q.s.x + q.r + 12 && Math.abs(y - q.s.y) < q.r + 30) y = q.s.y + q.r + 34 > 790 ? q.s.y - q.r - 34 : q.s.y + q.r + 34;
						yer.set(q.i, {x, y, yon});
					});
				}
				return noktalar.map(({m, i, s, r}) => {
					const u = yumusat(ara(sn, [m.t, m.t + 0.6], [0, 1]));
					const e = yer.get(i);
					return (
						<React.Fragment key={i}>
							{pafta ? (
								<>
									<RevizyonBulutu x={s.x} y={s.y} r={r} u={u} />
									<Delta x={s.x - r * 1.12} y={s.y - r * 1.12} n={i + 1} op={ara(u, [0.6, 1], [0, 1])} />
									{m.carpi ? (
										<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: ara(u, [0.5, 1], [0, 1])}}>
											<g stroke={PAFTA.redline} strokeWidth={4} strokeLinecap="round">
												<line x1={s.x - r * 0.6} y1={s.y - r * 0.6} x2={s.x + r * 0.6} y2={s.y + r * 0.6} />
												<line x1={s.x + r * 0.6} y1={s.y - r * 0.6} x2={s.x - r * 0.6} y2={s.y + r * 0.6} />
											</g>
										</svg>
									) : null}
								</>
							) : (
								<KirmiziDaire x={s.x} y={s.y} r={r} u={u} carpi={m.carpi} />
							)}
							{m.etiket && e ? <DisEtiket ax={s.x} ay={s.y} r={r} {...e} metin={m.etiket} op={u} /> : null}
						</React.Fragment>
					);
				}).concat(p.sayim ? [<SayimPlani key="sayim" sn={sn} s={p.sayim} />] : []).concat(p.pusula ? [<EvPusulasi key="pusula" sn={sn} s={p.pusula} izd={izd} kam={an.p as V3} />] : []);
			}}
		>
			{p.komsu ? <group position={[6.6 + Math.max(p.komsu.aralik * 0.3048, 1.9), 0, 0]} scale={yumusat(ara(sn, [p.komsu.t ?? 0, (p.komsu.t ?? 0) + 0.6], [0.001, 1]))} userData={{denetim: {montaj: true, sinif: 'komsu'}}}><Ev tip="kirma" k={[0, 0, 0]} pencereler={{sol: 'normal'}} /></group> : null}
			<Ev tip={tip} k={[0, 0, 0]} kar={p.kar} buz={p.buz} kisa={p.kisaSacak} baca={p.baca} pvc={p.pvc} metalBoru={p.metalBoru} kutuBaca={p.kutuBaca} tuglaOn={p.tuglaOn} tuglaTum={p.tuglaTum} pencereler={p.pencereDegisim && sn >= p.pencereDegisim.t ? p.pencereDegisim.pencereler : p.pencereler} leke={p.leke ? yumusat(ara(sn, [p.leke.t, p.leke.t + 1.6], [0, 1])) : 0} />
		</Sahne3D>
	);
};

// ================================================================ 7. MALZEME BLOKLARI
export type MalzemeBloklariP = {
	sol: {etiket: string; adet: number};
	sag: {etiket: string; adet: number};
	carpan?: string;
	renk?: string;
	/** Belirme saniyeleri (anlatımla eşlemek için): sol grup, sağ grup, çarpan. */
	tSol?: number;
	tSag?: number;
	tCarpan?: number;
};

const BlokGrubu: React.FC<{adet: number; x: number; sn: number; t0: number; renk: string}> = ({adet, x, sn, t0, renk}) => {
	const bw = 0.8;
	const bd = 0.6;
	const bh = 0.36;
	const sutun = Math.max(1, Math.ceil(Math.sqrt(adet / 2)));
	const satir = Math.max(1, Math.ceil(adet / 2 / sutun));
	const katta = sutun * satir;
	const parcalar: React.ReactNode[] = [];
	for (let i = 0; i < adet; i++) {
		const kat = Math.floor(i / katta);
		const j = i % katta;
		const cx = (j % sutun) - (sutun - 1) / 2;
		const cz = Math.floor(j / sutun) - (satir - 1) / 2;
		const t = t0 + (i / Math.max(1, adet)) * 1.6;
		const u = yumusat(ara(sn, [t, t + 0.35], [0, 1]));
		if (u <= 0) continue;
		parcalar.push(
			<Kutu key={i} b={[bw, bh, bd]} k={[x + cx * (bw + 0.06), kat * (bh + 0.02) + (1 - u) * 1.2, cz * (bd + 0.06)]} renk={renk} cizgi={0.5} />,
		);
	}
	return <>{parcalar}</>;
};

export const MalzemeBloklari: SahneBilesen<MalzemeBloklariP> = ({sn, p, kamera}) => {
	const renk = p.renk ?? '#e6d3b3';
	const solX = -5.5;
	const sagX = 2.6;
	const tSol = p.tSol ?? 0.3;
	const tSag = p.tSag ?? 1.2;
	const tCarpan = p.tCarpan ?? 3.2;
	// kadraj blok sayısına göre: iki grubun en dış kenarı + etiket payı yatay görüş açısına sığar
	const grupYari = (adet: number) => (Math.max(1, Math.ceil(Math.sqrt(adet / 2))) * 0.86) / 2;
	const yari = Math.max(-solX + grupYari(p.sol.adet), sagX + grupYari(p.sag.adet)) + 2.2;
	const uz = Math.max(14, yari * 1.95);
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [-0.5, uz * 0.5, uz], h: [-1.4, 0.6, 0]},
				{t: 12, p: [-0.4, uz * 0.47, uz * 0.92], h: [-1.4, 0.6, 0]},
			]}
			golgeAlan={14}
			ust={(an, izd) => {
				// etiketler yığının ön yüzünün 0,9 m önünde (yazı blokların üstüne binmesin); çarpan iki yığının arasında
				const onZ = (adet: number) => (Math.max(1, Math.ceil(adet / 2 / Math.max(1, Math.ceil(Math.sqrt(adet / 2))))) * 0.66) / 2 + 0.9;
				const zOn = Math.max(onZ(p.sol.adet), onZ(p.sag.adet));
				const a = izd([solX, 0, zOn]);
				const b = izd([sagX, 0, zOn]);
				const c = izd([(solX + sagX) / 2, 2.4, 0]);
				return (
					<>
						<Sayi x={a.x} y={a.y + 30} deger={p.sol.etiket} op={ara(sn, [tSol + 0.1, tSol + 0.5], [0, 1])} boy={30} />
						<Sayi x={b.x} y={b.y + 30} deger={p.sag.etiket} op={ara(sn, [tSag, tSag + 0.4], [0, 1])} boy={30} />
						{p.carpan ? <Sayi x={c.x} y={c.y - 30} deger={p.carpan} op={ara(sn, [tCarpan, tCarpan + 0.5], [0, 1])} boy={64} renk={RENK.kirmizi} /> : null}
					</>
				);
			}}
		>
			<BlokGrubu adet={p.sol.adet} x={solX} sn={sn} t0={tSol} renk={renk} />
			<BlokGrubu adet={p.sag.adet} x={sagX} sn={sn} t0={tSag} renk={renk} />
		</Sahne3D>
	);
};

// ================================================================ 8. NOKTA HARİTA
/** Kaba ABD (48 eyalet) dış hattı: [boylam, enlem]. Görsel amaçlı, sınır doğruluğu iddiası yok. */
export const ABD: [number, number][] = [
	[-124.7, 48.4], [-117, 49], [-95.2, 49], [-89.6, 48], [-84.8, 46.6], [-83.5, 46.1], [-82.5, 43], [-79, 43.3], [-76.8, 43.6],
	[-75, 45], [-71.5, 45], [-69.2, 47.4], [-67.8, 47.1], [-67, 44.8], [-70, 43.7], [-70.6, 42.6], [-70, 41.7], [-71.9, 41.3],
	[-74, 40.6], [-74.2, 39.6], [-75.5, 38.9], [-75.9, 37.2], [-76.3, 36.9], [-75.5, 35.2], [-76.9, 34.6], [-78.5, 33.8],
	[-80, 32.6], [-81.4, 30.7], [-80.1, 26.9], [-80.4, 25.2], [-81.2, 25.2], [-81.8, 26.5], [-82.7, 27.9], [-82.8, 29.2],
	[-84, 30], [-85.4, 29.7], [-86.5, 30.4], [-88.5, 30.4], [-89.6, 30.2], [-89.3, 29], [-90.5, 29.1], [-92.3, 29.5],
	[-94, 29.7], [-95, 29.2], [-97.2, 27.8], [-97.4, 26], [-99.1, 26.4], [-100.5, 28.2], [-101.4, 29.8], [-102.4, 29.8],
	[-103.3, 29], [-104.5, 29.6], [-106.5, 31.8], [-108.2, 31.8], [-108.2, 31.3], [-111.1, 31.3], [-114.8, 32.5],
	[-117.1, 32.5], [-118.5, 34], [-120.6, 34.6], [-121.9, 36.6], [-122.5, 37.8], [-123.8, 39.8], [-124.2, 41.9],
	[-124.5, 43], [-124, 46.3],
];

/** Kaba Büyük Britanya dış hattı (İskoçya–Galler–İngiltere): [boylam, enlem]. Görsel amaçlı. */
export const BRITANYA: [number, number][] = [
	[-5.0, 58.6], [-3.1, 58.65], [-3.6, 58.1], [-4.0, 57.7], [-1.8, 57.6], [-2.1, 57.1], [-2.6, 56.4], [-2.5, 56.0],
	[-1.6, 55.6], [-1.2, 54.6], [-0.4, 54.3], [0.1, 53.6], [0.3, 53.1], [1.7, 52.7], [1.6, 52.0], [0.9, 51.6],
	[1.4, 51.3], [0.3, 50.8], [-1.0, 50.7], [-2.0, 50.6], [-3.4, 50.6], [-4.2, 50.3], [-5.7, 50.0], [-5.0, 50.6],
	[-4.5, 51.0], [-3.0, 51.2], [-3.4, 51.5], [-4.3, 51.6], [-5.3, 51.8], [-4.4, 52.3], [-4.1, 52.9], [-4.6, 53.3],
	[-3.1, 53.3], [-3.0, 53.8], [-3.2, 54.2], [-3.5, 54.6], [-3.0, 54.95], [-4.0, 54.8], [-4.9, 54.6], [-5.1, 55.0],
	[-4.9, 55.7], [-5.7, 55.3], [-5.5, 56.0], [-5.8, 56.5], [-6.2, 56.7], [-5.7, 57.3], [-5.8, 57.9],
];

/** Sadeleştirilmiş genel şehir dış hattı (gerçek bir şehrin sınırı değil; birim derece benzeri). */
export const SEHIR: [number, number][] = [
	[0.05, 1.0], [0.42, 0.93], [0.74, 0.74], [0.97, 0.38], [1.02, -0.04], [0.9, -0.44], [0.62, -0.78], [0.22, -0.98],
	[-0.2, -0.95], [-0.58, -0.8], [-0.88, -0.48], [-1.0, -0.06], [-0.94, 0.34], [-0.7, 0.7], [-0.36, 0.92],
];
/** Şehrin iç halka otoyolu (merkezi saran kapalı yol). */
export const SEHIR_HALKA: [number, number][] = Array.from({length: 24}, (_, i) => {
	const a = (i / 24) * Math.PI * 2;
	const r = 0.42 + 0.035 * Math.sin(a * 3 + 0.6);
	return [Math.cos(a) * r * 1.08, Math.sin(a) * r] as [number, number];
});
/** Harita tanımları: dış hat, merkez (boylam, enlem), ölçek (birim/derece), nokta aralığı (derece). */
const HARITALAR = {
	// kamera haritayı kadrajın ortasındaki ~%60'a sığdırır: iki yanda etiket sütunlarına yer kalır
	abd: {pol: ABD, merkez: [-96, 37] as [number, number], k: 0.62, adim: 0.55, kamera: [{t: 0, p: [0, 41, 25] as V3, h: [0, 0, -2.6] as V3}, {t: 14, p: [0, 39, 23.5] as V3, h: [0, 0, -2.6] as V3}]},
	sehir: {pol: SEHIR, merkez: [0, 0] as [number, number], k: 8.5, adim: 0.06, kamera: [{t: 0, p: [0, 30, 15.5] as V3, h: [0, 0, -0.6] as V3}, {t: 14, p: [0, 28.5, 14.6] as V3, h: [0, 0, -0.6] as V3}]},
	britanya: {pol: BRITANYA, merkez: [-2.5, 54.3] as [number, number], k: 2.1, adim: 0.13, kamera: [{t: 0, p: [2.0, 38, 15.5] as V3, h: [0.5, 0, -0.9] as V3}, {t: 14, p: [1.9, 36.5, 14.8] as V3, h: [0.5, 0, -0.9] as V3}]},
};

const icinde = (x: number, y: number, pol: [number, number][]) => {
	let ic = false;
	for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
		const [xi, yi] = pol[i];
		const [xj, yj] = pol[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ic = !ic;
	}
	return ic;
};

type Bolge = {lon?: [number, number]; lat?: [number, number]; poligon?: [number, number][]; t: number; etiket?: string; renk?: string; halka?: boolean};
export type NoktaHaritaP = {
	harita?: keyof typeof HARITALAR;
	/** Boylam ve/veya enlem aralığına ya da [lon, lat] çokgenine (eyalet sınırlarını izleyen bölge) göre bölgeler; t: belirme saniyesi.
	 *  İç içe bölgelerde nokta en küçük bölgeye düşer. */
	bolgeler: Bolge[];
	adim?: number;
};

type Nokta = {x: number; z: number; lon: number; lat: number; r: number};
/** Bölgenin sınırı var mı (kutu ya da çokgen); yoksa "bütün ülke" başlığıdır. */
const sinirli = (g: Bolge) => !!(g.lon || g.lat || g.poligon);
/** Nokta bölgenin içinde mi: çokgen verildiyse çokgen, yoksa kutu. */
const kapsar = (g: Bolge, lon: number, lat: number) =>
	g.poligon ? icinde(lon, lat, g.poligon) : (!g.lon || (lon >= g.lon[0] && lon < g.lon[1])) && (!g.lat || (lat >= g.lat[0] && lat < g.lat[1]));
/** Aynı sınır (aynı kutu ya da aynı çokgen) mı: ikinci kez verilen bölge ilkinin etiketini değiştirir. */
const sinirAnahtari = (g: Bolge) => JSON.stringify([g.lon ?? null, g.lat ?? null, g.poligon ?? null]);
const bolgeAlani = (g: Bolge) => {
	if (g.poligon) {
		let a = 0;
		for (let i = 0, j = g.poligon.length - 1; i < g.poligon.length; j = i++) a += (g.poligon[j][0] + g.poligon[i][0]) * (g.poligon[j][1] - g.poligon[i][1]);
		return Math.abs(a / 2);
	}
	return (g.lon ? g.lon[1] - g.lon[0] : 360) * (g.lat ? g.lat[1] - g.lat[0] : 180);
};
// sınırlı bölgeler (lon/lat verilmiş) önce: "bütün ülke" bölgesi listenin başında olsa da yalnız kalan noktaları alır
const bolgeBul = (n: Nokta, bolgeler: Bolge[]) => {
	const uyar = (g: Bolge) => kapsar(g, n.lon, n.lat);
	// koordinatsız bölge ("bütün ülke", "Not every year") nokta boyamaz: kalan noktaları koyulaştırınca gelecek
	// bölgelerin şekli önceden görünüyordu; onun etiketi haritanın üstünde başlık olur
	// iç içe kutularda nokta EN KÜÇÜK (en özel) kutuya düşer: güney İngiltere İngiltere'nin içindeyken kendi
	// noktası ve etiketi olur (2026-11-20: ilk eşleşen kazandığı için iç bölgenin etiketi dıştakinin yerine geçiyordu).
	// Aynı kutu iki kez verilirse ilki kalır (sonraki etiketi değiştirir).
	let en = -1;
	bolgeler.forEach((g, i) => {
		if (!sinirli(g) || !uyar(g)) return;
		if (en < 0 || bolgeAlani(g) < bolgeAlani(bolgeler[en]) - 1e-9) en = i;
	});
	return en;
};
const sinirsiz = (g: Bolge) => !sinirli(g);

/** Rengi verilmeyen bölgelerin sırayla aldığı renkler; bölge dışı noktalar ZEMIN_NOKTA rengindedir. */
const BOLGE_RENK = ['#b5523b', '#2f6f8f', '#d29a3a', '#5f8a4c', '#7a5c8e'];
const ZEMIN_NOKTA = '#cfc6b6';
const TUM_ULKE = '#9d9384';
/** Sınırsız (bütün ülke) bölge koyu nötr; sınırlı bölgeler sırayla renk alır. */
const bolgeRengi = (bolgeler: Bolge[], bi: number) => {
	const b = bolgeler[bi];
	if (b?.renk) return b.renk;
	if (b && !sinirli(b)) return TUM_ULKE;
	// aynı kutu ikinci kez verildiyse (etiketi değiştirmek için) ilk bölgenin rengini alır: noktalar ikinci
	// renge dönüp lejant karesi ilk renkte kalıyordu (2026-11-22 baca videosu, "82% heat pump")
	const ilk = bolgeler.findIndex((g, j) => j < bi && sinirli(g) && sinirAnahtari(g) === sinirAnahtari(b));
	if (ilk >= 0) return bolgeRengi(bolgeler, ilk);
	const tekil = bolgeler.slice(0, bi + 1).filter((g, j) => sinirli(g) && !bolgeler.slice(0, j).some((h) => sinirli(h) && sinirAnahtari(h) === sinirAnahtari(g)));
	const sira = tekil.length - 1;
	return BOLGE_RENK[Math.max(0, sira) % BOLGE_RENK.length];
};

/** Instanced noktalar — R3F ağacında çalışmalı (ref ancak orada dolu).
 *  Haritanın tamamı t=0'da açık renkte durur; bir bölge belirdiğinde noktaları kendi rengine döner. */
const Noktalar: React.FC<{sn: number; nokta: Nokta[]; bolgeler: Bolge[]; boy: number}> = ({sn, nokta, bolgeler, boy}) => {
	const geo = useMemo(() => new THREE.CylinderGeometry(boy, boy, boy * 0.85, 6), [boy]);
	const ref = React.useRef<THREE.InstancedMesh>(null);
	React.useLayoutEffect(() => {
		const m = ref.current;
		if (!m) return;
		const o = new THREE.Object3D();
		const c = new THREE.Color();
		nokta.forEach((n, i) => {
			// taban: ilk 0,8 sn'de bütün harita belirir
			const taban = yumusat(ara(sn, [n.r * 0.5, n.r * 0.5 + 0.3], [0, 1]));
			// Noktayı kapsayan bütün sınırlı bölgeler zaman sırasıyla üst üste boyar: "bütün ülke" kutusundan
			// sonra gelen batı/orta/doğu bölgeleri artık görünür (eskiden ilk eşleşen kazanıp gerisi hiç boyanmıyordu).
			c.set(ZEMIN_NOKTA);
			let zip = 0;
			bolgeler.forEach((g, k) => {
				if (!sinirli(g) || !kapsar(g, n.lon, n.lat)) return;
				const u = yumusat(ara(sn, [g.t + n.r * 0.8, g.t + n.r * 0.8 + 0.4], [0, 1]));
				if (u <= 0) return;
				c.lerp(new THREE.Color(bolgeRengi(bolgeler, k)), u);
				zip = Math.max(zip, Math.sin(u * Math.PI));
			});
			o.position.set(n.x, boy * 0.43 + zip * 0.25, n.z);
			o.scale.setScalar(Math.max(0.001, taban * (1 + zip * 0.25)));
			o.updateMatrix();
			m.setMatrixAt(i, o.matrix);
			m.setColorAt(i, c);
		});
		m.instanceMatrix.needsUpdate = true;
		if (m.instanceColor) m.instanceColor.needsUpdate = true;
	}, [sn, nokta, bolgeler, boy]);
	return (
		<instancedMesh ref={ref} args={[geo, undefined, nokta.length]} castShadow frustumCulled={false}>
			<meshStandardMaterial roughness={0.9} />
		</instancedMesh>
	);
};

/** Şehir haritasında halka otoyol ve dört radyal yol (noktaların üstünde; hacim değil işaret). */
const SehirYollari: React.FC<{H: (typeof HARITALAR)['sehir']; y: number; op: number}> = ({H, y, op}) => {
	const geo = useMemo(() => {
		const nokta = SEHIR_HALKA.map(([lon, lat]) => new THREE.Vector3(lon * H.k, y, -lat * H.k));
		const halka = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(nokta, true), 96, 0.13, 6, true);
		const radyal = [0.35, 1.95, 3.5, 5.05].map((a) => {
			const r0 = 0.44, r1 = 1.0;
			const v = [new THREE.Vector3(Math.cos(a) * r0 * 1.08 * H.k, y, -Math.sin(a) * r0 * H.k), new THREE.Vector3(Math.cos(a) * r1 * H.k, y, -Math.sin(a) * r1 * H.k)];
			return new THREE.TubeGeometry(new THREE.LineCurve3(v[0], v[1]), 8, 0.09, 6, false);
		});
		return {halka, radyal};
	}, [H, y]);
	if (op <= 0.01) return null;
	return (
		<group userData={{denetim: {disi: true}}}>
			<mesh geometry={geo.halka}><meshBasicMaterial color="#d9a93a" transparent opacity={op} toneMapped={false} /></mesh>
			{geo.radyal.map((g, i) => <mesh key={i} geometry={g}><meshBasicMaterial color="#c9b27a" transparent opacity={op * 0.85} toneMapped={false} /></mesh>)}
		</group>
	);
};

export const NoktaHarita: SahneBilesen<NoktaHaritaP> = ({sn, p: p0, kamera}) => {
	// halka: true → bölge şehrin iç halka otoyolunun içi
	const p = useMemo(() => ({...p0, bolgeler: p0.bolgeler.map((b) => (b.halka ? {...b, poligon: SEHIR_HALKA} : b))}), [p0]);
	const H = HARITALAR[p.harita ?? 'abd'];
	const adim = p.adim ?? H.adim;
	const nokta = useMemo(() => {
		const out: Nokta[] = [];
		const r = tohumlu(9);
		const cos = Math.cos((H.merkez[1] * Math.PI) / 180);
		const lons = H.pol.map((q) => q[0]);
		const lats = H.pol.map((q) => q[1]);
		for (let lat = Math.min(...lats); lat <= Math.max(...lats); lat += adim) {
			for (let lon = Math.min(...lons); lon <= Math.max(...lons); lon += adim / cos) {
				if (!icinde(lon, lat, H.pol)) continue;
				out.push({x: (lon - H.merkez[0]) * cos * H.k, z: -(lat - H.merkez[1]) * H.k, lon, lat, r: r()});
			}
		}
		return out;
	}, [H, adim]);
	// bölge etiketleri: bölge noktalarının ağırlık merkezi
	const merkezler = useMemo(
		() =>
			p.bolgeler.map((_, bi) => {
				const ns = nokta.filter((n) => bolgeBul(n, p.bolgeler) === bi);
				if (!ns.length) return null;
				return [ns.reduce((t, n) => t + n.x, 0) / ns.length, 0.3, ns.reduce((t, n) => t + n.z, 0) / ns.length] as V3;
			}),
		[nokta, p.bolgeler],
	);
	// noktası kalmayan sınırlı bölge (önceki bir bölgeyle aynı kutu): o bölgenin etiketini değiştirir
	const hedef = p.bolgeler.map((b, i) => {
		if (sinirsiz(b) || merkezler[i]) return i;
		const j = p.bolgeler.findIndex((g, k) => k < i && merkezler[k] && sinirAnahtari(g) === sinirAnahtari(b));
		if (j >= 0) return j;
		// kutusu öncekilerin içinde kalan bölge: noktalarının çoğunu alan bölgeye bağlanır
		const say = new Map<number, number>();
		for (const n of nokta) {
			if (kapsar(b, n.lon, n.lat)) {
				const k = bolgeBul(n, p.bolgeler);
				if (k >= 0) say.set(k, (say.get(k) ?? 0) + 1);
			}
		}
		const enCok = [...say.entries()].sort((a, c) => c[1] - a[1])[0];
		return enCok ? enCok[0] : i;
	});
	// bir bölgenin etiketi, aynı yere bağlanan sonraki bölge belirince söner
	const sonrakiT = (i: number) => {
		// yalnız etiketli bölge önceki etiketi söndürür; etiketsiz bölge (yalnız boyama) etiketi silmez
		const k = p.bolgeler.findIndex((b, j) => j > i && !sinirsiz(b) && !!b.etiket && hedef[j] === hedef[i]);
		return k >= 0 ? p.bolgeler[k].t : Infinity;
	};
	const bolgeDurumu = (i: number) => {
		const b = p.bolgeler[i];
		if (sinirsiz(b) || !b.etiket || hedef[i] !== i || !merkezler[i]) return null;
		const zincir = p.bolgeler.map((g, j) => ({g, j})).filter(({g, j}) => !sinirsiz(g) && g.etiket && hedef[j] === i);
		const simdiki = [...zincir].reverse().find(({g}) => sn >= g.t + 0.3) ?? zincir[0];
		const sonr = sonrakiT(simdiki.j);
		const gecis = Math.min(ara(sn, [simdiki.g.t + 0.3, simdiki.g.t + 0.7], [0, 1]), Number.isFinite(sonr) ? ara(sn, [sonr, sonr + 0.3], [1, 0]) : 1);
		const op = simdiki.j === i ? ara(sn, [b.t + 0.3, b.t + 0.7], [0, 1]) * (sn < sonrakiT(i) ? 1 : gecis) : gecis;
		return {simdiki, op, en: zincir.reduce((a, c) => (c.g.etiket!.length > a.length ? c.g.etiket! : a), '')};
	};
	const etkinCapalar = Object.fromEntries(p.bolgeler.flatMap((_, i) => {
		const d = bolgeDurumu(i);
		return d && d.op > 0.01 && merkezler[i] ? [[`bolge-${i}`, merkezler[i]]] : [];
	})) as Record<string, V3>;
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? H.kamera}
			golgeAlan={24}
			sis={[60, 160]}
			capalar={etkinCapalar}
			ust={(an, izd, capaGorunurluk) => {
				// etiketler haritanın dışındaki sütunlara; kılavuz bölgenin ağırlık merkezinden
				const xs = nokta.map((n) => n.x);
				const zs = nokta.map((n) => n.z);
				const kose = [Math.min(...xs), Math.max(...xs)].flatMap((x) => [Math.min(...zs), Math.max(...zs)].map((z) => izd([x, 0, z])));
				const kutu = {x0: Math.min(...kose.map((q) => q.x)), x1: Math.max(...kose.map((q) => q.x)), y0: Math.min(...kose.map((q) => q.y)), y1: Math.max(...kose.map((q) => q.y))};
				// aynı yere bağlanan etiketler tek satırda sırayla görünür (KenarEtiketleri'ne tek girdi)
				const girdi = p.bolgeler.flatMap((b, i) => {
					if (sinirsiz(b) || !b.etiket || hedef[i] !== i) return [];
					const m = merkezler[i];
					if (!m) return [];
					const s = izd(m);
					const d = bolgeDurumu(i)!;
					return [{ax: s.x, ay: s.y, metin: d.simdiki.g.etiket!, genMetin: d.en, op: d.op, renk: bolgeRengi(p.bolgeler, i), capaId: `bolge-${i}`, capaGorunur: capaGorunurluk[`bolge-${i}`]?.gorunur}];
				});
				// koordinatsız bölgeler: haritanın üstünde başlık; sonraki başlık gelince yerini alır
				const basliklar = p.bolgeler.filter((b) => sinirsiz(b) && b.etiket);
				const bas = [...basliklar].reverse().find((b) => sn >= b.t);
				const basSonraki = bas ? basliklar.find((b) => b.t > bas.t) : undefined;
				const basOp = bas ? Math.min(ara(sn, [bas.t, bas.t + 0.4], [0, 1]), basSonraki ? ara(sn, [basSonraki.t - 0.3, basSonraki.t], [1, 0]) : 1) : 0;
				return (
					<>
						{bas ? (
							<div style={{position: 'absolute', left: 0, width: 1920, top: Math.max(54, kutu.y0 - 92), textAlign: 'center', opacity: basOp}}>
								<span style={{fontFamily: TEKNIK, fontWeight: 700, fontSize: 40, color: RENK.yazi, padding: '4px 16px', background: 'rgba(250,249,246,0.92)'}}>{bas.etiket}</span>
							</div>
						) : null}
						{girdi.length ? <KenarEtiketleri kutu={kutu} etiketler={girdi} /> : null}
					</>
				);
			}}
		>
			<Noktalar sn={sn} nokta={nokta} bolgeler={p.bolgeler} boy={adim * H.k * 0.42} />
			{p.harita === 'sehir' ? <SehirYollari H={HARITALAR.sehir} y={adim * H.k * 0.42 * 0.86 + 0.06} op={yumusat(ara(sn, [0.2, 0.9], [0, 1]))} /> : null}
		</Sahne3D>
	);
};

// ================================================================ 9. VURGULU SIRA
export type VurguSiraP = {
	evler: {tip: EvTip; vurgu?: 'turuncu' | 'kirmizi' | 'x' | 'soru'; t?: number; baca?: boolean; pvc?: boolean; metalBoru?: boolean; kutuBaca?: boolean; tuglaOn?: boolean; tuglaTum?: boolean; pencereler?: EvPencereleri}[];
	etiket?: string;
	/** Bu anda etiketin (yaygın cevap) üstü kırmızı çizgiyle çizilir, soru işaretleri söner. */
	iptal?: number;
	/** true: kamera vurgulanan her eve kendi t'sinde yaklaşır (baca, borular okunur), sonunda sıraya geri açılır. */
	yakin?: boolean;
};

/** Renk kabuğu boyutu: yalnız duvar gövdesini sarar, çatıya/saçağa girmez. */
const kabuk = (tip: EvTip, h: number): [number, number, number] =>
	tip === 'ranch' ? [8.2, 3.26, 6.64] : tip === 'kirma' || tip === 'besik' ? [6.72, 5.62, 6.32] : tip === 'egimli' ? [5.52, 5.3, 6.12] : [5.52, h - 0.02, 6.12];

export const VurguSira: SahneBilesen<VurguSiraP> = ({sn, sure, p, kamera}) => {
	const ad = 10.8; // komşu saçaklar perspektifte değmesin
	const x0 = (-(p.evler.length - 1) * ad) / 2;
	// kadraj ev sayısına göre: sıranın tamamı + iki yanda 4 m pay
	const uz = Math.max(30, (((p.evler.length - 1) * ad) / 2 + 8.5) * 2.15);
	const genel: Anahtar[] = [
		{t: 0, p: [2, uz * 0.16, uz], h: [0, 6.2, -3]},
		{t: 12, p: [1.5, uz * 0.16, uz * 0.95], h: [0, 6.2, -3]},
	];
	// yakın plan: isaretliEv'in bakış yönünden (sağ önden) evin adı geçen parçasına: tuğla baca / metal boru (çatı),
	// PVC borular (yan duvarın dibi); parçası olmayan ev bütün olarak. Çapalar katalog.sema.json capalar.ev ile aynı.
	const yakinKam = (): Anahtar[] => {
		const sirali = p.evler.map((e, i) => ({e, i})).filter(({e}) => e.vurgu && e.t !== undefined).sort((a, b) => a.e.t! - b.e.t!);
		if (!sirali.length) return genel;
		const yon: V3 = [11.5, 3.6, 19];
		const bakis = sirali.map(({e, i}) => {
			const x = x0 + i * ad;
			const [n, o]: [V3, number] = e.pvc ? [[3.5, 1, 2.55], 0.34] : e.baca ? [[-1.65, 7.0, -0.75], 0.5] : e.metalBoru ? [[1.65, 7.0, -0.8], 0.5] : [[0, 3.6, 0], 0.9];
			const h: V3 = [x + n[0], n[1], -3 + n[2]];
			return {t: e.t! + 0.4, p: [h[0] + yon[0] * o, h[1] + yon[1] * o, h[2] + yon[2] * o] as V3, h};
		});
		// her evde durur: kamera bir sonraki eve son 0,9 sn'de gider (evler 1–2 sn arayla anılır; durmadan kayınca baca yolda kalıyordu)
		const anahtar: Anahtar[] = [{...genel[0]}];
		if (bakis[0].t - 1.6 > 0.05) anahtar.push({...genel[0], t: bakis[0].t - 1.6});
		bakis.forEach((b, k) => {
			anahtar.push(b);
			const sonraki = bakis[k + 1];
			const ayril = sonraki ? sonraki.t - 0.9 : b.t;
			if (ayril > b.t + 0.05) anahtar.push({...b, t: ayril});
		});
		const son = anahtar[anahtar.length - 1];
		const geri = Math.max(son.t + 2.2, sure - 1.2);
		return kameraOrnekle([...anahtar, {...son, t: geri - 1.4}, {...genel[0], t: geri}, {...genel[0], t: Math.max(sure, geri + 0.5)}].sort((a, b) => a.t - b.t));
	};
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? (p.yakin ? yakinKam() : genel)}
			// uzun sırada kamera 60–100 m geride: varsayılan sis (40–140) evleri soldurur, sis kameraya göre ötelenir
			sis={[uz + 20, uz * 2.6 + 60]}
			golgeAlan={30}
			ust={(an, izd) => (
				<>
					{p.evler.map((e, i) => {
						if (e.vurgu !== 'x' && e.vurgu !== 'soru') return null;
						const s = izd([x0 + i * ad, 3.4, 0]);
						// soru işareti çatının (sırt + 1,2 m) üstünde: sabit piksel ofseti uzak kamerada çatıya biniyordu
						const tepe = izd([x0 + i * ad, EV_KUTU[e.tip].h + 1.2, -3]);
						const u = yumusat(ara(sn, [e.t ?? 1, (e.t ?? 1) + 0.6], [0, 1])) * (p.iptal === undefined ? 1 : ara(sn, [p.iptal + 0.3, p.iptal + 0.9], [1, 0.25]));
						return e.vurgu === 'x' ? (
							<KirmiziDaire key={i} x={s.x} y={s.y} r={105} u={u} carpi />
						) : (
							<div key={i} style={{position: 'absolute', left: tepe.x - 30, top: tepe.y - 74, width: 60, textAlign: 'center', fontFamily: SERIF, fontWeight: 700, fontSize: 64, color: RENK.kirmizi, opacity: u}}>
								?
							</div>
						);
					})}
					{p.etiket ? <Sayi x={960} y={170} deger={p.etiket} op={ara(sn, [0.6, 1.1], [0, 1])} boy={40} /> : null}
					{p.etiket && p.iptal !== undefined
						? (() => {
								// yaygın cevabın üstü çizilir (soldan sağa, 0,5 sn)
								const w = p.etiket.length * 40 * 0.56 + 36;
								const u = yumusat(ara(sn, [p.iptal, p.iptal + 0.5], [0, 1]));
								if (u <= 0) return null;
								return (
									<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
										<line x1={960 - w / 2} y1={166} x2={960 - w / 2 + w * u} y2={160} stroke={RENK.kirmizi} strokeWidth={6} strokeLinecap="round" />
									</svg>
								);
							})()
						: null}
				</>
			)}
		>
			{p.evler.map((e, i) => {
				const x = x0 + i * ad;
				const renkli = e.vurgu === 'turuncu' || e.vurgu === 'kirmizi';
				// yeni vurgu gelince öncekiler söner: o an anılanı okunur kalır
				const sonraki = p.evler.filter((q, j) => j !== i && (q.vurgu === 'turuncu' || q.vurgu === 'kirmizi') && (q.t ?? 1) > (e.t ?? 1)).map((q) => q.t ?? 1);
				const sonT = sonraki.length ? Math.min(...sonraki) : Infinity;
				const u = renkli ? yumusat(ara(sn, [e.t ?? 1, (e.t ?? 1) + 0.6], [0, 1])) * (sn < sonT ? 1 : ara(sn, [sonT, sonT + 0.6], [1, 0.3])) : 0;
				return (
					<group key={i}>
						<Ev tip={e.tip} k={[x, 0, -3]} h={[5.8, 5.5, 5.9, 5.6, 5.7][i % 5]} baca={e.baca} pvc={e.pvc} metalBoru={e.metalBoru} kutuBaca={e.kutuBaca} tuglaOn={e.tuglaOn} tuglaTum={e.tuglaTum} pencereler={e.pencereler} />
						{u > 0 ? (
							<mesh position={[x, kabuk(e.tip, [5.8, 5.5, 5.9, 5.6, 5.7][i % 5])[1] / 2 + 0.01, -3]} userData={{denetim: {disi: true}}}>
								<boxGeometry args={kabuk(e.tip, [5.8, 5.5, 5.9, 5.6, 5.7][i % 5])} />
								<meshBasicMaterial color={e.vurgu === 'turuncu' ? '#e58a3c' : RENK.kirmizi} transparent opacity={0.32 * u} depthWrite={false} toneMapped={false} />
							</mesh>
						) : null}
					</group>
				);
			})}
			<Serit x0={-80} x1={80} z0={1.8} z1={8} y={0.04} renk={P.yol} />
		</Sahne3D>
	);
};

// ================================================================ 10. SOKAK
export type SokakP = {
	evler: EvTip[];
	agac?: boolean;
	araba?: boolean;
	direk?: boolean;
	/** false: eski evlerin önündeki briket bahçe duvarı çizilmez (1800'lerin Amerikan sokağı gibi dönem sahneleri). */
	duvar?: boolean;
	/** İki evin en dış noktaları (saçak, dış ünite dahil) arası boşluk, m. Varsayılan 2,6; en az 1,2 (değmez). */
	aralik?: number;
	/** evler[i] için pencere düzeni (kirma / besik). */
	evPencereleri?: (EvPencereleri | null)[];
	/** Yolun karşı yanındaki sıra (kirma / besik / kutu …), ön cepheleri yola bakar; kamera yolun ucundan bakar. */
	karsi?: {tip: EvTip | 'teras'; pencereler?: EvPencereleri; adet?: number}[];
	/** Zamanlı etiketler: n = ev1-on, ev1-yan (sağ yan duvar), karsi1-on … (1'den sayılır). */
	etiketler?: {t: number; n: string; metin: string; bitis?: number}[];
	/** evler[ev-1]'in sağ yan duvarı boyunca zeminde şerit: duvardan genislik ft dışarı (parsel sınırına kadar olan yan bahçe). */
	yanBant?: {t: number; ev: number; genislik?: number; etiket?: string; renk?: 'kirmizi' | 'sari' | 'yesil'; bitis?: number};
	/** karsi ile: kamera yolun ortasından önce evler[ev-1]'e (sağdan, yan duvarı da görünür) bakar, t'de karşıdaki karsi[karsi-1]'e döner. */
	donus?: {t: number; ev?: number; karsi?: number};
};

/** Evin saçak + yan çıkıntılar (dış ünite, çatı plakası) dahil yatay genişliği (m). */
const genislik = (tip: EvTip) => (tip === 'ranch' ? 10.3 : tip === 'kirma' || tip === 'besik' ? 6.6 + 1.8 : tip === 'kutu' ? 5.4 + 2 * 0.55 : 5.4 + 0.4);

export const Sokak: SahneBilesen<SokakP> = ({sn, sure, p, kamera}) => {
	const yazi = useYazi();
	// parsel sınırları: her ev kendi genişliği + aralık kadar yer kaplar
	const ARALIK = Math.max(1.2, p.aralik ?? 2.6);
	const paylar = p.evler.map((t) => genislik(t) + ARALIK);
	const toplam = paylar.reduce((a, b) => a + b, 0);
	const sinir: number[] = [-toplam / 2];
	for (const w of paylar) sinir.push(sinir[sinir.length - 1] + w);
	const xs = paylar.map((_, i) => (sinir[i] + sinir[i + 1]) / 2);
	const r = tohumlu(3);
	// direk, kameranın (sağ önden) bakışında araba ile sağdaki evin ARASINA düşer. Kamera yatay ekseni ≈ 0,89·x − 0,45·z:
	// z=1,9'daki direk ekranda ~0,96 m sola kayar; arabanın (boyu x boyunca, 0,82 ölçek → yarım boy ≈ 1,75 m)
	// uzak köşesi ~0,4 m sağa, evin ön-sol köşesi (z ≈ −1,4) ~0,7 m sağa. Aralık bu kaymalarla hesaplanır.
	const eski = (t: EvTip) => t === 'kirma' || t === 'besik';
	const arabaVar = (i: number) => p.araba !== false && !eski(p.evler[i]);
	const arabaSag = (i: number) => xs[i] + (-1.5 + paylar[i] / 2) / 2 + 1.75;
	const solUc = (i: number) => xs[i] - genislik(p.evler[i]) / 2;
	const direkler: V3[] = sinir
		.map((_, j) => j)
		.filter((j) => j % 2 === 0)
		.map((j) => {
			const lo = j > 0 && arabaVar(j - 1) ? arabaSag(j - 1) + 0.4 + 0.96 + 0.35 : sinir[j] - 0.6;
			const hi = j < p.evler.length ? solUc(j) + 0.7 + 0.96 - 0.35 : sinir[j] + 2;
			// Kaldırım 16 cm yüksek; direk tabanı yüzeye oturur, döşemenin içine girmez.
			return [Math.max(lo, (lo + hi) / 2), 0.16, 1.9] as V3;
		});
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? (p.karsi?.length && p.donus ? (() => {
				const ie = Math.max(0, Math.min(xs.length - 1, (p.donus.ev ?? Math.ceil(xs.length / 2)) - 1));
				const nk = p.karsi.length;
				const ik = Math.max(0, Math.min(nk - 1, (p.donus.karsi ?? Math.ceil(nk / 2)) - 1));
				const xe = xs[ie];
				const xk = (ik - (nk - 1) / 2) * (6.6 + ARALIK + 1.2);
				const t = p.donus.t;
				const son = Math.max(t + 4, sure ?? 0, 14);
				return [
					{t: 0, p: [xe + 5.2, 4.6, 7.4], h: [xe + 0.6, 2.9, -4.4], fov: 46},
					{t, p: [xe + 4.6, 4.6, 7.2], h: [xe + 0.6, 2.9, -4.4], fov: 46},
					{t: t + 1.8, p: [xk + 1.2, 4.6, 4.0], h: [xk, 2.9, 15.8], fov: 46},
					{t: son, p: [xk + 0.8, 4.6, 4.3], h: [xk, 2.9, 15.8], fov: 46},
				] as Anahtar[];
			})() : p.karsi?.length ? [
				{t: 0, p: [30, 10, 5.6], h: [0, 2.6, 5.6], fov: 42},
				{t: 14, p: [26, 9.5, 5.6], h: [-2, 2.6, 5.6], fov: 42},
			] : [
				{t: 0, p: [14, 11, 24], h: [0, 2.5, -4]},
				{t: 14, p: [8, 10, 22], h: [-2, 2.5, -4]},
			])}
			golgeAlan={45}
			ust={(_an, izd) => {
				const op = (t: number, bitis?: number) => yumusat(ara(sn, [t, t + 0.5], [0, 1])) * (bitis === undefined ? 1 : ara(sn, [bitis, bitis + 0.4], [1, 0]));
				const capa = (n: string): V3 | null => {
					const m = n.match(/^(ev|karsi)(\d)-(on|yan)$/);
					if (!m) return null;
					const i = Number(m[2]) - 1;
					if (m[1] === 'ev') {
						if (i < 0 || i >= xs.length) return null;
						return m[3] === 'yan' ? [xs[i] + 3.35, 3.0, -4.4] : [xs[i], 3.8, -4.4 + 3.15];
					}
					const nk = p.karsi?.length ?? 0;
					if (i < 0 || i >= nk) return null;
					const x = (i - (nk - 1) / 2) * (6.6 + ARALIK + 1.2);
					return m[3] === 'yan' ? [x - 3.35, 3.0, 15.8] : [x, 1.9, 15.8 - 3.15];
				};
				const yb = p.yanBant;
				const ybEt = yb?.etiket && xs[yb.ev - 1] !== undefined ? (() => {
					const q = izd([xs[yb.ev - 1] + 3.3 + ((yb.genislik ?? 5) * 0.3048) / 2, 0.05, -4.4]);
					return <div key="yb" style={{position: 'absolute', left: Math.max(30, Math.min(1610, q.x - 140)), width: 280, top: Math.min(q.y - 18, 780), textAlign: 'center', fontFamily: yazi, fontSize: 26, fontWeight: 800, color: PAFTA.grafit, opacity: op(yb.t + 0.4, yb.bitis)}}><span style={{padding: '2px 10px', background: 'rgba(250,249,246,.92)'}}>{yb.etiket}</span></div>;
				})() : null;
				return <>
					{ybEt}
					{(p.etiketler ?? []).map((e, i) => {
						const c = capa(e.n);
						if (!c) return null;
						const q = izd(c);
						return <Etiket key={'se' + i} x={q.x} y={q.y} metin={e.metin} op={op(e.t, e.bitis)} yon={q.x > 1250 ? 'sol' : q.x < 670 ? 'sag' : q.x > 960 ? 'sag' : 'sol'} uzak={110} boy={30} kutu />;
					})}
				</>;
			}}
		>
			{/* yan bahçe şeridi: evin sağ yan duvarından dışarı, evin derinliği boyunca */}
			{p.yanBant && xs[p.yanBant.ev - 1] !== undefined ? (() => {
				const yb = p.yanBant;
				const u = yumusat(ara(sn, [yb.t, yb.t + 0.6], [0, 1])) * (yb.bitis === undefined ? 1 : ara(sn, [yb.bitis, yb.bitis + 0.4], [1, 0]));
				if (u <= 0.01) return null;
				const x0 = xs[yb.ev - 1] + 3.3;
				const g = (yb.genislik ?? 5) * 0.3048;
				const renk = {kirmizi: '#d99a92', sari: '#e7cd8e', yesil: '#b5cf9f'}[yb.renk ?? 'kirmizi'];
				return <Kutu b={[g, 0.014, 6.2 * u]} k={[x0 + g / 2, 0.05, -4.4]} renk={renk} cizgi={0} golgeAt={false} denetim={{disi: true}} />;
			})() : null}
			{/* karşı sıra: yolun öbür yanında, yola bakar (y ekseninde 180° döner) */}
			{(p.karsi ?? []).map((e, i) => {
				const n = p.karsi!.length;
				const pay = 6.6 + ARALIK + 1.2;
				const x = (i - (n - 1) / 2) * pay;
				// teras: adet kadar dar beşik ev, yan duvarları ortak (aralıksız tek sıra); derleyici teras'ı tek karşı öğesi tutar
				if (e.tip === 'teras') {
					const adet = Math.max(3, Math.min(8, e.adet ?? 5));
					const w = 6.6 * 0.45;
					return <group key={'k' + i} position={[x, 0, 15.8]} rotation={[0, Math.PI, 0]} userData={{denetim: {montaj: true, kapsayan: true}}}>
						{Array.from({length: adet}, (_, j) => (
							<group key={j} position={[(j - (adet - 1) / 2) * w, 0, 0]} scale={[0.45, 1, 1]}>
								{/* dönüşümlü tuğla/ahşap cephe: bitişik ama ayrı evler okunur */}
								<EskiEv k={[0, 0, 0]} w={6.6} d={6.2} tip="beşik" tuglaTum={j % 2 === 0} />
							</group>
						))}
					</group>;
				}
				return <group key={'k' + i} position={[x, 0, 15.8]} rotation={[0, Math.PI, 0]}>
					<Ev tip={e.tip as EvTip} k={[0, 0, 0]} h={[5.7, 5.9, 5.6][i % 3]} pencereler={e.pencereler} />
				</group>;
			})}
			{p.karsi?.length ? <Serit x0={-120} x1={120} z0={9} z1={9.6} y={0.16} renk="#e3e0da" /> : null}
			<Serit x0={-120} x1={120} z0={2.2} z1={9} y={0.04} renk={P.yol} />
			<Serit x0={-120} x1={120} z0={1.6} z1={2.2} y={0.16} renk="#e3e0da" />
			{p.evler.map((tip, i) => {
				const x = xs[i];
				const yarim = paylar[i] / 2;
				const eski = tip === 'kirma' || tip === 'besik';
				return (
					<group key={i}>
						<Ev tip={tip} k={[x, 0, -4.4]} h={[5.9, 5.6, 5.8, 5.5, 5.7][i % 5]} pencereler={p.evPencereleri?.[i] ?? undefined} />
						{eski && p.duvar === false ? null : eski ? (
							<>
								<BlokDuvar a={[x - yarim + 0.15, 0.9]} b={[x - 1.0, 0.9]} />
								<BlokDuvar a={[x + 1.0, 0.9]} b={[x + yarim - 0.15, 0.9]} />
							</>
						) : (
							<Serit x0={x - yarim + 0.05} x1={x - yarim + 0.15} z0={-9} z1={1.6} y={0.12} renk={P.blok} />
						)}
						{p.araba !== false && !eski ? <Araba k={[x + (-1.3 + yarim - 0.2) / 2, 0, 0]} don={Math.PI / 2} /> : null}
						{/* ağaç yalnız eski evlerin ön bahçesinde: duvar (z 0,9), ev cephesi (z −1,3) ve araba yolundan uzak */}
						{p.agac && eski && r() > 0.3 ? <Agac k={[x + 2.8, 0, 0.1]} o={0.7} /> : null}
					</group>
				);
			})}
			{p.direk !== false ? (
				<>
					{direkler.map((d, i) => (
						<Direk key={i} k={d} />
					))}
					<Teller direkler={direkler} />
				</>
			) : null}
		</Sahne3D>
	);
};

// ================================================================ 11. KESİT
export type KesitSahneP = {
	sacak?: number;
	/** Çatıda kar örtüsü (kesitte kalınlığı görünür) / saçak ucunda buz sırtı + sarkıtlar. */
	kar?: boolean;
	buz?: boolean;
	ikinci?: {sacak: number; baca?: boolean; pvc?: boolean};
	/** Zemin katta kazan + çatıdan çıkan tuğla baca kanalı / kazan + yan duvardan iki PVC boru / kazan + çatıya ince metal boru. */
	baca?: boolean;
	pvc?: boolean;
	metalBoru?: boolean;
	/** baca ile: üst katta aynı bacaya bağlı şömine */
	somine?: boolean;
	/** baca ile: t'de fırın değişir (eski fırın bacadan kopar, yenisi PVC ile duvardan çıkar; bacada su ısıtıcı kalır). */
	degisim?: {t: number};
	/** ruzgar: yağmur belirgin yatık (≈48°) yağar, duvara yandan vurur. */
	yagmur?: {t: number; ruzgar?: boolean};
	islak?: {t: number; kuru: number};
	/** Saçak derinliği ölçüsü (saçak altında, duvardan saçak ucuna); duvar yüksekliği DEĞİL. */
	olcu?: {t: number; metin: string};
	/** Zemin katın arka duvarında sol yarı açık: dikmeler, alt plaka, çift üst plaka (çapalar: dikme, alt-plaka, ust-plaka). */
	cerceve?: boolean;
	etiket?: {t: number; metin: string};
	/** Serbest kılavuz etiketleri (sahne koordinatı). */
	etiketler?: {t: number; n: V3; metin: string; yon?: 'sol' | 'sag' | 'ust'}[];
};

export const KesitSahne: SahneBilesen<KesitSahneP> = ({sn, p, kamera}) => {
	const sacak = p.sacak ?? 0.6;
	const solX = p.ikinci ? -5.3 : 0;
	const duvar = solX - KESIT.W / 2;
	const uc: V3 = [duvar - sacak, KESIT.ust + 0.05 - sacak * KESIT.egim, 0];
	const yag = p.yagmur ? ara(sn, [p.yagmur.t, p.yagmur.t + 2], [0, 1]) : 0;
	const isl = p.islak ? ara(sn, [p.islak.t, p.islak.t + 2], [0, 1]) : 0;
	const olc = p.olcu ? ara(sn, [p.olcu.t, p.olcu.t + 0.6], [0, 1]) : 0;
	const etk = p.etiket ? ara(sn, [p.etiket.t, p.etiket.t + 0.5], [0, 1]) : 0;
	const etkinCapalar: Record<string, V3> = {};
	if (p.etiket && etk > 0.5) etkinCapalar.ana = uc;
	(p.etiketler ?? []).forEach((e, i) => {
		if (ara(sn, [e.t, e.t + 0.5], [0, 1]) > 0.5) etkinCapalar[`serbest-${i}`] = e.n;
	});
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				// iki evde kamera ikisinin ortasına ve geriye: sağdaki ev kesilmez
				{t: 0, p: p.ikinci ? [-0.2, 7.5, 36] : [solX + 1, 6.5, 27], h: [p.ikinci ? -0.2 : solX + 1, 3.3, 0]},
				{t: 12, p: p.ikinci ? [-0.2, 7.3, 34] : [solX + 0.8, 6.4, 25], h: [p.ikinci ? -0.2 : solX + 0.8, 3.3, 0]},
			]}
			sis={[30, 95]}
			golgeAlan={22}
			capalar={etkinCapalar}
			ust={(an, izd, capaGorunurluk) => {
				const u = izd(uc);
				const o = izd([uc[0], uc[1] - 0.12, 0.02]);
				// ev(ler)in ekran kutusu: serbest etiketler bunun dışındaki sütunlara dizilir
				const xs = [duvar - sacak - 0.2, p.ikinci ? 5.0 + KESIT.W / 2 + p.ikinci.sacak + 0.2 : solX + KESIT.W / 2 + sacak + 0.2];
				const kose = xs.flatMap((x) => [0, KESIT.ust + KESIT.W * KESIT.egim * 0.5 + 0.3].flatMap((y) => [-KESIT.D, 0.3].map((z) => izd([x, y, z]))));
				const kutu = {x0: Math.min(...kose.map((q) => q.x)), x1: Math.max(...kose.map((q) => q.x)), y0: Math.min(...kose.map((q) => q.y)), y1: Math.max(...kose.map((q) => q.y))};
				return (
					<>
						{p.etiket ? <Etiket x={u.x} y={u.y} metin={p.etiket.metin} op={etk} yon="sol" uzak={120} boy={36} capaId="ana" capaGorunur={capaGorunurluk.ana?.gorunur} /> : null}
						{/* ölçü yazısı saçağın ALTINDA, duvarla saçak ucu arasında: evin solundaki etiket sütununa binmez */}
						{p.olcu ? (() => {
							const w = izd([duvar, uc[1] - 0.12, 0.02]);
							return <Sayi x={(o.x + w.x) / 2} y={o.y + 52} deger={p.olcu.metin} op={olc} boy={40} kutu />;
						})() : null}
						{p.etiketler?.length ? (
							<KenarEtiketleri
								kutu={kutu}
								etiketler={p.etiketler.map((e, i) => {
									const s = izd(e.n);
									return {ax: s.x, ay: s.y, metin: e.metin, op: ara(sn, [e.t, e.t + 0.5], [0, 1]), yon: e.yon, capaId: `serbest-${i}`, capaGorunur: capaGorunurluk[`serbest-${i}`]?.gorunur};
								})}
							/>
						) : null}
					</>
				);
			}}
		>
			<KesitEv k={[solX, 0, 0]} sacak={sacak} kar={p.kar} buz={p.buz} cerceve={p.cerceve} baca={p.baca} pvc={p.pvc} metalBoru={p.metalBoru} somine={p.somine} degisim={p.degisim ? yumusat(ara(sn, [p.degisim.t, p.degisim.t + 1.6], [0, 1])) : undefined} />
			{p.ikinci ? <KesitEv k={[5.0, 0, 0]} sacak={p.ikinci.sacak} kutuTip={p.ikinci.sacak < 0.2} baca={p.ikinci.baca} pvc={p.ikinci.pvc} /> : null}
			{isl > 0 && p.islak ? <IslakDuvar x={duvar - 0.012} y0={0.5} y1={KESIT.ust} D={KESIT.D} kuru={p.islak.kuru} opak={isl} /> : null}
			{yag > 0 ? <Yagmur sn={sn} opak={yag} alan={[-24, 14, 0, 13, -7, 2.5]} egim={p.yagmur?.ruzgar ? 1.1 : 0.38} /> : null}
			{/* saçak derinliği ölçüsü: saçak tahtasının (z ≈ 0,03) ÖNÜNDE ve ucundan 6 cm içeride; eskiden tahtaya giriyordu (geometri_kesismesi) */}
			{olc > 0 ? <Kutu b={[Math.max(0.05, sacak - 0.06), 0.012, 0.012]} k={[duvar - sacak / 2 + 0.03, uc[1] - 0.12, 0.09]} renk="#3a332b" cizgi={0} golgeAt={false} /> : null}
		</Sahne3D>
	);
};

// ================================================================ 12. BAŞLIK KARTI (lacivert)
export type BaslikKartiP = {ust?: string; baslik: string; alt?: string; numara?: string};

export const BaslikKarti: SahneBilesen<BaslikKartiP> = ({sn, sure, p}) => {
	// Kısa kartlarda giriş/çıkış animasyonlarını birlikte ölçekle;
	// uzun kartlarda mevcut zamanlama aynen korunur.
	const fadeOlcek = Math.min(1, sure / 1.3);
	const op = ara(sn, [0.15 * fadeOlcek, 0.7 * fadeOlcek, sure - 0.5 * fadeOlcek, sure - 0.1 * fadeOlcek], [0, 1, 1, 0]);
	const kay = ara(sn, [0, sure], [0, -40]);
	const katlar = ['LAYER 1', 'LAYER 2', 'LAYER 3', 'LAYER 4', 'LAYER 5', 'BEDROCK'];
	const aktif = p.numara ? Number.parseInt(p.numara, 10) - 1 : -1;
	return (
		<AbsoluteFill style={{background: 'linear-gradient(180deg, #2c3a64 0%, #222d50 60%, #1c2544 100%)'}}>
			{/* kazık izleri */}
			<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: 0.18, transform: `translateY(${kay}px)`}}>
				{[560, 760, 1160, 1360].map((x) => (
					<rect key={x} x={x} y={700} width={44} height={220} fill="none" stroke="#dfe4f2" strokeWidth={1.2} />
				))}
				<path d="M 0 780 C 300 740, 520 820, 860 770 S 1500 740, 1920 790" fill="none" stroke="#dfe4f2" strokeWidth={1.4} />
			</svg>
			<div style={{position: 'absolute', inset: 0, opacity: op}}>
				{p.numara ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							right: 0,
							top: 70,
							textAlign: 'center',
							fontFamily: SERIF,
							fontSize: 250,
							lineHeight: '280px',
							color: 'transparent',
							WebkitTextStroke: '1.2px rgba(220,225,240,0.22)',
						}}
					>
						{p.numara}
					</div>
				) : null}
				<div style={{position: 'absolute', left: 0, right: 0, top: p.ust ? 410 : 450, textAlign: 'center'}}>
					{p.ust ? <div style={{fontFamily: SERIF, fontWeight: 700, fontSize: 26, letterSpacing: 10, color: '#d6b27a'}}>{p.ust}</div> : null}
					<div style={{margin: '14px auto 0', width: 620, height: 1, background: 'rgba(214,178,122,0.75)'}} />
					<div style={{marginTop: 16, fontFamily: SERIF, fontWeight: 400, fontSize: 88, letterSpacing: 4, color: '#f4f4f7'}}>{p.baslik}</div>
					{p.alt ? <div style={{marginTop: 20, fontFamily: 'Arial', fontSize: 14, letterSpacing: 6, color: 'rgba(220,225,240,0.6)'}}>{p.alt}</div> : null}
				</div>
				<div style={{position: 'absolute', left: 1700, top: 330, width: 200, height: 480}}>
					<div style={{position: 'absolute', left: 120, top: 0, width: 1, height: 470, background: 'rgba(220,225,240,0.45)'}} />
					{katlar.map((k, i) => (
						<div key={k} style={{position: 'absolute', right: 92, top: 30 + i * 84, fontFamily: 'Arial', fontSize: 12, letterSpacing: 2, whiteSpace: 'nowrap', color: i === aktif ? '#d6b27a' : 'rgba(220,225,240,0.5)'}}>
							{k}
						</div>
					))}
				</div>
			</div>
		</AbsoluteFill>
	);
};
