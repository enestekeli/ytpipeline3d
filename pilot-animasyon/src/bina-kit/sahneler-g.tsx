/**
 * Bina kiti — sahne tipleri G: BANYO ELEKTRİĞİ (2026-11-16, çekme ipli banyo düğmesi videosu).
 *
 * banyoElektrik: önü kesik tek banyo odası (istenirse yan yana iki oda: ABD | İngiltere). Lavabo, küvet,
 *   tavan lambası, kapı. ABD odası: kapının yanında duvar düğmesi + lavabonun yanında kaçak akım korumalı
 *   priz (GFCI, TEST/RESET düğmeli). İngiltere odası: tavanda çekme ipli düğme (ip kapının yanından sarkar)
 *   + istenirse tıraş makinesi prizi. Işık olayı: ip çekilir / düğme döner, lamba yanar, oda aydınlanır.
 *   Küvet bölgeleri (0 küvetin içi, 1 küvetin üstü 2,25 m'ye kadar, 2 bunun 0,6 m dışı) yarı saydam hacim.
 *   Duvar içindeki kablo kesikli çizgiyle (gizli hat) düğmeden lambaya.
 * kacakDetay: krem paftada 2B şema. Faz ve nötr bir halkadan geçer, cihaza gider; normalde giden = dönen.
 *   Kaçakta akımın bir kısmı topraklı yoldan (su borusu) döner, halka farkı görür, röle kontakları açılır.
 *
 * Binme kuralı: hiçbir parça komşusunun içine girmez (en az 3 mm pay); duvar ekleri duvar yüzünün 3 mm önünde.
 * Oda yerel ölçüleri: iç taban y = 0, arka duvar iç yüzü z = -2.42, kesit yüzü z = 0; oda merkezi x = cx.
 */
import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import * as THREE from 'three';
import {CizimIlerleme} from '../noki/parcalar';
import type {SahneBilesen} from './sahneler-a';
import {type DisEtiketGirdi, ETIKET_BOY, KenarEtiketleri} from './sahneler-d';
import {Lavabo, kutuA} from './sahneler-e';
import {kameraBeklet, kameraOrnekle} from './sahne-cekirdegi';
import {MONO, PAFTA, RENK, Sahne3D, TEKNIK, type V3, ara, useKavramRengi, useYazi, yumusat} from './temel';

// ================================================================ ölçüler
const RW = 3.2; // oda iç+duvar genişliği (x: cx-1.6 .. cx+1.6)
const T = 0.18; // duvar kalınlığı
const XI0 = -RW / 2 + T; // sol duvar iç yüzü (yerel)
const XI1 = RW / 2 - T; // sağ duvar iç yüzü
const ZA = -2.6; // arka duvar dış yüzü
const ZI = ZA + T; // arka duvar iç yüzü (-2.42)
const RH = 2.5; // tavan altı
const KAPI_Z0 = -1.1; // kapı boşluğu (sol duvarda)
const KAPI_Z1 = -0.2;
const KAPI_H = 2.05;
const KUVET = {x0: -0.3, x1: XI1 - 0.004, z0: ZI + 0.004, z1: -1.67, h: 0.55};
const LAMBA: V3 = [0, RH - 0.045, -1.3];
const IP_X = XI0 + 0.32; // çekme ip kapının iç tarafında, tavandan
const IP_Z = -0.65;
const IP_UC = 1.05; // ip ucunun (ağırlık) yerden yüksekliği
const DUGME: V3 = [XI0 + 0.008, 1.2, -1.35]; // ABD duvar düğmesi (sol duvar iç yüzü, kapının arkasında)
const PRIZ: V3 = [-0.5, 1.05, ZI + 0.008]; // GFCI (arka duvar, lavabonun sağı)
const TIRAS: V3 = [-0.5, 1.45, ZI + 0.008];
const LAVABO_X = -0.95;
const BOLGE_H = 2.25;
const ODA_ARA = 4.6; // iki oda merkezleri arası

const SU = '#4f86c6';
const SERAMIK = '#f7f6f3';
const DUVAR = '#ecebe6';
const ARKA_DUVAR = '#e4e2dd';
const DOSEME = '#d9d7d2';
const PLASTIK = '#f4f2ec';

export type BanyoUlke = 'us' | 'uk';
export type BanyoOda = {ulke: BanyoUlke; tiras?: boolean; baslik?: string; t?: number};
export type BanyoCapa = 'dugme' | 'ip' | 'ip-ucu' | 'tavan-dugme' | 'lamba' | 'priz' | 'kuvet' | 'kapi' | 'lavabo' | 'bolge0' | 'bolge1' | 'bolge2' | 'oda';
export const BANYO_CAPALARI: BanyoCapa[] = ['dugme', 'ip', 'ip-ucu', 'tavan-dugme', 'lamba', 'priz', 'kuvet', 'kapi', 'lavabo', 'bolge0', 'bolge1', 'bolge2', 'oda'];
export type BanyoElektrikP = {
	odalar: BanyoOda[];
	/** Işığı yakma: İngiltere'de ip çekilir, ABD'de düğme döner (t = lambanın yandığı an). Yoksa lamba hep açık. */
	isik?: {t: number; oda?: number}[];
	/** Küvet bölgeleri (0/1/2). */
	bolgeler?: {t: number; oda?: number; bitis?: number};
	/** Duvar/tavan içindeki kablo (kesikli): düğmeden lambaya. */
	kablo?: {t: number; oda?: number};
	etiketler?: {t: number; oda?: number; n: BanyoCapa; metin: string; bitis?: number}[];
	yakin?: {t: number; oda?: number; n?: BanyoCapa | 'genel'; olcek?: number}[];
};

// ================================================================ 3B parçalar
const OdaKabuk: React.FC = () => (
	<group userData={{denetim: {montaj: true, sinif: 'yapi'}}}>
		{/* döşeme + tavan */}
		{kutuA([-RW / 2, RW / 2, -0.16, -0.004, ZA, 0], DOSEME)}
		{/* kapının önündeki sahanlık döşemesi (kanat havada durmasın) */}
		{kutuA([-RW / 2 - 1.05, -RW / 2 - 0.004, -0.16, -0.004, -1.35, 0], DOSEME)}
		{kutuA([-RW / 2, RW / 2, RH + 0.004, RH + 0.13, ZA, 0], '#e6c38e', {cizgi: 0.5})}
		{/* arka duvar */}
		{kutuA([XI0 + 0.004, XI1 - 0.004, 0, RH, ZA, ZI], ARKA_DUVAR, {cizgi: 0.4})}
		{/* sağ duvar */}
		{kutuA([XI1, RW / 2, 0, RH, ZA, 0], DUVAR, {cizgi: 0.45})}
		{/* sol duvar: kapı boşluğunun arkası, önü ve üstü */}
		{kutuA([-RW / 2, XI0, 0, RH, ZA, KAPI_Z0], DUVAR, {cizgi: 0.45})}
		{kutuA([-RW / 2, XI0, 0, RH, KAPI_Z1, 0], DUVAR, {cizgi: 0.45})}
		{kutuA([-RW / 2, XI0, KAPI_H, RH, KAPI_Z0 + 0.004, KAPI_Z1 - 0.004], DUVAR, {cizgi: 0.45})}
	</group>
);

/** Kapı kanadı: dışarı (koridora) açık, menteşe kapı boşluğunun ön kenarında. */
const KapiKanadi: React.FC = () => {
	const aci = (70 * Math.PI) / 180;
	return (
		<group position={[-RW / 2 - 0.006, 0.01, KAPI_Z1 - 0.01]} rotation={[0, aci, 0]} userData={{denetim: {montaj: true, sinif: 'mobilya'}}}>
			{kutuA([-0.045, -0.005, 0, KAPI_H - 0.03, -0.88, 0], '#d8cfbf', {cizgi: 0.45})}
			{kutuA([-0.075, -0.045, 1.0, 1.03, -0.8, -0.7], '#9aa0a6', {cizgi: 0.3})}
		</group>
	);
};

/** Küvet: beş levha (taban + dört kenar), içi boş. */
const Kuvet: React.FC<{su: number}> = ({su}) => {
	const suRenk = useKavramRengi('su', SU);
	const {x0, x1, z0, z1, h} = KUVET;
	const k = 0.07;
	return (
		<group userData={{denetim: {montaj: true, sinif: 'tesisat'}}}>
			{kutuA([x0, x1, 0.004, 0.1, z0, z1], SERAMIK, {cizgi: 0.5})}
			{kutuA([x0, x1, 0.1, h, z1 - k, z1], SERAMIK, {cizgi: 0.5})}
			{kutuA([x0, x1, 0.1, h, z0, z0 + k], SERAMIK, {cizgi: 0.5})}
			{kutuA([x0, x0 + k, 0.1, h, z0 + k, z1 - k], SERAMIK, {cizgi: 0.5})}
			{kutuA([x1 - k, x1, 0.1, h, z0 + k, z1 - k], SERAMIK, {cizgi: 0.5})}
			{/* musluk (arka kenarın üstünde, sağ uçta) */}
			{kutuA([x1 - 0.32, x1 - 0.27, h + 0.003, h + 0.2, z0 + 0.012, z0 + 0.06], '#b9bec4', {cizgi: 0.35})}
			{kutuA([x1 - 0.32, x1 - 0.27, h + 0.16, h + 0.2, z0 + 0.06, z0 + 0.16], '#b9bec4', {cizgi: 0.35})}
			{su > 0.01 ? (
				<mesh position={[(x0 + x1) / 2, 0.1 + 0.2 * su + 0.002, (z0 + z1) / 2]}>
					<boxGeometry args={[x1 - x0 - 2 * k - 0.01, 0.4 * su, z1 - z0 - 2 * k - 0.01]} />
					<meshStandardMaterial color={suRenk} transparent opacity={0.45} depthWrite={false} roughness={0.2} />
				</mesh>
			) : null}
		</group>
	);
};

/** Tavan lambası: tavan altında yassı disk; yanınca parlar. */
const Lamba: React.FC<{acik: number}> = ({acik}) => {
	const geo = useMemo(() => new THREE.CylinderGeometry(0.2, 0.17, 0.06, 32), []);
	const renk = new THREE.Color('#e9e6dd').lerp(new THREE.Color('#fff6cf'), acik);
	return (
		<group userData={{denetim: {montaj: true, sinif: 'elektrik'}}}>
			<mesh geometry={geo} position={[LAMBA[0], RH - 0.035, LAMBA[2]]}>
				<meshStandardMaterial color={renk} emissive="#ffe9a8" emissiveIntensity={1.6 * acik} roughness={0.4} />
			</mesh>
		</group>
	);
};

/** Çekme ipli tavan düğmesi: tavanda kutu, sarkan ip, ucunda ağırlık. cek: 0..1 (ip aşağı). */
const CekmeIp: React.FC<{cek: number}> = ({cek}) => {
	const inis = 0.09 * cek;
	const alt = IP_UC - inis;
	const ust = RH - 0.07;
	const agirlik = useMemo(() => new THREE.CylinderGeometry(0.018, 0.03, 0.08, 16), []);
	return (
		<group userData={{denetim: {montaj: true, sinif: 'elektrik'}}}>
			{kutuA([IP_X - 0.055, IP_X + 0.055, ust, RH - 0.004, IP_Z - 0.055, IP_Z + 0.055], PLASTIK, {cizgi: 0.45})}
			<mesh position={[IP_X, (ust + alt + 0.08) / 2, IP_Z]}>
				<cylinderGeometry args={[0.009, 0.009, ust - alt - 0.08, 8]} />
				<meshStandardMaterial color="#d6d1c3" roughness={0.8} />
			</mesh>
			<mesh geometry={agirlik} position={[IP_X, alt + 0.04, IP_Z]}>
				<meshStandardMaterial color="#e9e4d6" roughness={0.6} />
			</mesh>
		</group>
	);
};

/** ABD duvar düğmesi: sol duvar iç yüzünde plaka + klozet tipi anahtar (yukarı = açık). */
const DuvarDugmesi: React.FC<{acik: number}> = ({acik}) => {
	const [x, y, z] = DUGME;
	return (
		<group userData={{denetim: {montaj: true, sinif: 'elektrik'}}}>
			{kutuA([x - 0.005, x + 0.008, y - 0.062, y + 0.062, z - 0.04, z + 0.04], PLASTIK, {cizgi: 0.4})}
			<group position={[x + 0.011, y, z]} rotation={[0, 0, 0]}>
				<mesh position={[0.008, 0.008 * (acik * 2 - 1), 0]} rotation={[0, 0, (acik * 2 - 1) * -0.35]}>
					<boxGeometry args={[0.016, 0.028, 0.012]} />
					<meshStandardMaterial color="#f9f8f4" roughness={0.5} />
				</mesh>
			</group>
		</group>
	);
};

/** ABD kaçak akım korumalı priz (GFCI): plaka, iki soket, ortada TEST (kırmızı) / RESET düğmeleri. */
const GfciPriz: React.FC = () => {
	const [x, y, z] = PRIZ;
	const soket = (yy: number, k: string) => (
		<React.Fragment key={k}>
			{kutuA([x - 0.022, x + 0.022, yy - 0.016, yy + 0.016, z + 0.005, z + 0.009], '#ecebe6', {cizgi: 0.3})}
			{kutuA([x - 0.012, x - 0.007, yy - 0.006, yy + 0.008, z + 0.009, z + 0.0105], '#3a3a38', {cizgi: 0})}
			{kutuA([x + 0.007, x + 0.012, yy - 0.006, yy + 0.008, z + 0.009, z + 0.0105], '#3a3a38', {cizgi: 0})}
		</React.Fragment>
	);
	return (
		<group userData={{denetim: {montaj: true, sinif: 'elektrik'}}}>
			{kutuA([x - 0.037, x + 0.037, y - 0.06, y + 0.06, z - 0.005, z + 0.005], PLASTIK, {cizgi: 0.4})}
			{soket(y + 0.035, 'u')}
			{soket(y - 0.035, 'a')}
			{kutuA([x - 0.02, x - 0.003, y - 0.008, y + 0.008, z + 0.005, z + 0.011], '#c8372d', {cizgi: 0.2})}
			{kutuA([x + 0.003, x + 0.02, y - 0.008, y + 0.008, z + 0.005, z + 0.011], '#2f2f2d', {cizgi: 0.2})}
		</group>
	);
};

/** İngiltere tıraş makinesi prizi: yatay plaka, iki yuvarlak delik. */
const TirasPrizi: React.FC = () => {
	const [x, y, z] = TIRAS;
	return (
		<group userData={{denetim: {montaj: true, sinif: 'elektrik'}}}>
			{kutuA([x - 0.07, x + 0.07, y - 0.045, y + 0.045, z - 0.005, z + 0.009], PLASTIK, {cizgi: 0.4})}
			{kutuA([x - 0.035, x - 0.022, y - 0.006, y + 0.006, z + 0.009, z + 0.0105], '#3a3a38', {cizgi: 0})}
			{kutuA([x + 0.022, x + 0.035, y - 0.006, y + 0.006, z + 0.009, z + 0.0105], '#3a3a38', {cizgi: 0})}
		</group>
	);
};

/** Küvet bölgeleri: 0 içi, 1 üstü, 2 dışındaki 0,6 m şerit (ön + sol). Yarı saydam, çarpışma dışı. */
const Bolgeler: React.FC<{u: number}> = ({u}) => {
	const renk = [useKavramRengi('su', '#3f7fd0'), '#6fa3df', '#b3cdee'];
	const {x0, x1, z0, z1, h} = KUVET;
	const b = (a: [number, number, number, number, number, number], r: string, op: number, k: string) => (
		<mesh key={k} position={[(a[0] + a[1]) / 2, (a[2] + a[3]) / 2, (a[4] + a[5]) / 2]} userData={{denetim: {disi: true}}}>
			<boxGeometry args={[a[1] - a[0], a[3] - a[2], a[5] - a[4]]} />
			<meshBasicMaterial color={r} transparent opacity={op * u} depthWrite={false} />
		</mesh>
	);
	if (u <= 0.001) return null;
	return (
		<group>
			{b([x0 + 0.08, x1 - 0.08, 0.11, h - 0.01, z0 + 0.08, z1 - 0.08], renk[0], 0.42, 'b0')}
			{b([x0, x1, h + 0.006, BOLGE_H, z0, z1], renk[1], 0.22, 'b1')}
			{b([x0 - 0.6, x1, 0.006, BOLGE_H, z1 + 0.004, z1 + 0.6], renk[2], 0.2, 'b2o')}
			{b([x0 - 0.6, x0 - 0.004, 0.006, BOLGE_H, z0, z1], renk[2], 0.2, 'b2s')}
		</group>
	);
};

const capaKur = (o: BanyoOda): Record<BanyoCapa, V3> => ({
	dugme: o.ulke === 'us' ? [DUGME[0] + 0.02, DUGME[1], DUGME[2]] : [IP_X, RH - 0.09, IP_Z],
	ip: [IP_X, (RH + IP_UC) / 2, IP_Z],
	'ip-ucu': [IP_X, IP_UC + 0.02, IP_Z],
	'tavan-dugme': [IP_X, RH - 0.075, IP_Z],
	lamba: [LAMBA[0], RH - 0.07, LAMBA[2] + 0.18],
	priz: o.ulke === 'us' ? [PRIZ[0], PRIZ[1], PRIZ[2] + 0.012] : [TIRAS[0], TIRAS[1], TIRAS[2] + 0.012],
	kuvet: [(KUVET.x0 + KUVET.x1) / 2, KUVET.h - 0.12, KUVET.z1 + 0.006],
	kapi: [-RW / 2 - 0.02, 1.3, -0.62],
	lavabo: [LAVABO_X, 0.84, ZI + 0.47],
	bolge0: [(KUVET.x0 + KUVET.x1) / 2, KUVET.h - 0.02, (KUVET.z0 + KUVET.z1) / 2],
	bolge1: [(KUVET.x0 + KUVET.x1) / 2 + 0.3, 1.7, KUVET.z1 - 0.05],
	bolge2: [KUVET.x0 - 0.3, 1.2, KUVET.z1 + 0.55],
	oda: [0, 1.9, -1.3],
});

/** Gizli kablo yolu (yerel): düğmeden duvar içinden tavana, tavandan lambaya. */
const kabloYolu = (o: BanyoOda): V3[] =>
	o.ulke === 'us'
		? [[XI0 - 0.02, DUGME[1], DUGME[2]], [XI0 - 0.02, RH + 0.06, DUGME[2]], [LAMBA[0], RH + 0.06, LAMBA[2]], [LAMBA[0], RH + 0.01, LAMBA[2]]]
		: [[XI0 - 0.02, RH + 0.06, IP_Z], [IP_X, RH + 0.06, IP_Z], [LAMBA[0], RH + 0.06, LAMBA[2]], [LAMBA[0], RH + 0.01, LAMBA[2]]];

export const BanyoElektrik: SahneBilesen<BanyoElektrikP> = ({sn, sure, p, kamera}) => {
	const odalar = (p.odalar ?? []).slice(0, 2);
	const n = Math.max(1, odalar.length);
	const cxs = odalar.map((_, i) => (i - (n - 1) / 2) * ODA_ARA);
	const dunya = (i: number, v: V3): V3 => [v[0] + cxs[i], v[1], v[2]];
	const capalar = odalar.map((o, i) => Object.fromEntries(Object.entries(capaKur(o)).map(([a, v]) => [a, dunya(i, v)])) as Record<BanyoCapa, V3>);
	const czDis = React.useContext(CizimIlerleme);
	const ot = odalar.map((o) => (o.t === undefined || o.t <= 0.8 ? 0 : o.t));
	const odaU = odalar.map((_, i) => (ot[i] === 0 ? 1 : ara(sn, [ot[i], ot[i] + 1.2], [0, 1])));
	const gorunur = odalar.map((_, i) => ot[i] === 0 || sn >= ot[i]);
	// ışık: o odaya ait olay varsa olaydan önce kapalı
	const isikU = odalar.map((_, i) => {
		const ev = (p.isik ?? []).filter((x) => (x.oda ?? 0) === i);
		if (!ev.length) return 1;
		return Math.max(...ev.map((x) => yumusat(ara(sn, [x.t, x.t + 0.25], [0, 1]))));
	});
	// ip çekme: lambadan 0,55 sn önce aşağı, sonra geri
	const cekU = odalar.map((_, i) => {
		let c = 0;
		for (const x of (p.isik ?? []).filter((q) => (q.oda ?? 0) === i)) c = Math.max(c, ara(sn, [x.t - 0.55, x.t - 0.15], [0, 1]) * ara(sn, [x.t + 0.1, x.t + 0.5], [1, 0]));
		return yumusat(c);
	});
	const bolgeU = (i: number) => (p.bolgeler && (p.bolgeler.oda ?? 0) === i ? yumusat(ara(sn, [p.bolgeler.t, p.bolgeler.t + 0.8], [0, 1])) * (p.bolgeler.bitis === undefined ? 1 : ara(sn, [p.bolgeler.bitis, p.bolgeler.bitis + 0.6], [1, 0])) : 0);
	// kadraj
	const etiketVar = (p.etiketler ?? []).length > 0;
	const enUzunPx = Math.max(0, ...(p.etiketler ?? []).map((e) => e.metin.length * ETIKET_BOY * 0.53 + 24));
	const baslikVar = odalar.some((o) => o.baslik);
	const yAlt = -0.2;
	const yUst = RH + 0.15 + (baslikVar ? 0.75 : 0.1);
	const kadraj = (gorunen: number[]) => {
		const xa = Math.min(...gorunen.map((i) => cxs[i] - RW / 2 - 1.1));
		const xb = Math.max(...gorunen.map((i) => cxs[i] + RW / 2 + 0.1));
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
		return {t, p: [k.cx + dd * (0.1 - 0.06 * f), Math.min(RH - 0.35, k.cy + dd * 0.06), dd - 1.3] as V3, h: [k.cx, k.cy, -1.3] as V3};
	};
	const gecT = Math.max(0, ...ot);
	const anlar = gecT > 0 && n === 2
		? (() => {
				const ilk = kadraj(hepsi.filter((i) => ot[i] === 0));
				return [an(0, ilk), an(Math.max(0.3, gecT - 0.1), ilk), an(gecT + 1.6, kd), an(Math.max(sonT, gecT + 2.2), kd)];
			})()
		: [an(0, kd), an(sonT, kd)];
	const kam = (() => {
		if (kamera) return kamera;
		if (!p.yakin?.length) return kameraOrnekle(anlar);
		const yk = [...p.yakin].sort((a, b) => a.t - b.t);
		const anahtar = yk.map((y) => {
			if (!y.n || y.n === 'genel') return an(y.t, kd);
			const i = Math.min(n - 1, Math.max(0, y.oda ?? 0));
			if (ot[i] > y.t + 0.05) return an(y.t, kd);
			const c = capalar[i][y.n] ?? capalar[i].oda;
			const dd = kd.d * Math.min(1, Math.max(0.15, y.olcek ?? 0.35));
			return {t: y.t, p: [c[0] + dd * 0.18, Math.min(RH - 0.3, c[1] + dd * 0.06), c[2] + dd] as V3, h: c};
		});
		if (anahtar[0].t > 0.3) anahtar.unshift(...anlar.filter((a) => a.t < anahtar[0].t - 0.3));
		const yol = kameraBeklet(anahtar);
		const son = yol[yol.length - 1];
		return kameraOrnekle([...yol, {...son, t: Math.max(sonT, son.t + 1)}]);
	})();
	// etkin etiket çapaları (ışın denetimi)
	const etiketOp = (e: NonNullable<BanyoElektrikP['etiketler']>[number], i: number) => yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * odaU[i] * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]));
	const etkinCapalar: Record<string, V3> = {};
	(p.etiketler ?? []).forEach((e, no) => {
		const i = Math.min(n - 1, Math.max(0, e.oda ?? 0));
		if (etiketOp(e, i) <= 0.5) return;
		etkinCapalar[`etiket-${no}`] = capalar[i][e.n] ?? capalar[i].oda;
	});
	const karanlik = Math.max(0, ...odalar.map((_, i) => (gorunur[i] ? 1 - isikU[i] : 0)));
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
				for (const cx of cxs) for (const x of [cx - RW / 2 - 1.05, cx + RW / 2]) for (const y of [yAlt, RH + 0.13]) kose.push(izd([x, y, 0]));
				const kutu = {x0: Math.min(...kose.map((q) => q.x)), x1: Math.max(...kose.map((q) => q.x)), y0: Math.min(...kose.map((q) => q.y)), y1: Math.max(...kose.map((q) => q.y))};
				const girdi: DisEtiketGirdi[] = [];
				const solSira: number[] = [];
				const sagSira: number[] = [];
				(p.etiketler ?? []).forEach((e, no) => {
					const i = Math.min(n - 1, Math.max(0, e.oda ?? 0));
					const c = capalar[i][e.n] ?? capalar[i].oda;
					const s = izd(c);
					const yon: 'sol' | 'sag' = n === 2 ? (i === 0 ? 'sol' : 'sag') : 'sag';
					(yon === 'sol' ? solSira : sagSira).push(no);
					girdi.push({ax: s.x, ay: s.y, metin: e.metin, op: etiketOp(e, i), yon, no, capaId: `etiket-${no}`, capaGorunur: capaGorunurluk[`etiket-${no}`]?.gorunur});
				});
				const yuk = (no: number) => {
					const e = (p.etiketler ?? [])[no];
					const i = Math.min(n - 1, Math.max(0, e.oda ?? 0));
					return (capalar[i][e.n] ?? capalar[i].oda)[1];
				};
				for (const dizi of [solSira, sagSira]) dizi.sort((a, b) => yuk(b) - yuk(a)).forEach((no, s) => {
					const g = girdi.find((q) => q.no === no);
					if (g) g.sira = s;
				});
				const kamUzak = Math.hypot(_an.p[0] - _an.h[0], _an.p[1] - _an.h[1], _an.p[2] - _an.h[2]);
				const baslikOp = ara(kamUzak / Math.max(1, kd.d - 1.3), [0.72, 0.9], [0, 1]);
				const basliklar = odalar.map((o, i) => {
					if (!o.baslik) return null;
					const s = izd([cxs[i], RH + 0.55, 0]);
					return (
						<div key={`t${i}`} style={{position: 'absolute', left: s.x - 300, width: 600, top: Math.max(36, s.y - 30), textAlign: 'center', opacity: odaU[i] * baslikOp, fontFamily: TEKNIK, fontWeight: 600, fontSize: 40, letterSpacing: 1.5, color: PAFTA.grafit}}>
							{o.baslik}
						</div>
					);
				});
				const kablolar = odalar.map((o, i) => {
					if (!p.kablo || (p.kablo.oda ?? 0) !== i || !gorunur[i]) return null;
					const u = yumusat(ara(sn, [p.kablo.t, p.kablo.t + 1.2], [0, 1]));
					const pts = kabloYolu(o).map((v) => izd(dunya(i, v)));
					const yol = pts.map((q, k) => `${k ? 'L' : 'M'} ${q.x} ${q.y}`).join(' ');
					return <path key={`k${i}`} d={yol} fill="none" stroke={PAFTA.redline} strokeWidth={4} strokeDasharray="14 10" opacity={0.85 * u} />;
				});
				return (
					<>
						{karanlik > 0.01 ? <AbsoluteFill style={{background: '#1d2230', opacity: 0.32 * karanlik}} /> : null}
						<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
							{kablolar}
						</svg>
						{basliklar}
						{girdi.length ? <KenarEtiketleri kutu={kutu} etiketler={girdi} ustPay={120} /> : null}
					</>
				);
			}}
		>
			{odalar.map((o, i) =>
				gorunur[i] ? (
					<CizimIlerleme.Provider key={i} value={Math.min(czDis, odaU[i])}>
						<group position={[cxs[i], 0, 0]}>
							<OdaKabuk />
							<KapiKanadi />
							<Kuvet su={0} />
							<Lavabo x={LAVABO_X} f={0} z={ZI + 0.02} su={1} />
							<Lamba acik={isikU[i]} />
							{o.ulke === 'uk' ? <CekmeIp cek={cekU[i]} /> : <DuvarDugmesi acik={isikU[i]} />}
							{o.ulke === 'us' ? <GfciPriz /> : o.tiras ? <TirasPrizi /> : null}
							<Bolgeler u={bolgeU(i)} />
							{isikU[i] > 0.01 ? <pointLight position={[LAMBA[0], RH - 0.2, LAMBA[2]]} intensity={1.4 * isikU[i]} distance={4.5} color="#fff1cc" /> : null}
						</group>
					</CizimIlerleme.Provider>
				) : null,
			)}
		</Sahne3D>
	);
};

// ================================================================ KAÇAK AKIM DETAYI (2B pafta)
export type KacakCapa = 'faz' | 'notr' | 'halka' | 'role' | 'yuk' | 'kacak' | 'toprak';
export type KacakDetayP = {
	baslik?: string;
	/** Cihazın adı ("Hair dryer"). */
	yuk?: string;
	/** Sol kutunun adı: GFCI (ABD prizi) | RCD (İngiliz sigorta kutusu). */
	cihaz?: 'gfci' | 'rcd';
	/** Normal akım yazıları (giden / dönen), ör. "10 A". */
	akim?: {metin: string; t?: number};
	/** Kaçak: akımın bir kısmı su borusundan toprağa gider; halka farkı görür. */
	kacak?: {t: number; metin?: string};
	/** Röle açar: akım durur. */
	acma?: {t: number; metin?: string};
	etiketler?: {t: number; n: KacakCapa; metin: string; bitis?: number}[];
};

export const KacakDetay: SahneBilesen<KacakDetayP> = ({sn, sure, p}) => {
	const yazi = useYazi();
	const suRenk = useKavramRengi('su', SU);
	const hataRenk = useKavramRengi('hata', PAFTA.redline);
	const olc = 1 + 0.02 * ara(sn, [0, Math.max(1, sure)], [0, 1]);
	const cizU = yumusat(ara(sn, [0.05, 0.9], [0, 1]));
	const kacakU = p.kacak ? yumusat(ara(sn, [p.kacak.t, p.kacak.t + 0.8], [0, 1])) : 0;
	const acmaU = p.acma ? yumusat(ara(sn, [p.acma.t, p.acma.t + 0.35], [0, 1])) : 0;
	// geometri (px)
	const Y_FAZ = 430;
	const Y_NOTR = 640;
	const X_KUTU0 = 170;
	const X_KUTU1 = 760;
	const X_ROLE = 300;
	const X_HALKA = 560;
	const X_YUK = 1480;
	const X_YUK1 = 1720;
	const TOPRAK: [number, number] = [1600, 930];
	const FAZ_R = '#a0522d';
	const NOTR_R = PAFTA.mavi;
	const kontakAci = -32 * acmaU; // derece
	const akimVar = 1 - acmaU;
	const noktalar = (y0: number, x0: number, x1: number, yon: 1 | -1, renk: string, adet: number, k: string, op: number) =>
		Array.from({length: adet}, (_, i) => {
			const L = x1 - x0;
			const s = (((sn * 160 * yon + (i * L) / adet) % L) + L) % L;
			return <circle key={`${k}${i}`} cx={x0 + s} cy={y0} r={7} fill={renk} opacity={op} />;
		});
	const etiketYeri: Record<KacakCapa, [number, number]> = {
		faz: [1100, Y_FAZ],
		notr: [1100, Y_NOTR],
		halka: [X_HALKA, Y_FAZ - 70],
		role: [X_ROLE, Y_FAZ],
		yuk: [(X_YUK + X_YUK1) / 2, Y_FAZ - 30],
		kacak: [1600, 800],
		toprak: TOPRAK,
	};
	const etiketler = (p.etiketler ?? []).map((e) => ({...e, op: yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]))}));
	const cihazAd = p.cihaz === 'rcd' ? 'RCD' : 'GFCI';
	const halkaRenk = kacakU > 0.5 && acmaU < 0.5 ? hataRenk : PAFTA.grafit;
	const akimT = p.akim?.t ?? 0.8;
	return (
		<AbsoluteFill style={{background: PAFTA.kagit}}>
			<AbsoluteFill style={{transform: `scale(${olc})`, transformOrigin: '50% 50%'}}>
				{p.baslik ? <div style={{position: 'absolute', left: 0, width: 1920, top: 110, textAlign: 'center', fontFamily: TEKNIK, fontSize: 32, letterSpacing: 3, color: PAFTA.grafitAcik, opacity: ara(sn, [0.1, 0.5], [0, 1])}}>{p.baslik}</div> : null}
				<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
					{/* cihaz kutusu (kesikli çerçeve) */}
					<rect x={X_KUTU0} y={Y_FAZ - 120} width={X_KUTU1 - X_KUTU0} height={Y_NOTR - Y_FAZ + 240} fill="none" stroke={PAFTA.grafitAcik} strokeWidth={2.4} strokeDasharray="16 10" opacity={cizU} />
					{/* faz ve nötr hatları: röle kontaklarından sonra cihaza */}
					{[{y: Y_FAZ, r: FAZ_R}, {y: Y_NOTR, r: NOTR_R}].map(({y, r}, k) => (
						<g key={k} opacity={cizU}>
							<line x1={90} y1={y} x2={X_ROLE - 40} y2={y} stroke={r} strokeWidth={7} />
							<circle cx={X_ROLE - 40} cy={y} r={7} fill={r} />
							<g transform={`rotate(${kontakAci} ${X_ROLE - 40} ${y})`}>
								<line x1={X_ROLE - 40} y1={y} x2={X_ROLE + 40} y2={y} stroke={r} strokeWidth={7} />
							</g>
							<circle cx={X_ROLE + 40} cy={y} r={7} fill={r} />
							<line x1={X_ROLE + 40} y1={y} x2={X_YUK} y2={y} stroke={r} strokeWidth={7} />
						</g>
					))}
					{/* algılama halkası: iki hattı birlikte saran */}
					<ellipse cx={X_HALKA} cy={(Y_FAZ + Y_NOTR) / 2} rx={46} ry={(Y_NOTR - Y_FAZ) / 2 + 60} fill="none" stroke={halkaRenk} strokeWidth={kacakU > 0.5 && acmaU < 0.5 ? 16 : 13} opacity={cizU} />
					{/* cihaz (yük) */}
					<rect x={X_YUK} y={Y_FAZ - 60} width={X_YUK1 - X_YUK} height={Y_NOTR - Y_FAZ + 120} rx={18} fill={PAFTA.kagitKoyu} stroke={PAFTA.grafit} strokeWidth={3} opacity={cizU} />
					{/* akım noktaları: fazda cihaza, nötrde geri */}
					{akimVar > 0.01 ? (
						<>
							{noktalar(Y_FAZ, X_ROLE + 50, X_YUK - 10, 1, FAZ_R, 7, 'f', akimVar * cizU)}
							{noktalar(Y_NOTR, X_ROLE + 50, X_YUK - 10, -1, NOTR_R, Math.round(7 - 3 * kacakU), 'n', akimVar * cizU)}
						</>
					) : null}
					{/* kaçak yolu: cihazdan su borusuna, toprağa */}
					{kacakU > 0.01 ? (
						<g opacity={kacakU}>
							<path d={`M ${X_YUK + 120} ${Y_NOTR + 60} L ${X_YUK + 120} 760 L ${TOPRAK[0]} 760 L ${TOPRAK[0]} ${TOPRAK[1] - 40}`} fill="none" stroke={hataRenk} strokeWidth={6} strokeDasharray="16 10" />
							<rect x={TOPRAK[0] - 140} y={735} width={280} height={50} rx={25} fill="none" stroke={suRenk} strokeWidth={5} />
							{[0, 1, 2].map((k) => (
								<line key={k} x1={TOPRAK[0] - 50 + k * 18} y1={TOPRAK[1] - 40 + k * 18} x2={TOPRAK[0] + 50 - k * 18} y2={TOPRAK[1] - 40 + k * 18} stroke={PAFTA.grafit} strokeWidth={4} />
							))}
							{akimVar > 0.01
								? [0, 1].map((k) => {
										const s = ((sn * 120 + k * 160) % 320) / 320;
										return <circle key={k} cx={X_YUK + 120 + (TOPRAK[0] - X_YUK - 120) * Math.min(1, s * 2)} cy={s < 0.5 ? Y_NOTR + 60 + (760 - Y_NOTR - 60) * (s * 2) : 760} r={7} fill={hataRenk} opacity={akimVar} />;
									})
								: null}
						</g>
					) : null}
				</svg>
				<div style={{position: 'absolute', left: X_KUTU0, width: X_KUTU1 - X_KUTU0, top: Y_FAZ - 170, textAlign: 'center', fontFamily: MONO, fontSize: 34, letterSpacing: 4, color: PAFTA.grafitAcik, opacity: cizU}}>{cihazAd}</div>
				{p.yuk ? <div style={{position: 'absolute', left: X_YUK - 40, width: X_YUK1 - X_YUK + 80, top: (Y_FAZ + Y_NOTR) / 2 - 26, textAlign: 'center', fontFamily: yazi, fontWeight: 700, fontSize: 38, color: PAFTA.grafit, opacity: cizU}}>{p.yuk}</div> : null}
				{p.akim ? (
					<>
						<div style={{position: 'absolute', left: 900, width: 360, top: Y_FAZ - 70, textAlign: 'center', fontFamily: MONO, fontSize: 32, color: FAZ_R, opacity: ara(sn, [akimT, akimT + 0.5], [0, 1]) * akimVar}}>{`→ ${p.akim.metin}`}</div>
						<div style={{position: 'absolute', left: 900, width: 360, top: Y_NOTR + 22, textAlign: 'center', fontFamily: MONO, fontSize: 32, color: NOTR_R, opacity: ara(sn, [akimT, akimT + 0.5], [0, 1]) * akimVar * (1 - kacakU)}}>{`← ${p.akim.metin}`}</div>
					</>
				) : null}
				{p.kacak?.metin ? <div style={{position: 'absolute', left: X_HALKA - 320, width: 640, top: Y_NOTR + 150, textAlign: 'center', fontFamily: yazi, fontWeight: 700, fontSize: 40, color: hataRenk, opacity: kacakU * (1 - acmaU)}}>{p.kacak.metin}</div> : null}
				{p.acma?.metin ? <div style={{position: 'absolute', left: X_HALKA - 320, width: 640, top: Y_NOTR + 150, textAlign: 'center', fontFamily: yazi, fontWeight: 700, fontSize: 40, color: hataRenk, opacity: acmaU}}>{p.acma.metin}</div> : null}
				{etiketler.map((e, i) => {
					const [ax, ay] = etiketYeri[e.n];
					const sag = ax < 960;
					const tx = sag ? ax + 130 : ax - 130;
					const ty = e.n === 'toprak' ? ay + 40 : ay - 85;
					return (
						<React.Fragment key={i}>
							<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: e.op}}>
								<polyline points={`${ax},${ay} ${tx},${ty} ${sag ? tx + 20 : tx - 20},${ty}`} fill="none" stroke={RENK.yazi} strokeWidth={1.8} />
								<circle cx={ax} cy={ay} r={4.5} fill={RENK.yazi} />
							</svg>
							<div style={{position: 'absolute', ...(sag ? {left: tx + 28} : {right: 1920 - tx + 28}), top: ty - 26, fontFamily: yazi, fontWeight: 600, fontSize: ETIKET_BOY, color: RENK.yazi, opacity: e.op, whiteSpace: 'nowrap'}}>
								<span style={{padding: '3px 11px', background: 'rgba(250,249,246,0.95)'}}>{e.metin}</span>
							</div>
						</React.Fragment>
					);
				})}
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
