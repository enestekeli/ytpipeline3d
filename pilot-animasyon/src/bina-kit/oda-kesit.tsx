/**
 * Bina kiti — genel sahne tipi odaKesit (2026-11-16, nesne kütüphanesi 1. aşama).
 *
 * Önü kesik oda (istenirse yan yana iki oda). Oda ölçüsü, kapı ve pencere yeri plan JSON'undan gelir;
 * içindekiler nesne kütüphanesinden (nesneler/) ADLA yerleştirilir: duvar / zemin / tavan + x, z, y, hiza.
 * Olaylar genel: ışık (lamba yanar, düğme döner, ip çekilir), taramalı alanlar (nesnenin içi/üstü/çevresi),
 * erişim yayı, gizli kablo, kat planı (tavan kalkar, kamera tepeye çıkar), yakın plan, kenar etiketleri.
 * Davranış BanyoElektrik'ten (sahneler-g.tsx) genelleştirildi; o tip yerinde ve aynen çizmeye devam eder.
 *
 * Hedef adları (etiket, yakın plan, kablo, yay): "<id>" | "<id>.<çapa>" | "alan<k>" | "yay<k>" | "kapi" |
 * "pencere" | "oda". Yerleşim ve çakışma hesabı nesneler/yerlesim.mjs'te (derleyici de aynısını kullanır).
 */
import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import {CizimIlerleme} from '../noki/parcalar';
import {type GltfKaynak, NESNE_KATALOGU, NESNE_KAYDI, TaramaHacim, kutuA, useModelleriYukle} from './nesneler';
import {type AlanGirdi, type KurulmusOda, type OdaGirdi, type YerlesikNesne, alanKur, odaKur, yereldenOdaya} from './nesneler/yerlesim.mjs';
import {Delta} from './pafta';
import type {SahneBilesen} from './sahneler-a';
import {type DisEtiketGirdi, ETIKET_BOY, KenarEtiketleri} from './sahneler-d';
import {kameraBeklet, kameraOrnekle} from './sahne-cekirdegi';
import {PAFTA, Sahne3D, TEKNIK, type V3, ara, useKavramRengi, yumusat} from './temel';

// ================================================================ tema (oda kabuğu renkleri)
export const ODA_TEMALARI = {
	banyo: {doseme: '#d9d7d2', duvar: '#ecebe6', arkaDuvar: '#e4e2dd', tavan: '#e6c38e', kapi: '#d8cfbf'},
	kagit: {doseme: '#ddd6c6', duvar: '#eee9dc', arkaDuvar: '#e6e0d1', tavan: '#d9c9a6', kapi: '#d6ccb8'},
} as const;
export type OdaTema = keyof typeof ODA_TEMALARI;

export type OdaKesitOda = OdaGirdi & {baslik?: string; t?: number; tema?: OdaTema};
type Olay = {t: number; oda?: number; bitis?: number};
export type AlanRenk = 'su' | 'camgobegi' | 'mor' | 'hata' | 'guvenli' | 'vurgu';
export type OdaKesitP = {
	odalar: OdaKesitOda[];
	/** Işık yanar (t = lambanın yandığı an): ip 0,55 sn önce çekilir, düğme döner. Olay yoksa ışık hep açık. */
	isik?: {t: number; oda?: number}[];
	/** Taramalı hacimler: bir nesnenin içi / üstü / çevresi / tam sütunu. Etiket hedefi "alan<k>". */
	alanlar?: (Olay & AlanGirdi & {renk?: AlanRenk; hafif?: boolean})[];
	/** Kesikli kırmızı yay: merkez bir hedef (ör. "kuvet.erisim"), r yarıçap (m). Etiket hedefi "yay<k>". */
	yaylar?: (Olay & {merkez: string; r?: number})[];
	/** Duvar/tavan içindeki gizli kablo (kesikli): bas nesneden bit nesneye. */
	kablolar?: {t: number; oda?: number; bas: string; bit: string}[];
	/** Kat planı: tavan kalkar, kamera tepeden bakar (t → bitis). */
	plan?: Olay;
	etiketler?: {t: number; oda?: number; n: string; metin: string; bitis?: number; delta?: number}[];
	yakin?: {t: number; oda?: number; n?: string; olcek?: number}[];
};

const SAHANLIK = 1.05; // kapının dışındaki sahanlık döşemesi (kanat havada durmasın)
const ODA_BOSLUK = 1.4;

const kapiYani = (k: KurulmusOda, yan: 'sol' | 'sag') => (k.olcu.kapi?.duvar === yan ? SAHANLIK : 0);

// ================================================================ oda kabuğu
type Dikdortgen = [number, number, number, number]; // u0, u1, y0, y1
/** Duvarı açıklıklarına göre parçalar: açıklıklar arası tam boy, açıklığın altı ve üstü ayrı. */
const duvarParcalari = (a0: number, a1: number, H: number, acik: Dikdortgen[]): Dikdortgen[] => {
	const sirali = [...acik].sort((x, y) => x[0] - y[0]);
	const out: Dikdortgen[] = [];
	let u = a0;
	for (const [u0, u1, y0, y1] of sirali) {
		if (u0 - u > 0.005) out.push([u, u0, 0, H]);
		if (y0 > 0.005) out.push([u0 + 0.004, u1 - 0.004, 0, y0]);
		if (H - y1 > 0.005) out.push([u0 + 0.004, u1 - 0.004, y1, H]);
		u = Math.max(u, u1);
	}
	if (a1 - u > 0.005) out.push([u, a1, 0, H]);
	return out;
};

const OdaKabuk: React.FC<{k: KurulmusOda; tema: OdaTema; tavan: number}> = ({k, tema, tavan}) => {
	const {G, D, H, T, kapi, pencereler} = k.olcu;
	const r = ODA_TEMALARI[tema] ?? ODA_TEMALARI.banyo;
	const Gd = G / 2 + T;
	const acik = (duvar: 'arka' | 'sol' | 'sag'): Dikdortgen[] => [
		...(kapi && kapi.duvar === duvar ? [[kapi.u0, kapi.u1, 0, kapi.h] as Dikdortgen] : []),
		...pencereler.filter((p) => p.duvar === duvar).map((p) => [p.u0, p.u1, p.y0, p.y1] as Dikdortgen),
	];
	const yan = (duvar: 'sol' | 'sag') =>
		duvarParcalari(-T, D, H, acik(duvar)).map(([u0, u1, y0, y1], i) => (
			<React.Fragment key={`${duvar}${i}`}>{kutuA(duvar === 'sol' ? [-Gd, -G / 2, y0, y1, -D + u0, -D + u1] : [G / 2, Gd, y0, y1, -D + u0, -D + u1], r.duvar, {cizgi: 0.45})}</React.Fragment>
		));
	const arka = duvarParcalari(-G / 2 + 0.004, G / 2 - 0.004, H, acik('arka')).map(([u0, u1, y0, y1], i) => <React.Fragment key={`a${i}`}>{kutuA([u0, u1, y0, y1, -D - T, -D], r.arkaDuvar, {cizgi: 0.4})}</React.Fragment>);
	const sahanlik = kapi && kapi.duvar !== 'arka' ? (kapi.duvar === 'sol' ? kutuA([-Gd - SAHANLIK, -Gd - 0.004, -0.16, -0.004, -D + kapi.u0 - 0.25, 0], r.doseme) : kutuA([Gd + 0.004, Gd + SAHANLIK, -0.16, -0.004, -D + kapi.u0 - 0.25, 0], r.doseme)) : null;
	// süpürgelik: duvar diplerinde ince boyalı şerit; kapı boşluğunda kesilir. Nesneler duvara dayandığı için
	// denetim dışı (dolabın sırtı şeride değer, çakışma sayılmaz).
	const sh = k.olcu.supurgelik;
	const SK = 0.016;
	const kapiBos = (duvar: 'arka' | 'sol' | 'sag', a0: number, a1: number): [number, number][] => {
		if (!kapi || kapi.duvar !== duvar) return [[a0, a1]];
		return [[a0, kapi.u0], [kapi.u1, a1]].filter(([u0, u1]) => u1 - u0 > 0.02) as [number, number][];
	};
	const supurge = sh
		? [
				...kapiBos('arka', -G / 2, G / 2).map(([u0, u1]) => [u0, u1, 0, sh, -D, -D + SK]),
				...kapiBos('sol', 0, D).map(([u0, u1]) => [-G / 2, -G / 2 + SK, 0, sh, -D + u0, -D + u1]),
				...kapiBos('sag', 0, D).map(([u0, u1]) => [G / 2 - SK, G / 2, 0, sh, -D + u0, -D + u1]),
			].map((b, i) => <React.Fragment key={`s${i}`}>{kutuA(b as [number, number, number, number, number, number], '#f6f3ec', {cizgi: 0.5, denetim: {disi: true}})}</React.Fragment>)
		: null;
	return (
		<group userData={{denetim: {montaj: true, sinif: 'yapi'}}}>
			{kutuA([-Gd, Gd, -0.16, -0.004, -D - T, 0], r.doseme)}
			{sahanlik}
			{tavan > 0.02 ? kutuA([-Gd, Gd, H + 0.004, H + 0.13, -D - T, 0], r.tavan, {cizgi: 0.5, opak: tavan < 0.98 ? tavan : undefined}) : null}
			{arka}
			{yan('sol')}
			{yan('sag')}
			{supurge}
			{pencereler.map((p, i) => {
				// cam (saydam, denetim dışı kalır) + denizlik
				const cam = p.duvar === 'arka' ? [p.u0 + 0.01, p.u1 - 0.01, p.y0, p.y1, -D - T / 2 - 0.01, -D - T / 2 + 0.01] : p.duvar === 'sol' ? [-G / 2 - T / 2 - 0.01, -G / 2 - T / 2 + 0.01, p.y0, p.y1, -D + p.u0 + 0.01, -D + p.u1 - 0.01] : [G / 2 + T / 2 - 0.01, G / 2 + T / 2 + 0.01, p.y0, p.y1, -D + p.u0 + 0.01, -D + p.u1 - 0.01];
				return <React.Fragment key={`p${i}`}>{kutuA(cam as [number, number, number, number, number, number], '#cfe0ea', {cizgi: 0.5, opak: 0.35, golge: false})}</React.Fragment>;
			})}
		</group>
	);
};

/** Kapı kanadı: dışarı açık (70°), menteşe açıklığın ön kenarında. */
const KapiKanadi: React.FC<{k: KurulmusOda; tema: OdaTema}> = ({k, tema}) => {
	const {G, D, T, kapi} = k.olcu;
	if (!kapi) return null;
	const renk = (ODA_TEMALARI[tema] ?? ODA_TEMALARI.banyo).kapi;
	const w = kapi.u1 - kapi.u0 - 0.02;
	const aci = (70 * Math.PI) / 180;
	if (kapi.duvar === 'arka')
		return (
			<group position={[kapi.u1 - 0.01, 0.01, -D - T - 0.006]} rotation={[0, -aci, 0]} userData={{denetim: {montaj: true, sinif: 'mobilya'}}}>
				{kutuA([-w, 0, 0, kapi.h - 0.03, -0.045, -0.005], renk, {cizgi: 0.45})}
				{kutuA([-w + 0.08, -w + 0.18, 1.0, 1.03, -0.075, -0.045], '#9aa0a6', {cizgi: 0.3})}
			</group>
		);
	const sol = kapi.duvar === 'sol';
	return (
		<group position={[sol ? -G / 2 - T - 0.006 : G / 2 + T + 0.006, 0.01, -D + kapi.u1 - 0.01]} rotation={[0, sol ? aci : -aci, 0]} userData={{denetim: {montaj: true, sinif: 'mobilya'}}}>
			{kutuA(sol ? [-0.045, -0.005, 0, kapi.h - 0.03, -w, 0] : [0.005, 0.045, 0, kapi.h - 0.03, -w, 0], renk, {cizgi: 0.45})}
			{kutuA(sol ? [-0.075, -0.045, 1.0, 1.03, -w + 0.08, -w + 0.18] : [0.045, 0.075, 1.0, 1.03, -w + 0.08, -w + 0.18], '#9aa0a6', {cizgi: 0.3})}
		</group>
	);
};

/** Kütüphaneden bir nesne: yerine taşınır, döndürülür; denetim kökü (montaj + sınıf) burada. */
const YerlesikCiz: React.FC<{n: YerlesikNesne; isik: number; cek: number; H: number}> = ({n, isik, cek, H}) => {
	const kayit = NESNE_KAYDI[n.ad];
	if (!kayit) return null;
	const B = kayit.Bilesen;
	return (
		<group position={n.konum} rotation={[0, n.don, 0]} userData={{denetim: {montaj: true, sinif: n.kat.sinif}}}>
			<B durum={n.giris} olay={{isik, cek}} oda={{H}} />
		</group>
	);
};

const nesneCapasi = (n: YerlesikNesne, capa: string | undefined, H: number): V3 => {
	const yerel = NESNE_KAYDI[n.ad]?.capalar({durum: n.giris, olay: {isik: 0, cek: 0}, oda: {H}}) ?? {};
	const ad = capa ?? Object.keys(n.kat.capalar)[0];
	return yereldenOdaya(yerel[ad] ?? [0, 0, 0], n.konum, n.duvar);
};

/** Gizli kablo yolu (oda eksenleri): kaynağın arkasından duvar içinde tavana, tavan boşluğunda hedefe. */
const kabloYolu = (k: KurulmusOda, a: YerlesikNesne, b: YerlesikNesne): V3[] => {
	const {G, D, H} = k.olcu;
	const ust = H + 0.06;
	const [bx, , bz] = b.konum;
	const son: V3[] = [[bx, ust, bz], [bx, H + 0.01, bz]];
	const [ax, ay, az] = a.konum;
	if (a.duvar === 'sol' || a.duvar === 'sag') {
		const wx = a.duvar === 'sol' ? -G / 2 - 0.02 : G / 2 + 0.02;
		return [[wx, ay, az], [wx, ust, az], ...son];
	}
	if (a.duvar === 'arka') return [[ax, ay, -D - 0.02], [ax, ust, -D - 0.02], ...son];
	const wx = ax <= 0 ? -G / 2 - 0.02 : G / 2 + 0.02;
	return [[wx, ust, az], [ax, ust, az], ...son];
};

const YAY_ACI: [number, number] = [(8 * Math.PI) / 180, (172 * Math.PI) / 180];

export const OdaKesit: SahneBilesen<OdaKesitP> = ({sn, sure, p, kamera}) => {
	const odalar = (p.odalar ?? []).slice(0, 2);
	const n = Math.max(1, odalar.length);
	const anahtar = JSON.stringify(odalar);
	// biome-ignore lint/correctness/useExhaustiveDependencies: odalar içerikle anahtarlanır
	const kurulu = useMemo(() => odalar.map((o, i) => odaKur(o, NESNE_KATALOGU, `odalar[${i}]`)), [anahtar]);
	const H = Math.max(...kurulu.map((k) => k.olcu.H), 2.2);
	const D = Math.max(...kurulu.map((k) => k.olcu.D), 1.5);
	const T = kurulu[0]?.olcu.T ?? 0.18;
	const zM = -D / 2 - 0.09;
	const yarim = kurulu.map((k) => k.olcu.G / 2 + k.olcu.T);
	const solUc = kurulu.map((k, i) => yarim[i] + kapiYani(k, 'sol'));
	const sagUc = kurulu.map((k, i) => yarim[i] + kapiYani(k, 'sag'));
	const cxs = n === 2 ? (() => {
		const ara2 = yarim[0] + yarim[1] + Math.max(ODA_BOSLUK, kapiYani(kurulu[0], 'sag') + kapiYani(kurulu[1], 'sol') + 0.35);
		return [-ara2 / 2, ara2 / 2];
	})() : [0];
	const dunya = (i: number, v: V3): V3 => [v[0] + cxs[i], v[1], v[2]];
	const temalar = odalar.map((o) => o.tema ?? 'banyo');
	const odaNo = (o?: number) => Math.min(n - 1, Math.max(0, o ?? 0));

	// ---- hedef (çapa) çözümü: oda eksenlerinde
	const odaCapasi = (i: number, ad: string | undefined): V3 => {
		const k = kurulu[i];
		if (!k) return [0, 1.5, zM];
		const {G, D: Di, H: Hi, T: Ti, kapi, pencereler} = k.olcu;
		const ortasi: V3 = [0, Math.min(1.9, Hi - 0.6), -Di / 2 - 0.09];
		if (!ad || ad === 'oda' || ad === 'genel') return ortasi;
		if (ad === 'kapi' && kapi) {
			// açıklığın odaya bakan yüzü, kapı boyunun ortası (eskiden duvarın içinde, 5 cm'de: ışın testinde hep örtülüydü)
			const um = (kapi.u0 + kapi.u1) / 2;
			const ym = kapi.h * 0.55;
			return kapi.duvar === 'arka' ? [um, ym, -Di + 0.03] : [kapi.duvar === 'sol' ? -G / 2 + 0.03 : G / 2 - 0.03, ym, -Di + um];
		}
		if (ad === 'supurgelik' && k.olcu.supurgelik) {
			// arka duvar dibinde nesnelerin (ve arka duvardaki kapının) kapatmadığı en geniş boşluğun ortası:
			// sabit bir nokta ocağın, dolabın arkasına düşüp ışın testinde örtülü kalıyordu
			const dolu: [number, number][] = k.nesneler.filter((x) => x.kutu[2] < 0.35 && x.kutu[4] < -Di + 0.9).map((x) => [x.kutu[0], x.kutu[1]]);
			if (kapi && kapi.duvar === 'arka') dolu.push([kapi.u0, kapi.u1]);
			dolu.sort((a, b) => a[0] - b[0]);
			let en: [number, number] = [-G / 2, -G / 2];
			let u = -G / 2 + 0.05;
			for (const [a, b] of [...dolu, [G / 2 - 0.05, G / 2] as [number, number]]) {
				if (a - u > en[1] - en[0]) en = [u, a];
				u = Math.max(u, b);
			}
			return [(en[0] + en[1]) / 2, k.olcu.supurgelik * 0.6, -Di + 0.03];
		}
		if (ad === 'pencere' && pencereler[0]) {
			const q = pencereler[0];
			const um = (q.u0 + q.u1) / 2;
			const ym = (q.y0 + q.y1) / 2;
			return q.duvar === 'arka' ? [um, ym, -Di + 0.02] : [q.duvar === 'sol' ? -G / 2 + 0.02 : G / 2 - 0.02, ym, -Di + um];
		}
		let m = /^alan(\d+)$/.exec(ad);
		if (m) {
			const a = (p.alanlar ?? [])[Number(m[1])];
			const r = a ? alanKur(a, k) : null;
			return r ? r.capa : ortasi;
		}
		m = /^yay(\d+)$/.exec(ad);
		if (m) {
			const y = (p.yaylar ?? [])[Number(m[1])];
			if (!y) return ortasi;
			const c = odaCapasi(i, y.merkez);
			return [c[0], c[1] + (y.r ?? 1.42), c[2]];
		}
		const [id, capa] = ad.split('.');
		const nes = k.nesneler.find((x) => x.id === id);
		return nes ? nesneCapasi(nes, capa, Hi) : ortasi;
	};
	const capa = (i: number, ad: string | undefined) => dunya(i, odaCapasi(i, ad));

	const czDis = React.useContext(CizimIlerleme);
	const ot = odalar.map((o) => (o.t === undefined || o.t <= 0.8 ? 0 : o.t));
	const odaU = odalar.map((_, i) => (ot[i] === 0 ? 1 : ara(sn, [ot[i], ot[i] + 1.2], [0, 1])));
	const gorunur = odalar.map((_, i) => ot[i] === 0 || sn >= ot[i]);
	// ışık: o odaya ait olay varsa olaydan önce kapalı
	const isikU = odalar.map((_, i) => {
		const ev = (p.isik ?? []).filter((x) => odaNo(x.oda) === i);
		if (!ev.length) return 1;
		return Math.max(...ev.map((x) => yumusat(ara(sn, [x.t, x.t + 0.25], [0, 1]))));
	});
	// ip çekme: lambadan 0,55 sn önce aşağı, sonra geri
	const cekU = odalar.map((_, i) => {
		let c = 0;
		for (const x of (p.isik ?? []).filter((q) => odaNo(q.oda) === i)) c = Math.max(c, ara(sn, [x.t - 0.55, x.t - 0.15], [0, 1]) * ara(sn, [x.t + 0.1, x.t + 0.5], [1, 0]));
		return yumusat(c);
	});
	const olayU = (o: Olay | undefined, i: number, gecikme = 0, sureU = 0.8) =>
		o && odaNo(o.oda) === i ? yumusat(ara(sn, [o.t + gecikme, o.t + gecikme + sureU], [0, 1])) * (o.bitis === undefined ? 1 : ara(sn, [o.bitis, o.bitis + 0.6], [1, 0])) : 0;
	const tavanU = (i: number) => olayU(p.plan, i, 0, 0.45);
	const renkler: Record<AlanRenk, string> = {
		su: useKavramRengi('su', '#2f6fc4'),
		camgobegi: '#3f9bb0',
		mor: '#8a6fc4',
		hata: useKavramRengi('hata', PAFTA.redline),
		guvenli: useKavramRengi('guvenli', '#4f8758'),
		vurgu: useKavramRengi('vurgu', '#c2843f'),
	};

	// ---- kadraj
	const etiketVar = (p.etiketler ?? []).length > 0;
	const enUzunPx = Math.max(0, ...(p.etiketler ?? []).map((e) => e.metin.length * ETIKET_BOY * 0.53 + 24));
	const baslikVar = odalar.some((o) => o.baslik);
	const yAlt = -0.2;
	const yUst = H + 0.15 + (baslikVar ? 0.75 : 0.1);
	const kadraj = (gorunen: number[]) => {
		const xa = Math.min(...gorunen.map((i) => cxs[i] - solUc[i] - 0.05 - (kapiYani(kurulu[i], 'sol') ? 0 : 0.05)));
		const xb = Math.max(...gorunen.map((i) => cxs[i] + sagUc[i] + 0.1));
		const kap = !etiketVar ? 0.8 : Math.min(n === 1 ? 0.6 : 0.72, 1 - (2 * (enUzunPx + 130)) / 1920);
		return {cx: (xa + xb) / 2, cy: (yAlt + yUst) / 2, d: Math.max((xb - xa) / (0.953 * kap), (yUst - yAlt) / (0.536 * 0.8))};
	};
	const hepsi = odalar.map((_, i) => i);
	const kd = kadraj(hepsi);
	const sonT = Math.max(sure, 2);
	const an = (t: number, k: {cx: number; cy: number; d: number}) => {
		const f = Math.min(1, t / Math.max(1, sonT));
		const dd = k.d * (1.03 - 0.06 * f);
		// kamera tavanın altında kalır (lamba ve ip görünsün), hafif sağdan
		return {t, p: [k.cx + dd * (0.1 - 0.06 * f), Math.min(H - 0.35, k.cy + dd * 0.06), dd + zM] as V3, h: [k.cx, k.cy, zM] as V3};
	};
	const gecT = Math.max(0, ...ot);
	const anlar = gecT > 0 && n === 2
		? (() => {
				const ilk = kadraj(hepsi.filter((i) => ot[i] === 0));
				return [an(0, ilk), an(Math.max(0.3, gecT - 0.1), ilk), an(gecT + 1.6, kd), an(Math.max(sonT, gecT + 2.2), kd)];
			})()
		: [an(0, kd), an(sonT, kd)];
	// Kat planı: tavan kalkar, kamera odanın tepesine çıkar (hafif önden: yön kaybolmasın).
	const planOda = odaNo(p.plan?.oda);
	const planOlcek = Math.max(1, (2 * yarim[planOda] + Math.max(solUc[planOda], sagUc[planOda]) - yarim[planOda]) / 4.25, (D + T) / 2.6);
	const tepe = (t: number, c: V3, olcek = 1) => ({t, p: [c[0], 1.2 + 9.0 * olcek * planOlcek, c[2] + 0.7 * olcek] as V3, h: [c[0], 0, c[2]] as V3});
	const planGenel = (t: number) => tepe(t, [cxs[planOda] + (kapiYani(kurulu[planOda], 'sag') - kapiYani(kurulu[planOda], 'sol')) / 3, 0, zM]);
	const planIle = (liste: ReturnType<typeof an>[], yakinlar: {t: number; c: V3 | null; olcek: number}[] = []) => {
		if (!p.plan) return liste;
		const bas = p.plan.t;
		const son = p.plan.bitis ?? sonT;
		const once = liste.filter((a) => a.t <= bas);
		const sonra = p.plan.bitis !== undefined ? liste.filter((a) => a.t >= son + 1.4) : [];
		const kalan = once.length ? once : [an(0, kd)];
		const sonOnce = kalan[kalan.length - 1];
		const ic = yakinlar.filter((y) => y.t > bas + 1.4 && y.t < son).map((y) => (y.c ? tepe(y.t, y.c, Math.max(0.6, Math.min(1, y.olcek * 1.6))) : planGenel(y.t)));
		const geri = p.plan.bitis !== undefined && p.plan.bitis < sonT - 1.5 ? [{...an(p.plan.bitis + 1.4, kd)}] : [];
		return [...kalan, {...sonOnce, t: bas}, planGenel(bas + 1.4), ...ic, ...geri, ...sonra];
	};
	const kam = (() => {
		if (kamera) return kamera;
		if (!p.yakin?.length) return kameraOrnekle(kameraBeklet(planIle(anlar)));
		const yakinPlan = (p.yakin ?? []).map((y) => ({t: y.t, c: !y.n || y.n === 'genel' ? null : capa(odaNo(y.oda), y.n), olcek: y.olcek ?? 0.35}));
		const yk = [...p.yakin].sort((a, b) => a.t - b.t);
		const anahtarlar = yk.map((y) => {
			if (!y.n || y.n === 'genel') return an(y.t, kd);
			const i = odaNo(y.oda);
			if (ot[i] > y.t + 0.05) return an(y.t, kd);
			const c = capa(i, y.n);
			const dd = kd.d * Math.min(1, Math.max(0.15, y.olcek ?? 0.35));
			return {t: y.t, p: [c[0] + dd * 0.18, Math.min(H - 0.3, c[1] + dd * 0.06), c[2] + dd] as V3, h: c};
		});
		if (anahtarlar[0].t > 0.3) anahtarlar.unshift(...anlar.filter((a) => a.t < anahtarlar[0].t - 0.3));
		const yol = kameraBeklet(planIle(anahtarlar, yakinPlan));
		const son = yol[yol.length - 1];
		return kameraOrnekle([...yol, {...son, t: Math.max(sonT, son.t + 1)}]);
	})();

	// ---- etkin etiket çapaları (ışın denetimi)
	const etiketOp = (e: NonNullable<OdaKesitP['etiketler']>[number], i: number) => yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * odaU[i] * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]));
	const etkinCapalar: Record<string, V3> = {};
	(p.etiketler ?? []).forEach((e, no) => {
		const i = odaNo(e.oda);
		if (etiketOp(e, i) <= 0.5) return;
		etkinCapalar[`etiket-${no}`] = capa(i, e.n);
	});
	const karanlik = Math.min(1, ...odalar.map((_, i) => (gorunur[i] ? 1 - isikU[i] : 1)));
	// GLTF nesneleri: sahne kurulmadan modeller yüklensin (kare bekler); ilk karede model + denetim birlikte
	const modeller = kurulu.flatMap((k) => k.nesneler.map((x) => x.kat.kaynak).filter((x): x is GltfKaynak => !!x));
	const modelHazir = useModelleriYukle(modeller);
	if (!modelHazir) return null;
	return (
		<Sahne3D
			sn={sn}
			kamera={kam}
			zemin={false}
			golgeAlan={12}
			isik={[-14, 30, 26]}
			capalar={etkinCapalar}
			ust={(_an, izd, capaGorunurluk) => {
				const kose: {x: number; y: number}[] = [];
				// derinlik köşeleri de: kat planında (tepeden) oda yüksekliği değil derinliği kadraj olur
				kurulu.forEach((k, i) => {
					for (const x of [cxs[i] - solUc[i], cxs[i] + sagUc[i]]) for (const y of [yAlt, k.olcu.H + 0.13]) for (const z of [0, -k.olcu.D - k.olcu.T]) kose.push(izd([x, y, z]));
				});
				const ham = {x0: Math.min(...kose.map((q) => q.x)), x1: Math.max(...kose.map((q) => q.x)), y0: Math.min(...kose.map((q) => q.y)), y1: Math.max(...kose.map((q) => q.y))};
				// Sütun payı: en uzun etiket + kılavuz. Yakın planda oda kadrajı taşar; kutu kırpılmazsa
				// etiketler odanın içine (eşyaların üstüne) yerleşiyordu.
				const pay = enUzunPx + 90;
				const sagSinir = 1920 - pay;
				const solSinir = n === 2 ? pay : 60;
				const kutu = {x0: Math.max(ham.x0, solSinir), x1: Math.min(ham.x1, sagSinir), y0: Math.max(ham.y0, 130), y1: Math.min(ham.y1, 950)};
				if (kutu.x1 - kutu.x0 < 200) kutu.x0 = Math.max(0, kutu.x1 - 200);
				const girdi: DisEtiketGirdi[] = [];
				const solSira: number[] = [];
				const sagSira: number[] = [];
				(p.etiketler ?? []).forEach((e, no) => {
					const i = odaNo(e.oda);
					const s = izd(capa(i, e.n));
					const yon: 'sol' | 'sag' = n === 2 ? (i === 0 ? 'sol' : 'sag') : 'sag';
					(yon === 'sol' ? solSira : sagSira).push(no);
					girdi.push({ax: s.x, ay: s.y, metin: e.metin, op: etiketOp(e, i), yon, no, capaId: `etiket-${no}`, capaGorunur: capaGorunurluk[`etiket-${no}`]?.gorunur});
				});
				const yuk = (no: number) => {
					const e = (p.etiketler ?? [])[no];
					return -izd(capa(odaNo(e.oda), e.n)).y;
				};
				for (const dizi of [solSira, sagSira]) dizi.sort((a, b) => yuk(b) - yuk(a)).forEach((no, s) => {
					const g = girdi.find((q) => q.no === no);
					if (g) g.sira = s;
				});
				const kamUzak = Math.hypot(_an.p[0] - _an.h[0], _an.p[1] - _an.h[1], _an.p[2] - _an.h[2]);
				const baslikOp = ara(kamUzak / Math.max(1, kd.d - 1.3), [0.72, 0.9], [0, 1]);
				const basliklar = odalar.map((o, i) => {
					if (!o.baslik) return null;
					const s = izd([cxs[i], kurulu[i].olcu.H + 0.55, 0]);
					return (
						<div key={`t${i}`} style={{position: 'absolute', left: s.x - 300, width: 600, top: Math.max(36, s.y - 30), textAlign: 'center', opacity: odaU[i] * baslikOp, fontFamily: TEKNIK, fontWeight: 600, fontSize: 40, letterSpacing: 1.5, color: PAFTA.grafit}}>
							{o.baslik}
						</div>
					);
				});
				const yaylar = (p.yaylar ?? []).map((y, k) => {
					const i = odaNo(y.oda);
					const u = olayU(y, i, 0, 1.2);
					if (u <= 0.01 || !gorunur[i]) return null;
					const m = capa(i, y.merkez);
					const r = y.r ?? 1.42;
					const pts: {x: number; y: number}[] = [];
					for (let s = 0; s <= 40; s++) {
						const a = YAY_ACI[0] + ((YAY_ACI[1] - YAY_ACI[0]) * s) / 40;
						pts.push(izd([m[0] + Math.cos(a) * r, m[1] + Math.sin(a) * r, m[2]]));
					}
					const kac = Math.max(2, Math.round(pts.length * Math.min(1, u * 1.25)));
					const d = pts.slice(0, kac).map((q, s) => `${s ? 'L' : 'M'} ${q.x} ${q.y}`).join(' ');
					return <path key={`y${k}`} d={d} fill="none" stroke={PAFTA.redline} strokeWidth={5} strokeDasharray="16 11" strokeLinecap="round" opacity={0.9 * Math.min(1, u * 2)} />;
				});
				const deltalar = (p.etiketler ?? []).map((e, no) => {
					if (!e.delta) return null;
					const i = odaNo(e.oda);
					const q = izd(capa(i, e.n));
					const gor = capaGorunurluk[`etiket-${no}`]?.gorunur === false ? 0 : 1;
					return <Delta key={`d${no}`} x={q.x + 22} y={q.y - 30} n={e.delta} op={etiketOp(e, i) * gor} />;
				});
				const kablolar = (p.kablolar ?? []).map((kb, k) => {
					const i = odaNo(kb.oda);
					const ko = kurulu[i];
					const a = ko?.nesneler.find((x) => x.id === kb.bas.split('.')[0]);
					const b = ko?.nesneler.find((x) => x.id === kb.bit.split('.')[0]);
					if (!ko || !a || !b || !gorunur[i]) return null;
					const u = yumusat(ara(sn, [kb.t, kb.t + 1.2], [0, 1]));
					const yol = kabloYolu(ko, a, b).map((v) => izd(dunya(i, v))).map((q, s) => `${s ? 'L' : 'M'} ${q.x} ${q.y}`).join(' ');
					return <path key={`k${k}`} d={yol} fill="none" stroke={PAFTA.redline} strokeWidth={6} strokeDasharray="16 10" opacity={0.95 * u} />;
				});
				return (
					<>
						{karanlik > 0.01 ? <AbsoluteFill style={{background: '#1d2230', opacity: 0.32 * karanlik}} /> : null}
						<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
							{kablolar}
							{yaylar}
						</svg>
						{deltalar}
						{basliklar}
						{girdi.length ? <KenarEtiketleri kutu={kutu} etiketler={girdi} ustPay={120} /> : null}
					</>
				);
			}}
		>
			{kurulu.map((k, i) =>
				gorunur[i] ? (
					<CizimIlerleme.Provider key={i} value={Math.min(czDis, odaU[i])}>
						<group position={[cxs[i], 0, 0]}>
							<OdaKabuk k={k} tema={temalar[i]} tavan={1 - tavanU(i)} />
							<KapiKanadi k={k} tema={temalar[i]} />
							{k.nesneler.map((nes) =>
								// kat planında tavan kalkınca tavana gömülü nesneler (lamba) de kalkar; sarkanlar (ip) kalır
								nes.kat.yer === 'tavan' && !nes.kat.sarkar && tavanU(i) >= 0.5 ? null : <YerlesikCiz key={nes.id} n={nes} isik={isikU[i]} cek={cekU[i]} H={k.olcu.H} />,
							)}
							{(p.alanlar ?? []).map((a, s) => {
								if (odaNo(a.oda) !== i) return null;
								const r = alanKur(a, k);
								if (!r) return null;
								const u = olayU(a, i, 0, 0.8);
								return r.kutular.map((kt, j) => <TaramaHacim key={`a${s}-${j}`} a={kt} renk={renkler[a.renk ?? 'su'] ?? renkler.su} u={u} hafif={!!a.hafif} />);
							})}
							{isikU[i] > 0.01
								? k.nesneler.filter((x) => x.kat.isikKaynagi).map((x) => <pointLight key={`l${x.id}`} position={[x.konum[0], x.konum[1] - 0.2, x.konum[2]]} intensity={1.4 * isikU[i]} distance={4.5} color="#fff1cc" />)
								: null}
						</group>
					</CizimIlerleme.Provider>
				) : null,
			)}
		</Sahne3D>
	);
};
