// Parsel planı ekleri (üstten bakış): bahçe öğeleri, parsel sınıfları yan yana, ortak yeşil alanlı küçük parsel bloğu,
// tek evin aynı parselde bitişik sıra evlere dönüşmesi. ParselPlan bu parçaları kullanır (sahneler-a.tsx).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Kutu, KutuEv, P} from '../noki/parcalar';
import {RENK, Sahne3D, Sayi, type V3, ara, yumusat} from './temel';

export type BahceOgesi = {tur: 'salincak' | 'kulube' | 'yanYol'; t: number; etiket?: string};

/** Kesikli parsel sınırı (zeminde). */
export const ParselCizgisi: React.FC<{x: number; z: number; w: number; d: number; op?: number; renk?: string}> = ({x, z, w, d, op = 1, renk = '#3a332b'}) => {
	const line = useMemo(() => {
		const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]].map(([a, b]) => new THREE.Vector3(x + a, 0.06, z + b));
		const g = new THREE.BufferGeometry().setFromPoints(pts);
		const m = new THREE.LineDashedMaterial({color: renk, dashSize: 0.35, gapSize: 0.2, transparent: true});
		const l = new THREE.Line(g, m);
		l.computeLineDistances();
		return l;
	}, [x, z, w, d, renk]);
	(line.material as THREE.LineDashedMaterial).opacity = op;
	return <primitive object={line} />;
};

/** Salıncak: A çerçeve iki ayak + üst kiriş + iki oturak (üstten de okunur: kiriş ve ayak çizgileri). */
const Salincak: React.FC<{k: V3; u: number}> = ({k, u}) => (
	<group position={k} scale={[1, Math.max(0.001, u), 1]} userData={{denetim: {montaj: true}}}>
		{[-1.2, 1.2].map((x) => (
			<group key={x} position={[x, 0, 0]}>
				<Kutu b={[0.1, 2.3, 0.1]} k={[0, 0, -0.55]} renk="#9a6b3f" cizgi={0.3} />
				<Kutu b={[0.1, 2.3, 0.1]} k={[0, 0, 0.55]} renk="#9a6b3f" cizgi={0.3} />
			</group>
		))}
		<Kutu b={[2.6, 0.12, 0.12]} k={[0, 2.25, 0]} renk="#7d5532" cizgi={0.3} />
		{[-0.5, 0.5].map((x) => <Kutu key={x} b={[0.5, 0.06, 0.25]} k={[x, 0.55, 0]} renk="#c8372d" cizgi={0.3} />)}
	</group>
);

/** Bahçe kulübesi: küçük kutu ev. */
const Kulube: React.FC<{k: V3; u: number}> = ({k, u}) => (
	<group position={k} scale={[1, Math.max(0.001, u), 1]}>
		<KutuEv k={[0, 0, 0]} w={2.6} d={3.0} h={2.3} />
	</group>
);

export type BahceYerleri = {salincak: V3; kulube: V3; yanYol: {x: number; z0: number; z1: number}};

/** Bahçe öğeleri; yerler parsele göre hesaplanmış olarak verilir. */
export const BahceOgeleri: React.FC<{sn: number; ogeler: BahceOgesi[]; yer: BahceYerleri}> = ({sn, ogeler, yer}) => (
	<>
		{ogeler.map((o, i) => {
			const u = yumusat(ara(sn, [o.t, o.t + 0.7], [0, 1]));
			if (u <= 0.01) return null;
			if (o.tur === 'salincak') return <Salincak key={i} k={yer.salincak} u={u} />;
			if (o.tur === 'kulube') return <Kulube key={i} k={yer.kulube} u={u} />;
			const L = Math.max(0.01, (yer.yanYol.z1 - yer.yanYol.z0) * u);
			return <Kutu key={i} b={[1.0, 0.03, L]} k={[yer.yanYol.x, 0.04, yer.yanYol.z1 - L / 2]} renk="#d8d2c4" cizgi={0.2} golgeAt={false} denetim={{disi: true}} />;
		})}
	</>
);

/** Bahçe öğesi etiketlerinin dünya konumu. */
export const bahceEtiketYeri = (o: BahceOgesi, yer: BahceYerleri): V3 =>
	o.tur === 'salincak' ? [yer.salincak[0], 2.6, yer.salincak[2]] : o.tur === 'kulube' ? [yer.kulube[0], 2.6, yer.kulube[2]] : [yer.yanYol.x, 0.1, (yer.yanYol.z0 + yer.yanYol.z1) / 2];

/** Sıra evler: lot genişliğini adet eşit bitişik birime böler (aradaki yan duvarlar ortak). */
export const SiraEvler: React.FC<{x: number; z: number; w: number; d: number; adet: number; u: number}> = ({x, z, w, d, adet, u}) => {
	const bw = w / adet;
	return (
		<group position={[x, 0, z]} scale={[1, Math.max(0.001, u), 1]} userData={{denetim: {montaj: true, kapsayan: true}}}>
			{Array.from({length: adet}, (_, i) => {
				const h = 8.4 - (i % 2) * 0.5;
				return (
					<group key={i}>
						<Kutu b={[bw - 0.02, h, d]} k={[-w / 2 + bw * (i + 0.5), 0, 0]} renk={i % 2 ? '#e6ded0' : '#efe9de'} cizgi={0.5} />
						<Kutu b={[bw - 0.3, 0.04, d - 0.3]} k={[-w / 2 + bw * (i + 0.5), h, 0]} renk={i % 2 ? '#b8ab98' : '#c9bda9'} cizgi={0.25} golgeAt={false} />
					</group>
				);
			})}
		</group>
	);
};

export const kameraYuk = (en: number, boy: number) => Math.max(boy, en / 1.78) / (2 * Math.tan((7.5 * Math.PI) / 180));

// ---------------------------------------------------------------- parsel sınıfları yan yana
export type ParselSinifi = {etiket: string; genislik: number; derinlik: number};
export type ParselSiniflariP = {
	siniflar: ParselSinifi[];
	/** Belirme zamanı (her sınıf sırayla). */
	t0?: number;
	/** Seçilen sınıf (1'den) t'de incelir: daralır ve soluklaşır; ötekiler kalır. */
	incel?: {t: number; parsel: number; etiket?: string};
	/** Bahçe öğeleri bu parselin bahçesine (1'den; varsayılan ortadaki). */
	bahceParsel?: number;
	bahceOgeleri?: BahceOgesi[];
};

export const ParselSiniflari: React.FC<{sn: number; p: ParselSiniflariP; kamera?: unknown}> = ({sn, p, kamera}) => {
	const ARA = 4;
	const n = p.siniflar.length;
	const toplamW = p.siniflar.reduce((t, s) => t + s.genislik, 0) + ARA * (n - 1);
	const enD = Math.max(...p.siniflar.map((s) => s.derinlik));
	// parsellerin ön sınırları aynı hizada (yol önde, +z)
	let x = -toplamW / 2;
	const yer = p.siniflar.map((s) => {
		const cx = x + s.genislik / 2;
		x += s.genislik + ARA;
		return {...s, cx, cz: enD / 2 - s.derinlik / 2};
	});
	const t0 = p.t0 ?? 0.5;
	const bi = Math.max(0, Math.min(n - 1, (p.bahceParsel ?? Math.ceil(n / 2)) - 1));
	const ii = p.incel ? Math.max(0, Math.min(n - 1, p.incel.parsel - 1)) : -1;
	const iU = p.incel ? yumusat(ara(sn, [p.incel.t, p.incel.t + 1.6], [0, 1])) : 0;
	// ev ön sınırdan 6 m geride, taban 6,2 × 6,8 (bütün parsellerde aynı ev)
	const evZ = (s: (typeof yer)[number]) => s.cz + s.derinlik / 2 - 6 - 3.4;
	const b = yer[bi];
	const bahceYer: BahceYerleri = {
		salincak: [b.cx - b.genislik * 0.2, 0, b.cz - b.derinlik / 2 + Math.min(5, b.derinlik * 0.18)],
		kulube: [b.cx + b.genislik * 0.28, 0, b.cz - b.derinlik / 2 + 2.4],
		yanYol: {x: b.cx + b.genislik / 2 - 1.2, z0: b.cz - b.derinlik / 2 + 4, z1: b.cz + b.derinlik / 2},
	};
	const yukseklik = kameraYuk(toplamW + 14, enD + 22);
	return (
		<Sahne3D
			sn={sn}
			kamera={(kamera as never) ?? [
				{t: 0, p: [0, yukseklik, 1.5], h: [0, 0, 0], fov: 15},
				{t: 12, p: [0, yukseklik * 0.94, 1.4], h: [0, 0, 0], fov: 15},
			]}
			golgeAlan={Math.max(40, toplamW)}
			sis={[yukseklik * 1.6, yukseklik * 3]}
			ust={(_an, izd) => (
				<>
					{yer.map((s, i) => {
						const q = izd([s.cx, 0.06, enD / 2 + 1.6]);
						const op = ara(sn, [t0 + i * 0.5 + 0.3, t0 + i * 0.5 + 0.8], [0, 1]) * (i === ii ? 1 - 0.6 * iU : 1);
						return <Sayi key={i} x={q.x} y={q.y + 20} deger={s.etiket} op={op} boy={30} kutu />;
					})}
					{p.incel?.etiket && ii >= 0 ? (() => {
						const q = izd([yer[ii].cx, 0.06, yer[ii].cz]);
						return <Sayi x={q.x} y={q.y} deger={p.incel!.etiket!} op={ara(sn, [p.incel!.t + 0.8, p.incel!.t + 1.3], [0, 1])} boy={30} kutu renk={RENK.kirmizi} />;
					})() : null}
					{(p.bahceOgeleri ?? []).filter((o) => o.etiket).map((o, i) => {
						const q = izd(bahceEtiketYeri(o, bahceYer));
						return <Sayi key={'b' + i} x={q.x} y={q.y - 18} deger={o.etiket!} op={ara(sn, [o.t + 0.5, o.t + 0.9], [0, 1]) * (bi === ii ? 1 - iU : 1)} boy={24} kutu />;
					})}
				</>
			)}
		>
			{yer.map((s, i) => {
				const u = yumusat(ara(sn, [t0 + i * 0.5, t0 + i * 0.5 + 0.8], [0, 1]));
				if (u <= 0.01) return null;
				const kucul = i === ii ? 1 - 0.45 * iU : 1;
				const op = i === ii ? 1 - 0.65 * iU : 1;
				return (
					<group key={i}>
						{/* çim: parsel alanı (incelen sınıf daralır ve soluklaşır) */}
						<mesh position={[s.cx, 0.03, s.cz]} rotation={[-Math.PI / 2, 0, 0]} scale={[Math.max(0.001, s.genislik * u * kucul), Math.max(0.001, s.derinlik * u * kucul), 1]} userData={{denetim: {disi: true}}}>
							<planeGeometry args={[1, 1]} />
							<meshBasicMaterial color="#b9cf9f" transparent opacity={0.85 * op} depthWrite={false} toneMapped={false} />
						</mesh>
						<ParselCizgisi x={s.cx} z={s.cz} w={s.genislik * kucul} d={s.derinlik * kucul} op={op} />
						{op > 0.5 ? <KutuEv k={[s.cx, 0, evZ(s)]} w={6.2} d={6.8} h={5.9} /> : null}
					</group>
				);
			})}
			{p.bahceOgeleri ? <BahceOgeleri sn={sn} ogeler={bi === ii && iU > 0.5 ? [] : p.bahceOgeleri} yer={bahceYer} /> : null}
			<Kutu b={[toplamW + 40, 0.04, 6]} k={[0, 0, enD / 2 + 4.2]} renk={P.yol} cizgi={0.25} golgeAt={false} />
		</Sahne3D>
	);
};

// ---------------------------------------------------------------- ortak yeşil alanlı küçük parsel bloğu
export type OrtakAlanP = {
	/** Her sırada parsel sayısı (iki sıra, yeşil alan ortada). */
	adet?: number;
	t0?: number;
	/** Ortak alan t'de belirir. */
	alan: {t: number; etiket?: string};
	etiket?: string;
};

export const OrtakAlan: React.FC<{sn: number; p: OrtakAlanP; kamera?: unknown}> = ({sn, p, kamera}) => {
	const n = Math.max(3, Math.min(6, p.adet ?? 4));
	const LW = 7.2;
	const LD = 11;
	const GD = 12;
	const W = n * LW;
	const t0 = p.t0 ?? 0.5;
	const sira = [-1, 1].flatMap((s) => Array.from({length: n}, (_, i) => ({x: -W / 2 + LW * (i + 0.5), z: s * (GD / 2 + LD / 2), s})));
	const gU = yumusat(ara(sn, [p.alan.t, p.alan.t + 0.9], [0, 1]));
	const yukseklik = kameraYuk(W + 20, 2 * LD + GD + 30);
	return (
		<Sahne3D
			sn={sn}
			kamera={(kamera as never) ?? [
				{t: 0, p: [0, yukseklik, 1.5], h: [0, 0, 0], fov: 15},
				{t: 12, p: [0, yukseklik * 0.94, 1.4], h: [0, 0, 0], fov: 15},
			]}
			golgeAlan={Math.max(40, W)}
			sis={[yukseklik * 1.6, yukseklik * 3]}
			ust={(_an, izd) => {
				const g = izd([0, 0.06, 0]);
				const e = izd([0, 0.06, GD / 2 + LD + 2.4]);
				return (
					<>
						{p.alan.etiket ? <Sayi x={g.x} y={g.y} deger={p.alan.etiket} op={ara(sn, [p.alan.t + 0.5, p.alan.t + 1], [0, 1])} boy={30} kutu /> : null}
						{p.etiket ? <Sayi x={e.x} y={e.y + 16} deger={p.etiket} op={ara(sn, [t0 + 0.6, t0 + 1.1], [0, 1])} boy={28} kutu /> : null}
					</>
				);
			}}
		>
			{sira.map((l, k) => {
				const u = yumusat(ara(sn, [t0 + k * 0.06, t0 + k * 0.06 + 0.6], [0, 1]));
				if (u <= 0.01) return null;
				// ev parselin yol tarafında (dış kenar); yeşil alana bakan yarı arka bahçe
				const evZ = l.z + l.s * (LD / 2 - 2.0 - 2.6);
				return (
					<group key={k}>
						<ParselCizgisi x={l.x} z={l.z} w={LW} d={LD} op={u} />
						<group scale={[1, Math.max(0.001, u), 1]}>
							<KutuEv k={[l.x, 0, evZ]} w={5.2} d={5.2} h={5.6} />
						</group>
					</group>
				);
			})}
			{gU > 0.01 ? (
				<mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[W * gU, GD * gU, 1]} userData={{denetim: {disi: true}}}>
					<planeGeometry args={[1, 1]} />
					<meshBasicMaterial color="#8fbf78" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
				</mesh>
			) : null}
			{[-1, 1].map((s) => <Kutu key={s} b={[W + 30, 0.04, 5]} k={[0, 0, s * (GD / 2 + LD + 2.5)]} renk={P.yol} cizgi={0.25} golgeAt={false} />)}
		</Sahne3D>
	);
};
