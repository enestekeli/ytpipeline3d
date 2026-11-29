/**
 * Yan bahçe (side yard): iki ev arasındaki dar şerit ve parsel sınırı, 3D.
 *
 * A evi solda, sağ yan duvarı parsel sınırına `uzaklik` ft uzakta; B (komşu) sınırın öbür yanında.
 * Zeminde sınırdan ölçülen bantlar (0–3 ft, 3–5 ft, 5 ft+), sonradan dolan ölçü, A'nın yan duvarında
 * panel ızgarası ve açıklık oranı sayacı, A'nın yan penceresinden B'nin mutfağına bakış çizgisi.
 * Evlerin pencere düzeni duvar duvar verilir (EskiEv `pencereler`) ve t'de değişebilir.
 */
import React from 'react';
import {ESKI_EV_H, EskiEv, type EvPencereleri, Kutu, P, yuzPencereleri} from '../noki/parcalar';
import {Delta, RevizyonBulutu} from './pafta';
import type {SahneBilesen} from './sahneler-a';
import {Etiket, MONO, PAFTA, RENK, Sahne3D, type V3, ara, useYazi, yumusat} from './temel';

const FT = 0.3048;
const EV_W = 6.6;
const EV_D = 6.2;

export type YanBahceP = {
	/** A evi (solda): sağ yan duvarının parsel sınırına uzaklığı (ft), pencere düzeni ve t'de geçtiği düzen. */
	a: {uzaklik: number; ev?: 'kirma' | 'besik'; pencereler?: EvPencereleri; sonra?: {t: number; pencereler: EvPencereleri}; etiket?: string;
		/** A'nın sağ yan duvarında pencerelere ek açıklıklar: yan kapı (öne yakın) ve havalandırma menfezi (alta yakın). */
		yanAcikliklar?: {kapi?: boolean; menfez?: boolean}};
	/** B evi (komşu, sağda): sol yan duvarının sınıra uzaklığı (ft). Verilmezse komşu ev yok. */
	b?: {uzaklik: number; ev?: 'kirma' | 'besik'; pencereler?: EvPencereleri; etiket?: string; mutfak?: boolean};
	/** Sınırdan A'ya doğru zemin bantları (ft): her bant t'de boyanır, etiketi yanında. */
	bantlar?: {bas: number; son: number; t: number; etiket: string; renk?: 'kirmizi' | 'sari' | 'yesil'; sonra?: {t: number; son: number; etiket?: string}}[];
	/** A evinde sprinkler başlıkları t'de belirir (yan duvarın üst kenarında, saçak altında). */
	sprinkler?: {t: number; etiket?: string};
	/** A'nın yan duvarındaki açıklık türleri t'de kırmızı çarpıyla iptal edilir ve kalkar (boş duvar kalır). */
	iptal?: {t: number; tur: 'pencere' | 'kapi' | 'menfez'}[];
	/** A'nın yan duvarından sınıra ölçü: bosT'de çizgi "?" ile, t'de metin. */
	olcu?: {bosT?: number; t: number; metin: string; sonra?: {t: number; metin: string}};
	/** A'nın yan duvarında panel ızgarası; `acik` panel (varsayılan 1) açıklığa izin verilen pay olarak boyanır. */
	paneller?: {t: number; adet?: number; acik?: number};
	/** Açıklık oranı sayacı: dolum `deger`e (0–1) çıkar, `sinir` çizgisinde durur. deger verilmezse ve camlar varsa A'nın yan pencerelerinin gerçek payı. */
	oran?: {t: number; deger?: number; sinir?: number; etiket?: string};
	/** A'nın sağ yan duvarındaki gerçek pencereler sırayla boyanır (camların toplam alanı = sayacın dolduğu pay). */
	camlar?: {t: number; bitis?: number};
	/** Bantların üstünde numaralı revizyon bulutları: bant = bantlar dizisindeki sıra (0'dan). */
	bulutlar?: {t: number; bant: number; no?: number; r?: number}[];
	/** A'nın yan penceresinden B'nin karşı penceresine kesikli bakış çizgisi. */
	bakis?: {t: number; bitis?: number; hedef?: 'pencere' | 'duvar'; ac?: number};
	etiketler?: {t: number; n: 'a-yan' | 'b-yan' | 'sinir' | 'bahce' | 'a-on' | 'b-on' | 'a-cam'; metin: string; bitis?: number}[];
};

/** EskiEv'in sag yüzü pencereleri (pencereler.sag yoksa varsayılan iki küçük pencere). */
const sagCamlar = (pen: EvPencereleri | undefined, d: number) => (pen?.sag ? yuzPencereleri(pen.sag, d, false) : [{u: 1.4, y: 3.8, w: 0.8, h: 1.0}, {u: -1.2, y: 1.4, w: 0.8, h: 1.0}]);

const BANT_RENK = {kirmizi: '#d99a92', sari: '#e7cd8e', yesil: '#b5cf9f'};
const bantRengi = (r: string | undefined, i: number) => (r === 'kirmizi' || r === 'sari' || r === 'yesil' ? BANT_RENK[r] : [BANT_RENK.kirmizi, BANT_RENK.sari, BANT_RENK.yesil][i % 3]);

export const YanBahce: SahneBilesen<YanBahceP> = ({sn, sure, p, kamera}) => {
	const yazi = useYazi();
	// sınır x = 0; A'nın sağ yan duvarı x = -uzA, B'nin sol yan duvarı x = +uzB
	const uzA = Math.max(0.3, p.a.uzaklik * FT);
	const uzB = p.b ? Math.max(0.3, p.b.uzaklik * FT) : 0;
	const ax = -uzA - EV_W / 2;
	const bx = uzB + EV_W / 2;
	// iptal edilen pencereler çarpıdan sonra kalkar: yan duvar penceresiz kalır
	const iptalT = (tur: string) => (p.iptal ?? []).find((x) => x.tur === tur)?.t;
	const pIptal = iptalT('pencere');
	const aPencere0 = p.a.sonra && sn >= p.a.sonra.t ? p.a.sonra.pencereler : p.a.pencereler;
	const aPencere = pIptal !== undefined && sn >= pIptal + 0.9 ? {...(aPencere0 ?? {}), sag: 'yok' as const} : aPencere0;
	// bakış duvarda biterse B'nin karşı yan duvarı penceresizdir
	const bPencere = p.bakis?.hedef === 'duvar' ? {...(p.b?.pencereler ?? {}), sol: 'yok' as const} : p.b?.pencereler ?? {sol: 'normal' as const};
	// bant sınırı zamanla kayar (ör. sprinkler: 5 ft → 3 ft)
	const bantSon = (b: NonNullable<YanBahceP['bantlar']>[number]) => (b.sonra ? b.son + (b.sonra.son - b.son) * yumusat(ara(sn, [b.sonra.t, b.sonra.t + 1.2], [0, 1])) : b.son);
	const bantEtiket = (b: NonNullable<YanBahceP['bantlar']>[number]) => (b.sonra?.etiket && sn >= b.sonra.t + 0.6 ? b.sonra.etiket : b.etiket);
	const op = (t: number, bitis?: number) => yumusat(ara(sn, [t, t + 0.5], [0, 1])) * (bitis === undefined ? 1 : ara(sn, [bitis, bitis + 0.4], [1, 0]));
	const capa = (n: string): V3 => {
		if (n === 'a-yan') return [-uzA + 0.05, 3.0, 0.6];
		if (n === 'b-yan') return [uzB - 0.05, 3.0, 0.6];
		if (n === 'sinir') return [0, 0.1, EV_D / 2 - 0.4];
		if (n === 'bahce') return [-uzA / 2, 0.1, 0];
		if (n === 'b-on') return [bx, 4.2, EV_D / 2 + 0.05];
		if (n === 'a-cam') {
			const c = yanCam[0] ?? {u: 0, y: 3, w: 1, h: 1};
			return [-uzA + 0.1, c.y + c.h / 2, -c.u];
		}
		return [ax, 4.2, EV_D / 2 + 0.05];
	};
	const panelAdet = Math.max(2, Math.min(6, p.paneller?.adet ?? 4));
	const yanCam = sagCamlar(aPencere, EV_D);
	const camPay = yanCam.reduce((a, c) => a + c.w * c.h, 0) / (EV_D * ESKI_EV_H);
	type ZeminYazi = {k: string; ax: number; ay: number; metin: string; boy: number; renk: string; mono?: boolean; op: number; zemin: boolean};
	/** Zemin yazılarını yerleştirir: istenen yerden başlar, öncekilerle çakışırsa aşağı (sonra yukarı) kayar; kayan yazıya kılavuz çizgisi. */
	const yerlestir = (liste: ZeminYazi[]) => {
		const kutular: {x0: number; y0: number; x1: number; y1: number}[] = [];
		return liste.filter((z) => z.op > 0.01).map((z) => {
			const g = Math.max(80, z.metin.length * z.boy * (z.mono ? 0.62 : 0.56) + 24);
			const h = z.boy + 12;
			let x0 = Math.max(24, Math.min(1896 - g, z.ax - g / 2));
			let y0 = z.ay - h / 2;
			const carpar = (a: {x0: number; y0: number; x1: number; y1: number}) => kutular.some((b) => a.x0 < b.x1 + 8 && a.x1 > b.x0 - 8 && a.y0 < b.y1 + 6 && a.y1 > b.y0 - 6);
			for (let adim = 0; adim < 14; adim++) {
				const dy = adim === 0 ? 0 : (adim % 2 ? 1 : -1) * Math.ceil(adim / 2) * (h + 8);
				const k = {x0, y0: z.ay - h / 2 + dy, x1: x0 + g, y1: z.ay + h / 2 + dy};
				if (k.y1 > 880) continue;
				if (!carpar(k)) { y0 = k.y0; break; }
			}
			const kutu = {x0, y0, x1: x0 + g, y1: y0 + h};
			kutular.push(kutu);
			const kaydi = Math.abs(y0 + h / 2 - z.ay) > 6;
			return <React.Fragment key={z.k}>
				{kaydi ? <svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: z.op}}><line x1={z.ax} y1={z.ay} x2={x0 + g / 2} y2={y0 + (y0 > z.ay ? 0 : h)} stroke={PAFTA.grafitAcik} strokeWidth={2} /><circle cx={z.ax} cy={z.ay} r={4} fill={PAFTA.grafitAcik} /></svg> : null}
				<div style={{position: 'absolute', left: x0, top: y0, width: g, height: h, lineHeight: h + 'px', textAlign: 'center', fontFamily: z.mono ? MONO : yazi, fontSize: z.boy, fontWeight: 800, color: z.renk, letterSpacing: z.mono ? 0 : 1, opacity: z.op, background: z.zemin ? 'rgba(250,249,246,.92)' : 'transparent'}}>{z.metin}</div>
			</React.Fragment>;
		});
	};
	return (
		<Sahne3D
			sn={sn}
			// önden ve hafif sağdan: A'nın sağ yan duvarı, sınır ve bahçe şeridi görünür
			kamera={kamera ?? [
				{t: 0, p: [5.5, 7.2, 17.5], h: [-1.6, 2.6, 0], fov: 38},
				{t: Math.max(16, sure), p: [4.8, 6.8, 16.2], h: [-1.6, 2.6, 0], fov: 38},
			]}
			golgeAlan={16}
			ust={(_an, izd) => (
				<>
					{yerlestir([
						// önce ölçü (sınıra en yakın, sayı), sonra bantlar (sınırdan dışa), en son ev adları
						...(p.olcu ? [(() => {
							const n = izd([-uzA / 2, 0.06, EV_D / 2 + 0.3]);
							const dolu = sn >= p.olcu.t;
							const metin = p.olcu.sonra && sn >= p.olcu.sonra.t ? p.olcu.sonra.metin : p.olcu.metin;
							return {k: 'olcu', ax: n.x, ay: n.y + 26, metin: dolu ? metin : '?', boy: 30, renk: dolu ? RENK.kirmizi : PAFTA.grafitAcik, mono: true, op: op(p.olcu.bosT ?? p.olcu.t), zemin: true};
						})()] : []),
						...(p.bantlar ?? []).map((b, i) => {
							const n = izd([-((b.bas + bantSon(b)) / 2) * FT, 0.05, EV_D / 2 + 1.0]);
							return {k: 'bt' + i, ax: n.x, ay: n.y, metin: bantEtiket(b), boy: 30, renk: PAFTA.grafit, op: op(b.t + 0.3), zemin: true};
						}),
						...(p.sprinkler?.etiket ? [(() => {
							const n = izd([-uzA + 0.1, ESKI_EV_H - 0.5, -1.9]);
							return {k: 'spr', ax: n.x + 90, ay: n.y - 30, metin: p.sprinkler!.etiket!, boy: 28, renk: RENK.kirmizi, op: op(p.sprinkler!.t + 0.4), zemin: true};
						})()] : []),
						...([[p.a.etiket, ax], [p.b?.etiket, bx]] as [string | undefined, number][]).filter(([m]) => m).map(([m, x], i) => {
							const n = izd([x, 0, EV_D / 2 + 1.4]);
							return {k: 'ev' + i, ax: n.x, ay: n.y + 18, metin: m!, boy: 28, renk: PAFTA.grafit, op: ara(sn, [0.3, 0.8], [0, 1]), zemin: false};
						}),
					])}
					{p.oran ? (() => {
						const u = yumusat(ara(sn, [p.oran.t + 0.4, p.oran.t + 2.4], [0, 1]));
						const sinir = p.oran.sinir ?? 0.25;
						const v = Math.min(p.oran.deger ?? (p.camlar ? camPay : 0), sinir) * u;
						const W = 420;
						return <div style={{position: 'absolute', left: 1360, top: 190, width: W + 40, padding: 20, background: 'rgba(250,249,246,.94)', border: `2px solid ${PAFTA.grafit}`, fontFamily: yazi, opacity: op(p.oran.t)}}>
							<div style={{fontSize: 28, fontWeight: 800, color: PAFTA.grafit, marginBottom: 12}}>{p.oran.etiket ?? 'Side wall openings'}</div>
							<div style={{position: 'relative', height: 34, width: W, background: '#ebe6db', border: `2px solid ${PAFTA.grafit}`}}>
								<div style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: W * v, background: '#6e91a0'}} />
								<div style={{position: 'absolute', left: W * sinir - 2, top: -10, bottom: -10, width: 4, background: RENK.kirmizi}} />
							</div>
							<div style={{fontFamily: MONO, fontSize: 26, color: PAFTA.grafit, marginTop: 10}}>{Math.round(v * 100)}% <span style={{color: RENK.kirmizi}}>· limit {Math.round(sinir * 100)}%</span></div>
						</div>;
					})() : null}
					{(p.bulutlar ?? []).map((b, i) => {
						const bt = p.bantlar?.[b.bant];
						if (!bt) return null;
						// bulutlar bant etiketlerinin (ön) gerisinde, yard boyunca kademeli: dar bantlarda üst üste binmez
						const q = izd([-((bt.bas + bt.son) / 2) * FT, 0.05, EV_D / 2 - 1.2 - i * 2.6]);
						const u = yumusat(ara(sn, [b.t, b.t + 0.6], [0, 1]));
						const r = b.r ?? 34;
						return <React.Fragment key={'bl' + i}>
							<RevizyonBulutu x={q.x} y={q.y} r={r} u={u} />
							<Delta x={q.x - r * 1.12} y={q.y - r * 1.12} n={b.no ?? i + 1} op={ara(u, [0.6, 1], [0, 1])} />
						</React.Fragment>;
					})}
					{(p.etiketler ?? []).map((e, i) => {
						const n = izd(capa(e.n));
						return <Etiket key={'e' + i} x={n.x} y={n.y} metin={e.metin} op={op(e.t, e.bitis)} yon={e.n === 'b-yan' || e.n === 'b-on' ? 'sag' : 'sol'} uzak={110} boy={30} kutu />;
					})}
				</>
			)}
		>
			{/* sınır çizgisi (kesikli, kırmızı) */}
			{Array.from({length: 12}, (_, i) => <Kutu key={'sn' + i} b={[0.1, 0.03, 0.5]} k={[0, 0.03, -6.5 + i * 1.1]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />)}
			{/* bantlar: sınırdan A'ya doğru */}
			{(p.bantlar ?? []).map((b, i) => {
				const u = yumusat(ara(sn, [b.t, b.t + 0.6], [0, 1]));
				if (u <= 0.01) return null;
				const x0 = -bantSon(b) * FT;
				const x1 = -b.bas * FT;
				return <Kutu key={'b' + i} b={[Math.max(0.02, x1 - x0), 0.012, 12 * u]} k={[(x0 + x1) / 2, 0.012 + i * 0.002, 0]} renk={bantRengi(b.renk, i)} cizgi={0} golgeAt={false} denetim={{disi: true}} />;
			})}
			{/* ölçü: A'nın yan duvarından sınıra */}
			{p.olcu && sn >= (p.olcu.bosT ?? p.olcu.t) ? <group userData={{denetim: {disi: true}}}>
				<Kutu b={[uzA, 0.03, 0.06]} k={[-uzA / 2, 0.07, EV_D / 2 + 0.2]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />
				<Kutu b={[0.05, 0.03, 0.45]} k={[-uzA, 0.07, EV_D / 2 + 0.2]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />
				<Kutu b={[0.05, 0.03, 0.45]} k={[0, 0.07, EV_D / 2 + 0.2]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />
			</group> : null}
			{/* evler */}
			<group userData={{denetim: {montaj: true, sinif: 'ev-a'}}}><EskiEv k={[ax, 0, 0]} w={EV_W} d={EV_D} tip={p.a.ev === 'besik' ? 'beşik' : 'kirma'} pencereler={aPencere} /></group>
			{p.b ? <group userData={{denetim: {montaj: true, sinif: 'ev-b'}}}><EskiEv k={[bx, 0, 0]} w={EV_W} d={EV_D} tip={p.b.ev === 'besik' ? 'beşik' : 'kirma'} pencereler={bPencere} /></group> : null}
			{/* A'nın yan kapısı ve menfezi (yan duvarın dış yüzünde); iptal edilince çarpıdan sonra kalkar */}
			{p.a.yanAcikliklar?.kapi && !(iptalT('kapi') !== undefined && sn >= iptalT('kapi')! + 0.9) ? <group userData={{denetim: {disi: true}}}>
				<Kutu b={[0.06, 2.1, 0.95]} k={[-uzA + 0.03, 0.15, EV_D / 2 - 1.1]} renk="#8a6a4a" cizgi={0.5} golgeAt={false} denetim={{disi: true}} />
				<Kutu b={[0.08, 0.06, 0.12]} k={[-uzA + 0.07, 1.15, EV_D / 2 - 1.45]} renk="#d8c27a" cizgi={0} golgeAt={false} denetim={{disi: true}} />
			</group> : null}
			{p.a.yanAcikliklar?.menfez && !(iptalT('menfez') !== undefined && sn >= iptalT('menfez')! + 0.9) ? <group userData={{denetim: {disi: true}}}>
				<Kutu b={[0.05, 0.32, 0.55]} k={[-uzA + 0.03, 0.55, -EV_D / 2 + 1.3]} renk="#7a7a74" cizgi={0.4} golgeAt={false} denetim={{disi: true}} />
				{[0, 1, 2, 3].map((j) => <Kutu key={j} b={[0.07, 0.03, 0.5]} k={[-uzA + 0.05, 0.6 + j * 0.065, -EV_D / 2 + 1.3]} renk="#3d3c38" cizgi={0} golgeAt={false} denetim={{disi: true}} />)}
			</group> : null}
			{/* iptal çarpıları: yan duvar düzleminde iki kırmızı çubuk */}
			{(p.iptal ?? []).flatMap((x, i) => {
				const u = yumusat(ara(sn, [x.t, x.t + 0.4], [0, 1])) * ara(sn, [x.t + 1.1, x.t + 1.5], [1, 0]);
				if (u <= 0.01) return [];
				const yerler: {y: number; z: number; s: number}[] = x.tur === 'kapi' ? [{y: 1.2, z: EV_D / 2 - 1.1, s: 1.3}] : x.tur === 'menfez' ? [{y: 0.71, z: -EV_D / 2 + 1.3, s: 0.6}] : sagCamlar(aPencere0, EV_D).map((c) => ({y: c.y + c.h / 2, z: -c.u, s: Math.max(c.w, c.h) * 1.05}));
				return yerler.flatMap((q, j) => [1, -1].map((s) => (
					<group key={'ip' + i + '-' + j + s} position={[-uzA + 0.12, q.y, q.z]} rotation={[(s * Math.PI) / 4, 0, 0]} userData={{denetim: {disi: true}}}>
						<Kutu b={[0.03, 0.1, q.s * 1.35 * u]} k={[0, -0.05, 0]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />
					</group>
				)));
			})}
			{/* sprinkler: A'nın yan duvarının üst kenarında boru ve başlıklar */}
			{p.sprinkler ? (() => {
				const u = yumusat(ara(sn, [p.sprinkler.t, p.sprinkler.t + 0.6], [0, 1]));
				if (u <= 0.01) return null;
				return <group userData={{denetim: {disi: true}}}>
					<Kutu b={[0.06, 0.06, (EV_D - 0.6) * u]} k={[-uzA + 0.06, ESKI_EV_H - 0.45, 0]} renk="#c8372d" cizgi={0} golgeAt={false} denetim={{disi: true}} />
					{[-1.9, 0, 1.9].map((z, j) => (
						<group key={j} position={[-uzA + 0.1, ESKI_EV_H - 0.62, z]} scale={[u, u, u]}>
							<Kutu b={[0.08, 0.16, 0.08]} k={[0, 0, 0]} renk="#b8341f" cizgi={0} golgeAt={false} denetim={{disi: true}} />
							<Kutu b={[0.2, 0.03, 0.2]} k={[0, -0.03, 0]} renk="#d9d4c8" cizgi={0} golgeAt={false} denetim={{disi: true}} />
						</group>
					))}
				</group>;
			})() : null}
			{/* açılan yan pencere: A'nın ilk yan camının kanadı dışa döner */}
			{p.bakis?.ac !== undefined && yanCam[0] ? (() => {
				const c = yanCam[0];
				const a = yumusat(ara(sn, [p.bakis!.ac!, p.bakis!.ac! + 0.7], [0, 1])) * 1.15;
				return <group position={[-uzA + 0.04, c.y, -c.u - c.w / 2]} rotation={[0, -a, 0]} userData={{denetim: {disi: true}}}>
					<Kutu b={[0.05, c.h, c.w]} k={[0, 0, c.w / 2]} renk="#cfe0ea" cizgi={0.6} golgeAt={false} opak={0.85} denetim={{disi: true}} />
				</group>;
			})() : null}
			{/* komşunun mutfak penceresinde sıcak ışık */}
			{p.b?.mutfak ? <Kutu b={[0.03, 0.9, 0.7]} k={[uzB - 0.04, 3.4, 0.6]} renk="#f0c977" cizgi={0} golgeAt={false} denetim={{disi: true}} /> : null}
			{/* yan duvar panelleri: A'nın sağ yan duvarının hemen önünde ince levhalar */}
			{p.paneller && sn >= p.paneller.t ? Array.from({length: panelAdet}, (_, i) => {
				const pw = (EV_D - 0.4) / panelAdet;
				const z = -EV_D / 2 + 0.2 + pw * (i + 0.5);
				const acik = i < (p.paneller!.acik ?? 1);
				const u = yumusat(ara(sn, [p.paneller!.t + i * 0.15, p.paneller!.t + i * 0.15 + 0.4], [0, 1]));
				return <Kutu key={'pn' + i} b={[0.02, Math.max(0.02, 4.8 * u), pw - 0.08]} k={[-uzA + 0.03, 0.4, z]} renk={acik && sn >= p.paneller!.t + 0.9 ? '#9fc3d3' : '#efe9dc'} cizgi={0.6} golgeAt={false} opak={0.75} denetim={{disi: true}} />;
			}) : null}
			{/* A'nın yan pencereleri boyanır: camların kendisi (panel değil) */}
			{p.camlar && sn >= p.camlar.t && (p.camlar.bitis === undefined || sn < p.camlar.bitis + 0.4) ? yanCam.map((c, i) => {
				const u = yumusat(ara(sn, [p.camlar!.t + i * 0.3, p.camlar!.t + i * 0.3 + 0.4], [0, 1])) * (p.camlar!.bitis === undefined ? 1 : ara(sn, [p.camlar!.bitis, p.camlar!.bitis + 0.4], [1, 0]));
				return <Kutu key={'cm' + i} b={[0.02, c.h + 0.06, c.w + 0.06]} k={[-uzA + 0.11, c.y - 0.03, -c.u]} renk="#5f8fa6" cizgi={0} golgeAt={false} opak={0.8 * u} denetim={{disi: true}} />;
			}) : null}
			{/* bakış çizgisi */}
			{p.bakis && sn >= p.bakis.t && (p.bakis.bitis === undefined || sn < p.bakis.bitis + 0.4) ? (() => {
				const u = yumusat(ara(sn, [p.bakis.t, p.bakis.t + 0.8], [0, 1]));
				const L = (uzA + uzB) * u;
				// duvar hedefi: çizgi A'nın (açılan) ilk yan camının ortasından çıkar, B'nin penceresiz sidinginde biter
				const c0 = yanCam[0];
				const duvar = p.bakis.hedef === 'duvar' && c0;
				const y = duvar ? c0.y + c0.h / 2 : 3.6;
				const z = duvar ? -c0.u : 0.6;
				return <group userData={{denetim: {disi: true}}}>
					{Array.from({length: Math.max(1, Math.floor(L / 0.25))}, (_, i) => <Kutu key={'bk' + i} b={[0.14, 0.04, 0.04]} k={[-uzA + 0.1 + i * 0.25, y, z]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />)}
					{duvar && u > 0.97 ? <Kutu b={[0.03, 0.5, 0.5]} k={[uzB - 0.03, y - 0.25, z]} renk="#e7b3a9" cizgi={0.5} golgeAt={false} opak={0.85} denetim={{disi: true}} /> : null}
				</group>;
			})() : null}
			{/* yol önde */}
			<Kutu b={[30, 0.04, 4.5]} k={[0, 0, EV_D / 2 + 4.2]} renk={P.yol} cizgi={0.25} golgeAt={false} />
		</Sahne3D>
	);
};
