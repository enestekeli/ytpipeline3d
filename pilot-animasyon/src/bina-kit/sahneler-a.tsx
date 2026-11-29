/**
 * Bina kiti — sahne tipleri A: veri ızgarası, parsel planı, güneş açısı, sınır düzlemi, katman yakın planı.
 * Her bileşen: {sn, sure, p (parametreler), kamera?} alır. sn = sahne içi saniye.
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {KESIT, KesitEv} from '../noki/kesit';
import {Kenarli, Kutu, KutuEv, P} from '../noki/parcalar';
import {type Anahtar, Etiket, RENK, SERIF, Sahne3D, Sayi, type V3, ara, tohumlu, useYazi, yumusat} from './temel';
import {type BahceOgesi, BahceOgeleri, type BahceYerleri, type OrtakAlanP, OrtakAlan, type ParselSinifi, ParselSiniflari, SiraEvler, bahceEtiketYeri, kameraYuk} from './parsel-ek';

export type SahneBilesen<T> = React.FC<{sn: number; sure: number; p: T; kamera?: Anahtar[]}>;

// ================================================================ 1. VERİ IZGARASI
/** Mini ev: kutu + beşik çatı. */
const miniGovde = new THREE.BoxGeometry(0.9, 0.75, 0.8);
const miniCati = (() => {
	const s = new THREE.Shape();
	s.moveTo(-0.5, 0);
	s.lineTo(0.5, 0);
	s.lineTo(0, 0.32);
	s.closePath();
	const g = new THREE.ExtrudeGeometry(s, {depth: 0.9, bevelEnabled: false});
	g.translate(0, 0, -0.45);
	return g;
})();
const MiniEv: React.FC<{k: V3; renk: string}> = ({k, renk}) => (
	<group position={k}>
		<Kenarli geo={miniGovde} konum={[0, 0.375, 0]} renk={renk} cizgi={0.35} />
		<Kenarli geo={miniCati} konum={[0, 0.75, 0]} don={[0, Math.PI / 2, 0]} renk={renk} cizgi={0.35} esik={30} />
		<Kutu b={[0.22, 0.2, 0.02]} k={[-0.2, 0.4, 0.41]} renk="#d9d7d2" cizgi={0.35} golgeAt={false} />
		<Kutu b={[0.22, 0.2, 0.02]} k={[0.2, 0.4, 0.41]} renk="#d9d7d2" cizgi={0.35} golgeAt={false} />
	</group>
);

export type VeriIzgaraP = {
	satir?: number;
	sutun?: number;
	/** t: sahne içi saniye; oran 0..1; yil: üst etiket; etiket: büyük sayı (örn. "41.5%"). */
	adimlar: {t: number; oran: number; yil?: string; etiket?: string; not?: string}[];
	renk?: string;
	baslik?: string;
};

export const VeriIzgara: SahneBilesen<VeriIzgaraP> = ({sn, p, kamera}) => {
	const S = p.satir ?? 10;
	const C = p.sutun ?? 10;
	const N = S * C;
	const sira = useMemo(() => {
		const r = tohumlu(31);
		const idx = Array.from({length: N}, (_, i) => i);
		for (let i = N - 1; i > 0; i--) {
			const j = Math.floor(r() * (i + 1));
			[idx[i], idx[j]] = [idx[j], idx[i]];
		}
		const rank = new Array<number>(N);
		idx.forEach((k, r2) => (rank[k] = r2));
		return rank;
	}, [N]);
	const A = p.adimlar;
	let i = 0;
	while (i < A.length - 1 && sn >= A[i + 1].t) i++;
	const onceki = A[i];
	const dongu = A[i].t;
	const g = yumusat(ara(sn, [dongu, dongu + 0.8], [0, 1]));
	const prev = i > 0 ? A[i - 1].oran : 0;
	const oran = prev + (onceki.oran - prev) * g;
	const kirmizi = oran * N;
	// yıl/etiket vermeyen adım öncekini korur (43.0% 5 sn sonra kayboluyordu)
	const sonYil = [...A.slice(0, i + 1)].reverse().find((a) => a.yil)?.yil;
	const etiketAdim = [...A.slice(0, i + 1)].reverse().find((a) => a.etiket);
	const etiketOp = etiketAdim === onceki ? g : 1;
	const ana = new THREE.Color(P.kil);
	const vurgu = new THREE.Color(p.renk ?? RENK.kirmiziAcik);
	// ev aralığı + tepeden kamera: arka sıranın çatısı ön sıraya binmez (izdüşümde ≥0,2 m boşluk)
	const ad = 1.8;
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [12, 43, 24], h: [0, 0, 0.4]},
				{t: 20, p: [10.8, 42, 22.5], h: [0, 0, 0.4]},
			]}
			sis={[60, 150]}
			golgeAlan={18}
			ust={() => (
				<>
					{sonYil ? <Sayi x={150} y={235} deger={sonYil} op={1} boy={50} hiza="sol" /> : null}
					{etiketAdim?.etiket ? <Sayi x={150} y={330} deger={etiketAdim.etiket} op={etiketOp} boy={72} renk={RENK.kirmizi} hiza="sol" /> : null}
					{onceki.not ? (
						<div style={{position: 'absolute', left: 152, top: 384, maxWidth: 520, fontFamily: SERIF, fontWeight: 600, fontSize: 32, lineHeight: '40px', color: RENK.yazi, opacity: g, background: 'rgba(250,249,246,0.85)', padding: '2px 8px'}}>{onceki.not}</div>
					) : null}
					{p.baslik ? <div style={{position: 'absolute', left: 152, top: 150, fontFamily: SERIF, fontWeight: 700, fontSize: 30, color: RENK.yazi}}>{p.baslik}</div> : null}
				</>
			)}
		>
			{Array.from({length: N}, (_, k) => {
				const r = sira[k];
				const t = Math.max(0, Math.min(1, kirmizi - r));
				const c = ana.clone().lerp(vurgu, t);
				const x = ((k % C) - (C - 1) / 2) * ad;
				const z = (Math.floor(k / C) - (S - 1) / 2) * ad;
				return <MiniEv key={k} k={[x, 0, z]} renk={`#${c.getHexString()}`} />;
			})}
		</Sahne3D>
	);
};

// ================================================================ 2. PARSEL PLANI (üstten)
export type ParselPlanP = {
	/** Mavi alan = ortadaki evin taban alanı; pay: duvar dışına taşan ek bant (m, örn. sayılan saçak payı). */
	pay?: number;
	etiket?: string;
	/** Kenar ölçüsü yazısı (örn. "3.3 ft"). */
	olcu?: string;
	t0?: number;
	/** Yolun ortasında kesikli orta çizgi (yol ekseni), t'de belirir. */
	ortaCizgi?: {t: number};
	/** Zamanlı ölçüler: 'on' = evin ön duvarından yolun orta çizgisine (uzun), 'yan' = evin yan duvarından yan parsel sınırına (kısa). */
	olculer?: {t: number; tur: 'on' | 'yan'; metin: string}[];
	/** Parsel sınırı evin çevresinde t'den itibaren daralır (m; ev 6,2 × 6,8, parsel 10 × 12 başlar). olcu: daralmadan sonraki ölçü yazısı. */
	daralma?: {t: number; genislik: number; derinlik: number; olcu?: string};
	/** Başlangıç parseli gerçek ölçüde (m; ör. 50 × 100 ft = 15,24 × 30,48); kamera parsele sığar, ev ön sınırdan 6 m geride. */
	parsel?: {genislik: number; derinlik: number};
	/** Bahçe öğeleri (parsel ile): salıncak, kulübe arka bahçede, yan yol evin yanından arkaya. */
	bahceOgeleri?: BahceOgesi[];
	/** t'de tek ev kalkar, aynı parselde adet bitişik sıra ev yükselir. */
	yerine?: {t: number; adet: number; etiket?: string};
	/** Mod: 2–3 parsel sınıfı yan yana (etiketli); incel seçilen sınıfı daraltıp soluklaştırır. */
	siniflar?: ParselSinifi[];
	incel?: {t: number; parsel: number; etiket?: string};
	bahceParsel?: number;
	/** Mod: ortak yeşil alanın iki yanında küçük parseller; alan t'de belirir. */
	ortakAlan?: OrtakAlanP;
};

const kesikCizgi = (pts: [number, number][], y: number) => {
	const g = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(([x, z]) => new THREE.Vector3(x, y, z)));
	return g;
};

// Mod seçimi ayrı bileşende: her mod kendi hook sırasını taşır
export const ParselPlan: SahneBilesen<ParselPlanP> = (props) => {
	const {sn, p, kamera} = props;
	if (p.siniflar) return <ParselSiniflari sn={sn} kamera={kamera} p={{siniflar: p.siniflar, t0: p.t0, incel: p.incel, bahceParsel: p.bahceParsel, bahceOgeleri: p.bahceOgeleri}} />;
	if (p.ortakAlan) return <OrtakAlan sn={sn} kamera={kamera} p={{...p.ortakAlan, t0: p.ortakAlan.t0 ?? p.t0}} />;
	return <ParselTek {...props} />;
};

const ParselTek: SahneBilesen<ParselPlanP> = ({sn, p, kamera}) => {
	const t0 = p.t0 ?? 0.8;
	const w = p.parsel?.genislik ?? 10;
	const d = p.parsel?.derinlik ?? 12;
	const aw = 6.2 + 2 * (p.pay ?? 0);
	const adp = 6.8 + 2 * (p.pay ?? 0);
	const buyu = yumusat(ara(sn, [t0, t0 + 1.0], [0, 1]));
	// daralma: parsel genişliği ve derinliği evin çevresinde yavaşça küçülür (ev yerinde kalır)
	const dU = p.daralma ? yumusat(ara(sn, [p.daralma.t, p.daralma.t + 2.5], [0, 1])) : 0;
	const pw = p.daralma ? w + (Math.max(6.6, p.daralma.genislik) - w) * dU : w;
	const pd = p.daralma ? d + (Math.max(7.4, p.daralma.derinlik) - d) * dU : d;
	// ev ve yol parsele göre: ev merkezi (0, -0.3), yol ön sınırın 3,6 m önünde; gerçek ölçek parselde ev ön sınırdan 6 m geride
	const pz = p.parsel ? d / 2 - 6 - 3.4 - 0.3 : -0.3;
	const evZ = pz;
	// yerine: tek ev kalkar, sıra evler yükselir
	const yU1 = p.yerine ? yumusat(ara(sn, [p.yerine.t, p.yerine.t + 0.6], [0, 1])) : 0;
	const yU2 = p.yerine ? yumusat(ara(sn, [p.yerine.t + 0.5, p.yerine.t + 1.4], [0, 1])) : 0;
	const bahceYer: BahceYerleri = {
		salincak: [-pw * 0.2, 0, -pd / 2 + Math.min(5, pd * 0.16)],
		kulube: [pw * 0.28, 0, -pd / 2 + 2.4],
		yanYol: {x: (3.1 + pw / 2) / 2, z0: -pd / 2 + 4, z1: pd / 2},
	};
	const kYuk = p.parsel ? kameraYuk(pw + 2 * 7 + 6, d + 16) : 95;
	const yolZ = pd / 2 + 3.6 + (d - pd) / 2 * 0;
	const cizgi = useMemo(() => {
		const g = kesikCizgi(
			[
				[-pw / 2, -pd / 2],
				[pw / 2, -pd / 2],
				[pw / 2, pd / 2],
				[-pw / 2, pd / 2],
			],
			0.06,
		);
		return g;
	}, [pw, pd]);
	// ölçü çizgileri (zemin üstünde): ön duvar (z = pz + 3,4) → yol ortası; yan duvar (x = 3,1) → yan sınır
	const olcuUclari = (tur: 'on' | 'yan'): [V3, V3] => (tur === 'on' ? [[-2.2, 0.08, pz + 3.4], [-2.2, 0.08, yolZ]] : [[3.1, 0.08, pz - 1.2], [pw / 2, 0.08, pz - 1.2]]);
	const olcuOp1 = p.daralma?.olcu ? 1 - ara(sn, [p.daralma.t + 2.2, p.daralma.t + 2.6], [0, 1]) : 1;
	const olcuOp2 = p.daralma?.olcu ? ara(sn, [p.daralma.t + 2.4, p.daralma.t + 2.8], [0, 1]) : 0;
	const malz = useMemo(() => new THREE.LineDashedMaterial({color: '#3a332b', dashSize: 0.35, gapSize: 0.2}), []);
	const line = useMemo(() => {
		const l = new THREE.Line(cizgi, malz);
		l.computeLineDistances();
		return l;
	}, [cizgi, malz]);
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [0, kYuk, 1.5], h: [0, 0, 0], fov: 15},
				{t: 12, p: [0, kYuk * 0.93, 1.4], h: [0, 0, 0], fov: 15},
			]}
			golgeAlan={Math.max(30, pw + 20, d + 10)}
			sis={[kYuk * 1.7, kYuk * 3.4]}
			ust={(an, izd) => {
				const m = izd([0, 6.5, evZ]);
				const o = izd([w / 2, 0.06, d / 2 + 0.8]);
				const o2 = izd([pw / 2, 0.06, d / 2 + 0.8]);
				const yr = izd([0, 9, evZ]);
				return (
					<>
						{p.etiket ? <Sayi x={m.x} y={m.y} deger={p.etiket} op={buyu * (1 - yU1)} boy={36} renk="#ffffff" kutu={false} /> : null}
						{p.olcu ? <Sayi x={o.x} y={o.y} deger={p.olcu} op={buyu * olcuOp1} boy={32} kutu /> : null}
						{p.daralma?.olcu ? <Sayi x={o2.x} y={o2.y} deger={p.daralma.olcu} op={olcuOp2} boy={32} kutu renk={RENK.kirmizi} /> : null}
						{p.yerine?.etiket ? <Sayi x={yr.x} y={yr.y} deger={p.yerine.etiket} op={ara(sn, [p.yerine.t + 1.2, p.yerine.t + 1.7], [0, 1])} boy={32} kutu /> : null}
						{(p.bahceOgeleri ?? []).filter((q) => q.etiket).map((q, i) => {
							const e = izd(bahceEtiketYeri(q, bahceYer));
							return <Sayi key={'b' + i} x={e.x} y={e.y - 18} deger={q.etiket!} op={ara(sn, [q.t + 0.5, q.t + 0.9], [0, 1])} boy={24} kutu />;
						})}
						{(p.olculer ?? []).map((q, i) => {
							const [a, b] = olcuUclari(q.tur);
							const m = izd([(a[0] + b[0]) / 2, 0.08, (a[2] + b[2]) / 2]);
							const op = ara(sn, [q.t + 0.6, q.t + 1.0], [0, 1]);
							return <Sayi key={'o' + i} x={m.x + (q.tur === 'yan' ? 0 : 70)} y={m.y - (q.tur === 'yan' ? 34 : 0)} deger={q.metin} op={op} boy={30} kutu renk={RENK.kirmizi} />;
						})}
					</>
				);
			}}
		>
			{/* komşu evler (parsel daralınca yaklaşır) */}
			<KutuEv k={[-(pw / 2 + 6.5), 0, evZ - 1.2]} w={6.6} d={7.2} h={5.8} />
			{yU1 < 0.99 ? <group position={[0, 0, evZ]} scale={[1, Math.max(0.001, 1 - yU1), 1]}><KutuEv k={[0, 0, 0]} w={6.2} d={6.8} h={5.9} /></group> : null}
			{p.yerine && yU2 > 0.01 ? <SiraEvler x={0} z={evZ} w={pw - 0.6} d={9} adet={Math.max(2, Math.min(6, p.yerine.adet))} u={yU2} /> : null}
			<KutuEv k={[pw / 2 + 6.5, 0, evZ - 0.9]} w={6.6} d={7.0} h={5.6} />
			{p.bahceOgeleri ? <BahceOgeleri sn={sn} ogeler={p.bahceOgeleri} yer={bahceYer} /> : null}
			<primitive key={pw.toFixed(2) + pd.toFixed(2)} object={line} />
			{/* mavi yapı alanı */}
			<mesh position={[0, 6.4, evZ]} scale={[Math.max(0.001, buyu * aw * (1 - yU1)), Math.max(0.001, buyu * adp * (1 - yU1)), 1]} rotation={[-Math.PI / 2, 0, 0]}>
				<planeGeometry args={[1, 1]} />
				<meshBasicMaterial color={RENK.mavi} transparent opacity={0.42} depthWrite={false} toneMapped={false} />
			</mesh>
			{/* yol */}
			<Kutu b={[60, 0.04, 6]} k={[0, 0, d / 2 + 3.6]} renk={P.yol} cizgi={0.25} golgeAt={false} />
			{p.ortaCizgi && sn >= p.ortaCizgi.t ? Array.from({length: 14}, (_, i) => <Kutu key={'oc' + i} b={[1.6, 0.02, 0.16]} k={[-26 + i * 4, 0.05, d / 2 + 3.6]} renk="#f2d46b" cizgi={0} golgeAt={false} denetim={{disi: true}} />) : null}
			{(p.olculer ?? []).map((q, i) => {
				const [a, b] = olcuUclari(q.tur);
				const u = yumusat(ara(sn, [q.t, q.t + 0.6], [0, 1]));
				if (u <= 0.01) return null;
				const L = Math.hypot(b[0] - a[0], b[2] - a[2]) * u;
				const yon = q.tur === 'on' ? [0, 1] : [1, 0];
				return <group key={'ol' + i} userData={{denetim: {disi: true}}}>
					<Kutu b={yon[0] ? [L, 0.03, 0.12] : [0.12, 0.03, L]} k={[a[0] + yon[0] * L / 2, 0.08, a[2] + yon[1] * L / 2]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />
					<Kutu b={yon[0] ? [0.08, 0.03, 0.7] : [0.7, 0.03, 0.08]} k={[a[0], 0.08, a[2]]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} />
					{u > 0.98 ? <Kutu b={yon[0] ? [0.08, 0.03, 0.7] : [0.7, 0.03, 0.08]} k={[b[0], 0.08, b[2]]} renk={RENK.kirmizi} cizgi={0} golgeAt={false} denetim={{disi: true}} /> : null}
				</group>;
			})}
		</Sahne3D>
	);
};

// ================================================================ 3. GÜNEŞ AÇISI
export type GunesAcisiP = {
	/** Sırayla gösterilecek açılar (sahne içi saniye). */
	acilar: {t: number; aci: number; etiket?: string; not?: string}[];
	sacak?: number;
	/** Güneş tarafında komşu evin duvarı: saçak ucundan aralik (m) ötede, h yüksekliğinde; t'de yükselir. Işını keserse leke oluşmaz. */
	komsu?: {t: number; aralik: number; h: number};
};

export const GunesAcisi: SahneBilesen<GunesAcisiP> = ({sn, p, kamera}) => {
	const yazi = useYazi();
	const sacak = p.sacak ?? 0.9;
	const X = KESIT.W / 2;
	const uc: [number, number] = [-X - sacak, KESIT.ust + 0.05 - sacak * KESIT.egim];
	const A = p.acilar;
	let i = 0;
	while (i < A.length - 1 && sn >= A[i + 1].t) i++;
	const g = yumusat(ara(sn, [A[i].t, A[i].t + 1.2], [0, 1]));
	const once = i > 0 ? A[i - 1].aci : A[0].aci;
	const aci = (once + (A[i].aci - once) * g) * (Math.PI / 180);
	// güneş saçak ucundan R uzakta; yüksek açılarda kadraj dışına çıkmasın diye yükseklik ≤ 3 m
	const R = Math.min(4.6, 3.0 / Math.max(0.2, Math.sin(aci)));
	const gunes: V3 = [uc[0] - Math.cos(aci) * R, uc[1] + Math.sin(aci) * R, 0.3];
	// ışın: uçtan ileri, 2. kat döşemesine (y=3.36) değene kadar
	const yDos = 3.36;
	const xHit = uc[0] + (uc[1] - yDos) / Math.tan(aci);
	const ic = -X + KESIT.t;
	// komşu duvar (sun tarafı): sağ yüzü saçak ucundan aralik kadar solda
	const kd = p.komsu;
	const kYuk = kd ? yumusat(ara(sn, [kd.t, kd.t + 1.2], [0, 1])) * kd.h : 0;
	const kSag = kd ? uc[0] - kd.aralik : 0;
	const kKal = 0.3;
	const kSol = kSag - kKal;
	// ışın komşu duvarın sol yüzüne hangi yükseklikte varır
	const yKomsu = uc[1] + (uc[0] - kSol) * Math.tan(aci);
	const engel = kd && kYuk > 0.05 && yKomsu < kYuk;
	const leke = engel ? 0 : Math.max(0, xHit - ic);
	const isinBitis: V3 = engel ? [kSol - 0.02, yKomsu, 0.3] : [Math.max(xHit, uc[0] + 0.01), yDos, 0.3];
	const isin = useMemo(() => new THREE.BufferGeometry(), []);
	isin.setFromPoints([new THREE.Vector3(...gunes), new THREE.Vector3(...isinBitis)]);
	const op = ara(sn, [0.2, 0.8], [0, 1]);
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [-3.2, 6.8, 23], h: [-2.6, 5.4, 0]},
				{t: 14, p: [-2.9, 6.6, 21.5], h: [-2.4, 5.3, 0]},
			]}
			golgeAlan={16}
			isik={[gunes[0] * 3, Math.max(8, gunes[1] * 3), 14]}
			ust={(an, izd) => {
				const s = izd(gunes);
				// not + etiket: güneşin ve evin altındaki boş zeminde (komşu duvarın da solunda) sabit bir 3D noktaya bağlı
				const yaziX = (kd ? kSol : uc[0]) - 1.2;
				const n = izd([yaziX, 0.9, 0.6]);
				return (
					<>
						<Sayi x={s.x - 40} y={s.y - 26} deger={`${Math.round((aci * 180) / Math.PI)}°`} op={op} boy={40} hiza="sag" />
						{A[i].not ? (
							<div style={{position: 'absolute', right: 1920 - n.x, top: n.y - 60, textAlign: 'right', fontFamily: yazi, fontSize: 30, fontWeight: 700, color: RENK.yazi, opacity: g, whiteSpace: 'nowrap'}}>
								{A[i].not}
								{A[i].etiket && leke > 0.05 ? <div style={{marginTop: 8, fontSize: 26, fontWeight: 400, color: '#8a6a1f'}}>{A[i].etiket}</div> : null}
							</div>
						) : null}
					</>
				);
			}}
		>
			<KesitEv k={[0, 0, 0]} sacak={sacak} />
			{kd && kYuk > 0.01 ? <Kutu b={[kKal, kYuk, KESIT.D]} k={[(kSol + kSag) / 2, 0, -KESIT.D / 2]} renk="#ecebe7" cizgi={0.45} /> : null}
			<mesh position={gunes}>
				<sphereGeometry args={[0.42, 24, 16]} />
				<meshBasicMaterial color={RENK.gunes} toneMapped={false} transparent opacity={op} />
			</mesh>
			<mesh position={gunes}>
				<sphereGeometry args={[0.8, 24, 16]} />
				<meshBasicMaterial color={RENK.gunes} toneMapped={false} transparent opacity={0.18 * op} depthWrite={false} />
			</mesh>
			<line>
				<primitive object={isin} attach="geometry" />
				<lineBasicMaterial color="#d9a032" transparent opacity={op} />
			</line>
			{leke > 0.02 ? (
				<mesh position={[ic + leke / 2, yDos + 0.012, -KESIT.D / 2]} rotation={[-Math.PI / 2, 0, 0]}>
					<planeGeometry args={[leke, KESIT.D]} />
					<meshBasicMaterial color={RENK.gunes} transparent opacity={0.45 * op} depthWrite={false} toneMapped={false} />
				</mesh>
			) : null}
		</Sahne3D>
	);
};

// ================================================================ 4. SINIR DÜZLEMİ (eğik çizgi kısıtı)
export type SinirDuzlemiP = {
	/** Sınırdaki başlangıç yüksekliği (m) ve eğim (dikey/yatay). */
	h0?: number;
	egim?: number;
	etiket?: string;
	solSacak?: number;
	t0?: number;
};

export const SinirDuzlemi: SahneBilesen<SinirDuzlemiP> = ({sn, p, kamera}) => {
	const h0 = p.h0 ?? 5;
	const k = p.egim ?? 1.25;
	const t0 = p.t0 ?? 0.8;
	const b = 0; // sınır x
	const op = ara(sn, [t0, t0 + 0.8], [0, 1]);
	const L = 9;
	const plane = useMemo(() => {
		// (b, h0) → (b-L, h0 + k L), z boyunca -6..2
		const g = new THREE.BufferGeometry();
		const v = [b, h0, 2, b - L, h0 + k * L, 2, b - L, h0 + k * L, -6, b, h0, 2, b - L, h0 + k * L, -6, b, h0, -6];
		g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
		g.computeVertexNormals();
		return g;
	}, [h0, k]);
	const kesik = useMemo(() => {
		const m = new THREE.LineDashedMaterial({color: RENK.kirmizi, dashSize: 0.3, gapSize: 0.18});
		const l1 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(b, h0, 0.35), new THREE.Vector3(b - L, h0 + k * L, 0.35)]), m);
		const l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(b, 0, 0.35), new THREE.Vector3(b, 14, 0.35)]), m);
		l1.computeLineDistances();
		l2.computeLineDistances();
		return [l1, l2];
	}, [h0, k]);
	const solX = -4.4;
	const sacak = p.solSacak ?? 0.6;
	const ucX = solX + KESIT.W / 2 + sacak;
	const ucY = KESIT.ust + 0.05 - sacak * KESIT.egim;
	const sinirY = h0 + k * (b - ucX);
	const asiyor = ucY > sinirY;
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [0.5, 6.5, 30], h: [0.3, 4.2, 0]},
				{t: 12, p: [0.4, 6.4, 27], h: [0.2, 4.4, 0]},
			]}
			golgeAlan={18}
			ust={(an, izd) => {
				const e = izd([b - 3.2, h0 + k * 3.2, 0.35]);
				const c = izd([ucX, ucY, 0.35]);
				return (
					<>
						{p.etiket ? <Sayi x={e.x - 30} y={e.y - 40} deger={p.etiket} op={op} boy={30} renk={RENK.kirmizi} hiza="sag" /> : null}
						{asiyor ? (
							<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: ara(sn, [t0 + 1.2, t0 + 1.6], [0, 1])}}>
								<circle cx={c.x} cy={c.y} r={9} fill={RENK.kirmizi} />
							</svg>
						) : null}
					</>
				);
			}}
		>
			<KesitEv k={[solX, 0, 0]} sacak={sacak} />
			<KesitEv k={[4.6, 0, 0]} sacak={0.6} />
			<mesh geometry={plane}>
				<meshBasicMaterial color={RENK.kirmizi} transparent opacity={0.13 * op} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
			</mesh>
			{op > 0.01 ? kesik.map((l, i) => <primitive key={i} object={l} />) : null}
		</Sahne3D>
	);
};

// ================================================================ 5. KATMAN YAKIN PLANI
export type KatmanYakinP = {
	/** Dıştan içe katmanlar; renk yoksa boşluk (hava/su kanalı). k = kalınlık (m). */
	katmanlar: {ad?: string; k: number; renk?: string}[];
	parcacik?: 'su' | 'hava' | null;
	yukseklik?: number;
	/** Verilirse kalınlık doğrusal büyütülür (eski davranış). Verilmezse okunur kalınlık: 0.12 + 0.48·√(k/kmax). */
	olcek?: number;
	/** Katmanlar arası açıklık (m): katmanlar birbirine değmez, her etiket kendi katmanını gösterir. */
	aralik?: number;
	/** Yangın: dış yüzde (ilk katmanın önü) alevler; ısı [t, t+sure] boyunca dıştan içe katmanları ısıtır ve
	 *  durak katmanında (1'den sayılır; varsayılan adı fire/rated/Type X geçen katman) durur, iç yüze geçmez. */
	ates?: {t: number; sure?: number; durak?: number; etiket?: string; tEtiket?: number};
};

/** Dirsekli etiket: noktadan dik yukarı (satir), sonra yatay olarak hiza x'ine; metin çizginin ucunda. */
const DirsekEtiket: React.FC<{x: number; y: number; satir: number; hiza: number; yon: 'sol' | 'sag'; metin: string; op: number; boy?: number}> = ({
	x,
	y,
	satir,
	hiza,
	yon,
	metin,
	op,
	boy = 28,
}) => {
	const yazi = useYazi();
	return (
	<>
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
			<polyline points={`${x},${y} ${x},${satir} ${hiza},${satir}`} fill="none" stroke={RENK.yazi} strokeWidth={1.6} />
			<circle cx={x} cy={y} r={3.5} fill={RENK.yazi} />
		</svg>
		<div
			style={{
				position: 'absolute',
				left: yon === 'sag' ? hiza + 12 : undefined,
				right: yon === 'sol' ? 1920 - hiza + 12 : undefined,
				top: satir - boy * 0.72,
				fontFamily: yazi,
				fontWeight: 700,
				fontSize: boy,
				color: RENK.yazi,
				opacity: op,
				whiteSpace: 'nowrap',
			}}
		>
			{metin}
		</div>
	</>
	);
};

/** Adı olan ama rengi verilmemiş katmana adından renk (katalog: yalnız adı da rengi de olmayan katman hava boşluğudur;
 *  kit eskiden rengi olmayan her katmanı boşluk sayıp çizmiyordu — çatı arası videosunda üç sahne boş kaldı). */
const KATMAN_RENKLERI: [RegExp, string][] = [
	[/shingle|tile|slate|roof cover|felt|membrane/i, '#6f6c68'],
	[/deck|sheathing|board|plywood|osb|timber|wood|stud|rafter|joist/i, '#c9a477'],
	[/insulation|wool|batt|foam|fiberglass|fibreglass/i, '#e9c46a'],
	[/ceiling|drywall|plaster|gypsum/i, '#ecebe7'],
	[/brick/i, '#b4553c'],
	[/block|concrete|masonry|stone/i, '#a7a39b'],
	[/vapou?r|barrier|wrap/i, '#8fb3d9'],
	[/siding|cladding|render/i, '#e2ddd2'],
];
const KATMAN_SIRA = ['#c9a477', '#e9c46a', '#a7a39b', '#ecebe7', '#b4553c'];
export const katmanRengi = (ad: string, i: number) => KATMAN_RENKLERI.find(([d]) => d.test(ad))?.[1] ?? KATMAN_SIRA[i % KATMAN_SIRA.length];

export const KatmanYakin: SahneBilesen<KatmanYakinP> = ({sn, p: p0, kamera}) => {
	const yazi = useYazi();
	// adında hava/boşluk geçen katman hava boşluğu olarak kalır ("2 in air space" etiketli boşluk)
	const p = {...p0, katmanlar: p0.katmanlar.map((l, i) => (l.renk || !l.ad || /air|gap|space|cavity|vent/i.test(l.ad) ? l : {...l, renk: katmanRengi(l.ad, i)}))};
	const H = p.yukseklik ?? 2.2;
	const D = 1.4;
	const acik = p.aralik ?? 0.22;
	const kmax = Math.max(...p.katmanlar.map((l) => l.k));
	const katlar = p.katmanlar.map((l) => ({...l, k: p.olcek ? l.k * p.olcek : 0.12 + 0.48 * Math.sqrt(l.k / kmax)}));
	const toplam = katlar.reduce((t, l) => t + l.k, 0) + acik * (katlar.length - 1);
	let x = -toplam / 2;
	const yerler = katlar.map((l, i) => {
		const merkez = x + l.k / 2;
		x += l.k + acik;
		return {...l, merkez, i};
	});
	const bosluk0 = yerler.find((l) => !l.renk);
	// hava boşluğu yoksa parçacıklar iç yüzün önünde (oda tarafı, son katmanın sağı) dolaşır: nemli oda havası
	// duvara değiyor; eskiden boşluk yoksa hiç çizilmiyordu ve sahne donuk kalıyordu
	const sonKat = yerler[yerler.length - 1];
	const bosluk = bosluk0 ?? (sonKat ? {merkez: sonKat.merkez + sonKat.k / 2 + 0.32, k: 0.5} : undefined);
	const odaTarafi = !bosluk0;
	const parcalar = useMemo(() => {
		const r = tohumlu(5);
		return Array.from({length: 90}, () => ({y: r(), z: r(), v: 0.6 + r() * 0.6, x: r()}));
	}, []);
	const adli = yerler.filter((l) => l.ad);
	const yariSol = Math.ceil(adli.length / 2);
	// yangın: ısı ilerlemesi (0 → durak katmanı); durak sonrası katmanlar soğuk kalır
	const ates = p.ates;
	const durak = ates ? Math.max(0, Math.min(yerler.length - 1, (ates.durak ?? (yerler.findIndex((l) => /fire|rated|type\s*x/i.test(l.ad ?? '')) + 1 || 1)) - 1)) : -1;
	const isi = ates ? yumusat(ara(sn, [ates.t + 0.6, ates.t + 0.6 + (ates.sure ?? 3)], [0, 1])) : 0;
	const atesOp = ates ? yumusat(ara(sn, [ates.t, ates.t + 0.6], [0, 1])) : 0;
	const isit = (renk: string, i: number) => {
		if (!ates || i > durak) return renk;
		// dıştan içe sırayla ısınır; durak katmanı yalnız yüzeyden (en fazla %35) ısınır
		const pay = durak <= 0 ? isi : Math.max(0, Math.min(1, isi * (durak + 1) - i));
		const u = (i === durak ? 0.35 : 0.75) * pay;
		return '#' + new THREE.Color(renk).lerp(new THREE.Color('#e0662f'), u).getHexString();
	};
	const xDis = yerler.length ? yerler[0].merkez - yerler[0].k / 2 : 0;
	const alevler = useMemo(() => {
		const r = tohumlu(11);
		return Array.from({length: 34}, () => ({z: r(), y: r(), h: 0.3 + r() * 0.45, f: r() * 6.28}));
	}, []);
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? (p.ates ? [
				// yangın dış yüzde: kamera dış (sol) taraftan bakar, alevler ve ısınan katmanlar görünür
				{t: 0, p: [-3.6, 3.0, 7.2], h: [0, 1.6, -0.6]},
				{t: 12, p: [-3.2, 2.9, 6.8], h: [0, 1.6, -0.6]},
			] : [
				{t: 0, p: [3.4, 3.0, 7.4], h: [0, 1.75, -0.6]},
				{t: 12, p: [3.0, 2.9, 6.9], h: [0, 1.75, -0.6]},
			])}
			sis={[14, 44]}
			golgeAlan={6}
			isik={[8, 10, 10]}
			ust={(an, izd) => {
				// noktalar: her katmanın üst yüzü ortası; etiket satırları bloğun üstünde
				const nok = adli.map((l) => izd([l.merkez, H + 0.03, -0.18]));
				const tepe = Math.min(...nok.map((n) => n.y));
				const solHiza = Math.min(...nok.map((n) => n.x)) - 46;
				const sagHiza = Math.max(...nok.map((n) => n.x)) + 46;
				const atesYazi = ates?.etiket ? (
					<div key="ates" style={{position: 'absolute', left: 0, width: 1920, top: 34, textAlign: 'center', opacity: ara(sn, [ates.tEtiket ?? ates.t + 1, (ates.tEtiket ?? ates.t + 1) + 0.5], [0, 1])}}>
						<span style={{padding: '6px 18px', background: 'rgba(250,249,246,.94)', border: '2px solid #d9442a', fontFamily: yazi, fontSize: 38, fontWeight: 800, color: '#b8341f'}}>{ates.etiket}</span>
					</div>
				) : null;
				return [atesYazi, ...adli.map((l, j) => {
					const sol = j < yariSol;
					// dıştaki katman en alçak satır, içe doğru yükselir → çizgiler kesişmez
					const sira = sol ? j : adli.length - 1 - j;
					return (
						<DirsekEtiket
							key={j}
							{...nok[j]}
							satir={tepe - 52 - sira * 50}
							hiza={sol ? solHiza : sagHiza}
							yon={sol ? 'sol' : 'sag'}
							metin={l.ad!}
							op={ara(sn, [1.5 + j * 0.25, 1.9 + j * 0.25], [0, 1])}
						/>
					);
				})];
			}}
		>
			{yerler.map((l, i) => {
				if (!l.renk) return null;
				// montaj: her katman kendi x şeridinde arkadan (−z) kayar; şeritler arası açıklık var, hiçbir şey iç içe geçmez
				const u = yumusat(ara(sn, [0.15 + i * 0.2, 0.15 + i * 0.2 + 0.9], [0, 1]));
				return <Kutu key={i} b={[l.k, H, D]} k={[l.merkez, 0.03, -D / 2 - (1 - u) * (D + 0.8)]} renk={isit(l.renk, i)} cizgi={0.45} />;
			})}
			{ates && atesOp > 0.01
				? alevler.map((a, i) => {
						// alev dış yüzün önünde, yüzeye yaslanmış; titreşim boyu değiştirir (hacim değil işaret: denetim dışı)
						const h = a.h * (0.75 + 0.35 * Math.sin(sn * 9 + a.f)) * atesOp;
						return (
							<mesh key={'a' + i} position={[xDis - 0.07, 0.05 + a.y * (H * 0.8) + h / 2, -0.08 - a.z * (D - 0.16)]} userData={{denetim: {disi: true}}}>
								<coneGeometry args={[0.08, Math.max(0.01, h), 7]} />
								<meshBasicMaterial color={i % 3 === 0 ? '#f6c344' : i % 3 === 1 ? '#ee8a2a' : '#d9442a'} transparent opacity={0.9 * atesOp} toneMapped={false} />
							</mesh>
						);
					})
				: null}
			<Kutu b={[toplam + 0.4, 0.25, D + 0.3]} k={[0, -0.22, -D / 2]} renk="#cfcdc8" cizgi={0.4} />
			{bosluk && p.parcacik
				? parcalar.map((d, i) => {
						const yol = (d.y * H + sn * d.v * (p.parcacik === 'su' ? -1.1 : 0.7)) % H;
						// parçacık alttaki tablanın (üstü y = 0,03) üstünde akar: tablaya gömülüyordu (preflight geometri kesişmesi)
						const y = 0.05 + ((yol < 0 ? yol + H : yol) * (H - 0.05)) / H;
						const xx = bosluk.merkez + (d.x - 0.5) * bosluk.k * 0.7;
						return (
							// parçacık hacim değil akış işaretidir: geometri denetimi dışı (iki parçacık rastgele üst üste gelebiliyor)
							<mesh key={i} position={[xx, y, -d.z * D]} userData={{denetim: {disi: true}}}>
								<sphereGeometry args={[p.parcacik === 'su' ? (odaTarafi ? 0.024 : 0.014) : odaTarafi ? 0.018 : 0.01, 8, 6]} />
								<meshBasicMaterial color={p.parcacik === 'su' ? '#4f78c4' : '#8c8a86'} toneMapped={false} />
							</mesh>
						);
					})
				: null}
		</Sahne3D>
	);
};
