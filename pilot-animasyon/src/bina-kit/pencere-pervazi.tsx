/**
 * Pencere pervazı yakın planı: duvar kesitinde dar bir pencere, içeride pervaz (iç denizlik), alçak güneşin
 * ışık hüzmesi pervaza düşer ve pervaz kenarında biter. Ölçek için pervazın yanında bir el.
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Kutu, Pencere} from '../noki/parcalar';
import type {SahneBilesen} from './sahneler-a';
import {Etiket, RENK, Sahne3D, type V3, ara, yumusat} from './temel';

const IN = 0.0254;

export type PencerePervaziP = {
	/** Pervaz derinliği (inç, içeriye doğru; 3–14) ve pencere genişliği (inç). */
	pervaz?: number;
	genislik?: number;
	/** Güneşin yüksekliği (derece) ve hüzmenin belirdiği an. */
	gunes?: {t: number; aci?: number};
	/** Pervazın yanında ölçek için el, t'de belirir. */
	el?: {t: number};
	etiketler?: {t: number; n: 'pervaz' | 'isik' | 'el' | 'pencere' | 'oda'; metin: string; bitis?: number}[];
};

/** Basit el: avuç, dört parmak, başparmak (ten rengi), yerel y = 0 avucun altı. */
export const El: React.FC<{k: V3; olcek?: number}> = ({k, olcek = 1}) => (
	<group position={k} scale={olcek} userData={{denetim: {montaj: true, sinif: 'el'}}}>
		<Kutu b={[0.085, 0.022, 0.1]} k={[0, 0, 0]} renk="#e3b897" cizgi={0.35} />
		{[-0.031, -0.01, 0.011, 0.032].map((x, i) => <Kutu key={i} b={[0.018, 0.018, 0.075 - Math.abs(i - 1.5) * 0.008]} k={[x, 0.002, -0.05 - (0.075 - Math.abs(i - 1.5) * 0.008) / 2]} renk="#e3b897" cizgi={0.3} />)}
		<Kutu b={[0.02, 0.018, 0.055]} k={[0.052, 0.002, 0.005]} don={[0, -0.6, 0]} renk="#e3b897" cizgi={0.3} />
	</group>
);

export const PencerePervazi: SahneBilesen<PencerePervaziP> = ({sn, sure, p, kamera}) => {
	const D = Math.max(3, Math.min(14, p.pervaz ?? 5)) * IN; // pervaz derinliği (m)
	const W = Math.max(14, Math.min(48, p.genislik ?? 20)) * IN; // pencere genişliği (m)
	const duvar = 0.2; // duvar kalınlığı
	const y0 = 1.0; // pervaz üst yüzü
	const H = 1.4; // pencere yüksekliği
	const aci = ((p.gunes?.aci ?? 22) * Math.PI) / 180;
	const gu = p.gunes ? yumusat(ara(sn, [p.gunes.t, p.gunes.t + 1.2], [0, 1])) : 0;
	// ışık camdan girer (z = 0 dış yüz, içerisi -z), aşağı eğimle; pervaz üstüne düşen leke pervaz kenarında (z = -duvar - D) biter
	const lekeZ0 = -duvar * 0.4;
	const lekeZ1 = -duvar - D;
	const huzme = useMemo(() => {
		const g = new THREE.BufferGeometry();
		const ust = y0 + H * 0.75;
		const L = (ust - y0) / Math.tan(aci);
		const v = [
			-W / 2 + 0.04, ust, L * 0.6, W / 2 - 0.04, ust, L * 0.6, W / 2 - 0.04, y0 + 0.002, lekeZ1,
			-W / 2 + 0.04, ust, L * 0.6, W / 2 - 0.04, y0 + 0.002, lekeZ1, -W / 2 + 0.04, y0 + 0.002, lekeZ1,
		];
		g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
		return g;
	}, [W, D, aci]);
	const op = (t: number, bitis?: number) => yumusat(ara(sn, [t, t + 0.5], [0, 1])) * (bitis === undefined ? 1 : ara(sn, [bitis, bitis + 0.4], [1, 0]));
	const capa = (n: string): V3 => {
		if (n === 'pervaz') return [-W / 2 + 0.05, y0, lekeZ1 + 0.02];
		if (n === 'isik') return [0, y0 + 0.01, (lekeZ0 + lekeZ1) / 2];
		if (n === 'el') return [W / 2 - 0.07, y0 + 0.03, lekeZ1 + 0.07];
		if (n === 'oda') return [0, y0 - 0.3, lekeZ1 - 0.5];
		return [0, y0 + H * 0.6, 0.02];
	};
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [0.9, 1.75, -1.6], h: [0, y0 + 0.2, -0.15], fov: 34},
				{t: Math.max(14, sure), p: [0.75, 1.65, -1.35], h: [0, y0 + 0.15, -0.15], fov: 34},
			]}
			golgeAlan={4}
			ust={(_an, izd) => <>{(p.etiketler ?? []).map((e, i) => {
				const n = izd(capa(e.n));
				return <Etiket key={i} x={n.x} y={n.y} metin={e.metin} op={op(e.t, e.bitis)} yon={e.n === 'el' ? 'sag' : e.n === 'pervaz' ? 'ust' : 'sol'} uzak={110} boy={30} kutu />;
			})}</>}
		>
			{/* duvar: pencere boşluğunun iki yanı, altı ve üstü (kesit, içeriden görülür); duvar, pencere ve gömülü pervaz tek montaj */}
			<group userData={{denetim: {montaj: true, sinif: 'duvar'}}}>
			<Kutu b={[0.9, 2.6, duvar]} k={[-W / 2 - 0.45, 0, -duvar / 2]} renk="#ece7dc" cizgi={0.45} />
			<Kutu b={[0.9, 2.6, duvar]} k={[W / 2 + 0.45, 0, -duvar / 2]} renk="#ece7dc" cizgi={0.45} />
			<Kutu b={[W, y0 - 0.03, duvar]} k={[0, 0, -duvar / 2]} renk="#ece7dc" cizgi={0.45} />
			<Kutu b={[W, 2.6 - y0 - H, duvar]} k={[0, y0 + H, -duvar / 2]} renk="#ece7dc" cizgi={0.45} />
			<Pencere w={W} h={H} k={[0, y0, -0.03]} />
			{/* iç pervaz: duvarın iç yüzünden D kadar içeri taşan ahşap denizlik */}
			<Kutu b={[W + 0.12, 0.03, D + duvar * 0.6]} k={[0, y0 - 0.03, -duvar * 0.4 - (D + duvar * 0.6) / 2]} renk="#c79a66" cizgi={0.5} />
			</group>
			{/* güneş hüzmesi ve pervazdaki leke (pervaz kenarında biter) */}
			{gu > 0.01 ? <>
				<mesh geometry={huzme} userData={{denetim: {disi: true}}}><meshBasicMaterial color={RENK.gunes} transparent opacity={0.22 * gu} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} /></mesh>
				<Kutu b={[W - 0.08, 0.004, Math.abs(lekeZ1 - lekeZ0)]} k={[0, y0 + 0.001, (lekeZ0 + lekeZ1) / 2]} renk="#f4d27a" cizgi={0} golgeAt={false} opak={0.85 * gu} denetim={{disi: true}} />
			</> : null}
			{/* oda zemini */}
			<Kutu b={[3.2, 0.03, 2.4]} k={[0, -0.03, -duvar - 1.2]} renk="#d9c9ad" cizgi={0.3} golgeAt={false} />
			{p.el && sn >= p.el.t ? <El k={[W / 2 - 0.07, y0 + 0.002, lekeZ1 + 0.07]} olcek={yumusat(ara(sn, [p.el.t, p.el.t + 0.5], [0.6, 1]))} /> : null}
		</Sahne3D>
	);
};
