/**
 * Bizim iskelet ("çizim seti") — görsel kimlik bileşenleri ve çerçeve sahneleri.
 * Ayrıntı: ISKELET.md. Metafor: video bir binanın proje paftalarını açar, ölçek küçülerek yaklaşır.
 *
 * Bileşenler: AntetSeridi (sol üst sürekli bölüm şeridi), Kase (kaynak/yıl damgası),
 * RevizyonBulutu + Delta (vurgu), sahneler: KapakPaftasi ('kapak'), PaftaKarti ('pafta'), AsBuilt ('asBuilt').
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {SahneBilesen} from './sahneler-a';
import {MONO, METIN, PAFTA, TEKNIK, ara, yumusat} from './temel';

/** Plandaki pafta listesi (BinaVideo doldurur): kapak ve kartlarda dizin, as-built'te küçük paftalar. */
export type PaftaBilgi = {no: string; ad: string; olcek: string};
export const PaftaListesi = React.createContext<{liste: PaftaBilgi[]; baslik: string}>({liste: [], baslik: ''});

// ---------------------------------------------------------------- ortak çizim yardımcıları
/** Çizilerek beliren SVG çizgisi (u 0→1). */
const Cizgi: React.FC<{d: string; u: number; renk?: string; k?: number}> = ({d, u, renk = PAFTA.grafit, k = 1.6}) => (
	<path d={d} fill="none" stroke={renk} strokeWidth={k} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - Math.max(0, Math.min(1, u))} />
);

/** Kâğıt zemin: aydinger kremi + çok soluk 40 px kareli ızgara. */
const Kagit: React.FC<{children?: React.ReactNode}> = ({children}) => (
	<AbsoluteFill style={{background: PAFTA.kagit}}>
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
			<defs>
				<pattern id="kareli" width={40} height={40} patternUnits="userSpaceOnUse">
					<path d="M 40 0 L 0 0 0 40" fill="none" stroke="#d9d2c0" strokeWidth={0.6} />
				</pattern>
			</defs>
			<rect width={1920} height={1080} fill="url(#kareli)" opacity={0.55} />
		</svg>
		{children}
	</AbsoluteFill>
);

/** Pafta çerçevesi (dış + iç çizgi) çizilerek gelir. */
const Cerceve: React.FC<{u: number}> = ({u}) => (
	<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
		<Cizgi d="M 40 40 H 1880 V 1040 H 40 Z" u={u} k={1} renk={PAFTA.grafitAcik} />
		<Cizgi d="M 56 56 H 1864 V 1024 H 56 Z" u={u} k={2.2} />
	</svg>
);

/** Ölçek çubuğu: siyah/beyaz bölmeler sırayla dolar. */
const OlcekCubugu: React.FC<{x: number; y: number; u: number; etiket?: string}> = ({x, y, u, etiket = '2 m'}) => {
	const n = 4;
	const w = 90;
	return (
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
			<Cizgi d={`M ${x} ${y} H ${x + n * w}`} u={u * 2} k={1.6} />
			{Array.from({length: n + 1}, (_, i) => (
				<line key={i} x1={x + i * w} y1={y - 9} x2={x + i * w} y2={y + 9} stroke={PAFTA.grafit} strokeWidth={1.6} opacity={ara(u, [i / (n + 1), (i + 1) / (n + 1)], [0, 1])} />
			))}
			{Array.from({length: n}, (_, i) =>
				i % 2 === 0 ? <rect key={i} x={x + i * w} y={y - 5} width={w * ara(u, [0.3 + i * 0.12, 0.42 + i * 0.12], [0, 1])} height={10} fill={PAFTA.grafit} /> : null,
			)}
			<text x={x} y={y + 40} fontFamily={MONO} fontSize={22} fill={PAFTA.grafit} opacity={ara(u, [0.6, 1], [0, 1])}>
				0
			</text>
			<text x={x + n * w} y={y + 40} fontFamily={MONO} fontSize={22} fill={PAFTA.grafit} textAnchor="end" opacity={ara(u, [0.6, 1], [0, 1])}>
				{etiket}
			</text>
		</svg>
	);
};

/** Pafta dizini (sağ sütun): biten paftalar soluk + ✓, açık olan redline ve delta işaretli. */
const Dizin: React.FC<{x: number; y: number; aktif: number; op: number; satir?: number}> = ({x, y, aktif, op, satir = 64}) => {
	const {liste} = React.useContext(PaftaListesi);
	return (
		<div style={{position: 'absolute', left: x, top: y, opacity: op, fontFamily: TEKNIK}}>
			<div style={{fontSize: 22, letterSpacing: 5, color: PAFTA.grafitAcik, fontWeight: 500, marginBottom: 22}}>DRAWING SET</div>
			{liste.map((p, i) => {
				const bitti = i < aktif;
				const acik = i === aktif;
				return (
					<div key={p.no} style={{display: 'flex', alignItems: 'baseline', height: satir, gap: 22, color: acik ? PAFTA.redline : bitti ? PAFTA.grafitAcik : PAFTA.grafit}}>
						<span style={{fontFamily: MONO, fontSize: 24, width: 70}}>{p.no}</span>
						<span style={{fontSize: 30, fontWeight: acik ? 600 : 400, width: 300, whiteSpace: 'nowrap'}}>{p.ad}</span>
						<span style={{fontFamily: MONO, fontSize: 22, width: 90}}>{p.olcek}</span>
						<span style={{fontSize: 26, width: 30}}>{bitti ? '✓' : acik ? '▲' : ''}</span>
					</div>
				);
			})}
		</div>
	);
};

/** Alt antet kutusu (pafta içi): proje adı + pafta sayacı. */
const AntetKutusu: React.FC<{sol: string; sag: string; op: number}> = ({sol, sag, op}) => (
	<>
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
			<line x1={56} y1={930} x2={1864} y2={930} stroke={PAFTA.grafit} strokeWidth={1.4} />
			<line x1={1320} y1={930} x2={1320} y2={1024} stroke={PAFTA.grafit} strokeWidth={1.4} />
		</svg>
		<div style={{position: 'absolute', left: 92, top: 958, fontFamily: TEKNIK, fontSize: 30, color: PAFTA.grafit, opacity: op, whiteSpace: 'nowrap'}}>{sol}</div>
		<div style={{position: 'absolute', left: 1356, top: 958, fontFamily: TEKNIK, fontSize: 30, letterSpacing: 2, color: PAFTA.grafit, opacity: op, whiteSpace: 'nowrap'}}>{sag}</div>
	</>
);

// ---------------------------------------------------------------- sürekli öğeler (3D sahnelerin üstünde)
/** Sol üst antet şeridi: pafta no · ölçek · ad (sağ üst BolumEtiketi'nin yerine). */
export const AntetSeridi: React.FC<{no: string; olcek: string; ad: string; op?: number}> = ({no, olcek, ad, op = 1}) => (
	<div
		style={{
			position: 'absolute',
			left: 36,
			top: 32,
			height: 68,
			opacity: op,
			display: 'flex',
			alignItems: 'stretch',
			border: `1.5px solid ${PAFTA.grafit}`,
			background: 'rgba(242,238,227,0.94)',
			fontFamily: TEKNIK,
			color: PAFTA.grafit,
			whiteSpace: 'nowrap',
		}}
	>
		<div style={{padding: '0 20px', display: 'flex', alignItems: 'center', fontFamily: MONO, fontSize: 26, fontWeight: 600, borderRight: `1.5px solid ${PAFTA.grafit}`}}>{no}</div>
		<div style={{padding: '0 20px', display: 'flex', alignItems: 'center', fontFamily: MONO, fontSize: 24, fontWeight: 600, color: PAFTA.grafitAcik, borderRight: `1.5px solid ${PAFTA.grafit}`}}>{olcek}</div>
		<div style={{padding: '0 24px', display: 'flex', alignItems: 'center', fontSize: 32, fontWeight: 600}}>{ad}</div>
	</div>
);

/** Kaşe: kaynak + yıl damgası; t'de "basılır" (büyükten küçüğe, hafif dönük). */
export const Kase: React.FC<{sn: number; t: number; metin: string; alt?: string; x?: number; y?: number; aci?: number; boy?: number}> = ({sn, t, metin, alt, x = 1480, y = 170, aci = -6, boy = 1}) => {
	const u = ara(sn, [t, t + 0.25], [0, 1]);
	if (u <= 0) return null;
	// küçük (köşe) kaşe 1,25'ten iner: iniş anında kadraj kenarını aşmasın
	const olc = ((boy < 1 ? 1.25 : 1.6) - (boy < 1 ? 0.25 : 0.6) * yumusat(u)) * boy;
	return (
		<div
			style={{
				position: 'absolute',
				left: x,
				top: y,
				transform: `translate(-50%, -50%) rotate(${aci}deg) scale(${olc})`,
				opacity: Math.min(1, u * 1.4) * 0.9,
				border: `3px solid ${PAFTA.redline}`,
				outline: `1.5px solid ${PAFTA.redline}`,
				outlineOffset: 4,
				padding: '10px 22px',
				fontFamily: TEKNIK,
				color: PAFTA.redline,
				textAlign: 'center',
				whiteSpace: 'nowrap',
				background: 'rgba(242,238,227,0.55)',
			}}
		>
			<div style={{fontSize: 30, fontWeight: 600, letterSpacing: 4}}>{metin}</div>
			{alt ? <div style={{fontFamily: MONO, fontSize: 24, fontWeight: 600, marginTop: 4}}>{alt}</div> : null}
		</div>
	);
};

/** Revizyon bulutu: dairenin çevresinde dışa bombeli yaylar; çizilerek gelir. */
export const RevizyonBulutu: React.FC<{x: number; y: number; r: number; u: number; op?: number; renk?: string}> = ({x, y, r, u, op = 1, renk = PAFTA.redline}) => {
	const n = Math.max(7, Math.round((2 * Math.PI * r) / 34));
	const pts = Array.from({length: n + 1}, (_, i) => {
		const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
		return [x + Math.cos(a) * r, y + Math.sin(a) * r];
	});
	const yay = (Math.PI * r) / n * 0.62;
	const d = pts.map((p, i) => (i === 0 ? `M ${p[0]} ${p[1]}` : `A ${yay} ${yay} 0 0 1 ${p[0]} ${p[1]}`)).join(' ');
	return (
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
			<path d={d} fill="none" stroke={renk} strokeWidth={2.6} strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - u} />
		</svg>
	);
};

/** Delta üçgeni: revizyon numarası. */
export const Delta: React.FC<{x: number; y: number; n: number | string; op: number}> = ({x, y, n, op}) => (
	<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
		<path d={`M ${x} ${y - 22} L ${x + 22} ${y + 16} L ${x - 22} ${y + 16} Z`} fill={PAFTA.kagit} stroke={PAFTA.redline} strokeWidth={2.4} strokeLinejoin="round" />
		<text x={x} y={y + 10} textAnchor="middle" fontFamily={MONO} fontSize={20} fontWeight={500} fill={PAFTA.redline}>
			{n}
		</text>
	</svg>
);

// ---------------------------------------------------------------- çerçeve sahneleri
/** Basit cephe çizimi (kapakta kendini çizen ev). */
const EvCizimi: React.FC<{x: number; y: number; s: number; u: number}> = ({x, y, s, u}) => {
	const yol = (d: string, a: number, b: number, k = 2) => <Cizgi d={d} u={ara(u, [a, b], [0, 1])} k={k} />;
	const X = (v: number) => x + v * s;
	const Y = (v: number) => y - v * s;
	return (
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
			{yol(`M ${X(-6)} ${Y(0)} H ${X(6)}`, 0, 0.2, 1.4)}
			{yol(`M ${X(-3.6)} ${Y(0)} V ${Y(5.6)} H ${X(3.6)} V ${Y(0)}`, 0.1, 0.4)}
			{yol(`M ${X(-4.4)} ${Y(5.3)} L ${X(0)} ${Y(7.6)} L ${X(4.4)} ${Y(5.3)}`, 0.3, 0.55)}
			{yol(`M ${X(-2.6)} ${Y(0)} V ${Y(2.2)} H ${X(-1.6)} V ${Y(0)}`, 0.5, 0.65, 1.6)}
			{yol(`M ${X(0.2)} ${Y(0.9)} h ${2.4 * s} v ${-1.5 * s} h ${-2.4 * s} Z`, 0.55, 0.72, 1.6)}
			{yol(`M ${X(-2.6)} ${Y(3.5)} h ${1.6 * s} v ${-1.1 * s} h ${-1.6 * s} Z`, 0.62, 0.78, 1.6)}
			{yol(`M ${X(1)} ${Y(3.5)} h ${1.6 * s} v ${-1.1 * s} h ${-1.6 * s} Z`, 0.68, 0.84, 1.6)}
			{/* ölçü çizgisi */}
			<g opacity={ara(u, [0.8, 1], [0, 1])} stroke={PAFTA.grafitAcik} strokeWidth={1.2}>
				<line x1={X(-3.6)} y1={Y(-0.9)} x2={X(3.6)} y2={Y(-0.9)} />
				<line x1={X(-3.6)} y1={Y(-0.6)} x2={X(-3.6)} y2={Y(-1.2)} />
				<line x1={X(3.6)} y1={Y(-0.6)} x2={X(3.6)} y2={Y(-1.2)} />
			</g>
		</svg>
	);
};

export type KapakP = {baslik: string; seri?: string; t0?: number};

/** Kapak paftası: başlık + çizim seti dizini + kendini çizen ev cephesi. */
export const KapakPaftasi: SahneBilesen<KapakP> = ({sn, p}) => {
	const {baslik, liste} = React.useContext(PaftaListesi);
	const u = ara(sn, [0.1, 1.3], [0, 1]);
	const yazi = ara(sn, [0.5, 1.1], [0, 1]);
	return (
		<Kagit>
			<Cerceve u={u} />
			<div style={{position: 'absolute', left: 120, top: 140, fontFamily: TEKNIK, fontSize: 24, letterSpacing: 6, color: PAFTA.redline, opacity: yazi}}>{p.seri ?? 'DRAWING SET'}</div>
			<div
				style={{
					position: 'absolute',
					left: 120,
					top: 190,
					width: 1060,
					fontFamily: METIN,
					fontWeight: 600,
					fontSize: 84,
					lineHeight: 1.08,
					color: PAFTA.grafit,
					opacity: yazi,
					transform: `translateY(${(1 - yumusat(yazi)) * 18}px)`,
				}}
			>
				{p.baslik || baslik}
			</div>
			{/* ev çizimi başlığın altında, altyazı bandının (y ≥ 822) üstünde biter */}
			<EvCizimi x={430} y={770} s={26} u={ara(sn, [0.6, 2.6], [0, 1])} />
			<Dizin x={1320} y={170} aktif={-1} op={ara(sn, [1.0, 1.6], [0, 1])} satir={58} />
			<AntetKutusu sol="The Drawing Set" sag={`${liste.length} SHEETS`} op={ara(sn, [0.8, 1.3], [0, 1])} />
		</Kagit>
	);
};

export type PaftaKartiP = {no: string; ad: string; olcek: string; alt?: string; olcekEtiket?: string};

/** Pafta kartı (bölüm kartı): büyük pafta no + ad + ölçek + ölçek çubuğu + dizin + antet kutusu. */
export const PaftaKarti: SahneBilesen<PaftaKartiP> = ({sn, p}) => {
	const {liste, baslik} = React.useContext(PaftaListesi);
	const aktif = Math.max(0, liste.findIndex((x) => x.no === p.no));
	const u = ara(sn, [0.05, 0.9], [0, 1]);
	const yazi = ara(sn, [0.3, 0.8], [0, 1]);
	return (
		<Kagit>
			<Cerceve u={u} />
			<div style={{position: 'absolute', left: 140, top: 250, fontFamily: MONO, fontSize: 40, letterSpacing: 4, color: PAFTA.redline, opacity: yazi}}>SHEET {p.no}</div>
			<div
				style={{
					position: 'absolute',
					left: 136,
					top: 310,
					fontFamily: METIN,
					fontWeight: 600,
					fontSize: 128,
					color: PAFTA.grafit,
					opacity: yazi,
					whiteSpace: 'nowrap',
					transform: `translateX(${(1 - yumusat(yazi)) * -24}px)`,
				}}
			>
				{p.ad}
			</div>
			<div style={{position: 'absolute', left: 142, top: 488, fontFamily: MONO, fontSize: 36, color: PAFTA.grafit, opacity: yazi}}>SCALE {p.olcek}</div>
			{p.alt ? <div style={{position: 'absolute', left: 142, top: 548, fontFamily: TEKNIK, fontSize: 32, color: PAFTA.grafitAcik, opacity: yazi}}>{p.alt}</div> : null}
			<OlcekCubugu x={146} y={680} u={ara(sn, [0.5, 1.4], [0, 1])} etiket={p.olcekEtiket} />
			<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
				<Cizgi d="M 1250 56 V 790" u={u} k={1.2} renk={PAFTA.grafitAcik} />
			</svg>
			<Dizin x={1300} y={200} aktif={aktif} op={ara(sn, [0.4, 0.9], [0, 1])} />
			<AntetKutusu sol={baslik} sag={`SHEET ${aktif + 1} OF ${liste.length}`} op={ara(sn, [0.5, 1.0], [0, 1])} />
		</Kagit>
	);
};

export type AsBuiltP = {cevap: string; kase?: string; t0?: number};

/** As-built kapanışı: tüm paftalar küçük kâğıtlar olarak dizilir, cevap yazısı + "ANSWER" kaşesi. */
export const AsBuilt: SahneBilesen<AsBuiltP> = ({sn, p}) => {
	const {liste, baslik} = React.useContext(PaftaListesi);
	const t0 = p.t0 ?? 0.3;
	const n = Math.max(1, liste.length);
	// paftalar kadraja sığar: 6'ya kadar tek sıra, fazlası iki sıra; genişlik ve yazı birlikte küçülür
	const sira = n <= 6 ? 1 : 2;
	const sirada = Math.ceil(n / sira);
	const ara_ = 30;
	const w = Math.min(270, (1640 - (sirada - 1) * ara_) / sirada);
	const k = w / 270;
	const h = sira === 1 ? 170 : 140;
	const ust0 = sira === 1 ? 230 : 200;
	const cevapUst = ust0 + sira * (h + 22) + (sira === 1 ? 78 : 40);
	const cevapSatir = Math.max(1, Math.ceil((p.cevap.length * 64 * 0.5) / 1600));
	const cevapOp = ara(sn, [t0 + n * 0.25 + 0.3, t0 + n * 0.25 + 0.9], [0, 1]);
	return (
		<Kagit>
			<Cerceve u={1} />
			<div style={{position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', fontFamily: TEKNIK, fontSize: 26, letterSpacing: 8, color: PAFTA.grafitAcik}}>AS-BUILT · {baslik.toUpperCase()}</div>
			{liste.map((q, i) => {
				const u = yumusat(ara(sn, [t0 + i * 0.25, t0 + i * 0.25 + 0.5], [0, 1]));
				const r = Math.floor(i / sirada);
				const bu = r === sira - 1 ? n - r * sirada : sirada; // bu sıradaki pafta sayısı (ortalamak için)
				const x0 = (1920 - (bu * w + (bu - 1) * ara_)) / 2;
				return (
					<div
						key={q.no}
						style={{
							position: 'absolute',
							left: x0 + (i - r * sirada) * (w + ara_),
							top: ust0 + r * (h + 22),
							width: w,
							height: h,
							opacity: u,
							transform: `translateY(${(1 - u) * 40}px)`,
							border: `1.5px solid ${PAFTA.grafit}`,
							background: '#f6f3ea',
							boxSizing: 'border-box',
							padding: `${16 * k}px ${18 * k}px`,
							overflow: 'hidden',
							fontFamily: TEKNIK,
							color: PAFTA.grafit,
						}}
					>
						<div style={{fontFamily: MONO, fontSize: 22 * k, color: PAFTA.redline}}>{q.no}</div>
						<div style={{fontSize: 30 * k, fontWeight: 600, marginTop: 8 * k, lineHeight: 1.08}}>{q.ad}</div>
						<div style={{position: 'absolute', left: 18 * k, bottom: 12 * k, fontFamily: MONO, fontSize: 19 * k, color: PAFTA.grafitAcik}}>{q.olcek}</div>
						<div style={{position: 'absolute', right: 14 * k, bottom: 10 * k, fontSize: 26 * k, color: PAFTA.grafitAcik}}>✓</div>
					</div>
				);
			})}
			<div style={{position: 'absolute', left: 160, right: 160, top: cevapUst, textAlign: 'center', fontFamily: METIN, fontWeight: 600, fontSize: 64, lineHeight: 1.2, color: PAFTA.grafit, opacity: cevapOp}}>{p.cevap}</div>
			<Kase sn={sn} t={t0 + n * 0.25 + 1.2} metin={p.kase ?? 'ANSWER'} x={1600} y={Math.min(735, cevapUst + cevapSatir * 77 + 78)} aci={-8} />
		</Kagit>
	);
};

// ---------------------------------------------------------------- revizyon notu (2026-11-12)
/** Kâğıtta bir cümle: etrafına revizyon bulutu çizilir, üstü kırmızıyla çizilir, altına yeni satır yazılır
 *  ("draw a revision cloud around the sentence… strike it through… write a new line underneath"). */
export type RevizyonNotuP = {
	baslik?: string;
	eski: {metin: string; t: number};
	cizgi?: {t: number};
	yeni?: {metin: string; t: number};
};

/** Dikdörtgen çevresinde dışa bakan yaylardan bulut yolu. */
const bulutYolu = (x0: number, y0: number, x1: number, y1: number, adim = 46) => {
	const kenar: [number, number][] = [];
	const ekle = (ax: number, ay: number, bx: number, by: number) => {
		const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / adim));
		for (let i = 0; i < n; i++) kenar.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
	};
	ekle(x0, y0, x1, y0);
	ekle(x1, y0, x1, y1);
	ekle(x1, y1, x0, y1);
	ekle(x0, y1, x0, y0);
	kenar.push(kenar[0]);
	return kenar.map((p, i) => (i === 0 ? `M ${p[0]} ${p[1]}` : `A ${adim * 0.62} ${adim * 0.62} 0 0 1 ${p[0]} ${p[1]}`)).join(' ');
};

export const RevizyonNotu: SahneBilesen<RevizyonNotuP> = ({sn, sure, p}) => {
	const boy = p.eski.metin.length > 30 ? 62 : 72;
	const gen = Math.min(1500, p.eski.metin.length * boy * 0.5);
	const cx = 960;
	const ey = 440;
	const x0 = cx - gen / 2 - 46;
	const x1 = cx + gen / 2 + 46;
	const y0 = ey - boy * 0.95;
	const y1 = ey + boy * 0.45;
	const tb = p.eski.t;
	const ub = yumusat(ara(sn, [tb, tb + 1.0], [0, 1]));
	const tc = p.cizgi?.t;
	const uc = tc === undefined ? 0 : yumusat(ara(sn, [tc, tc + 0.5], [0, 1]));
	const ty = p.yeni?.t;
	const uy = ty === undefined ? 0 : ara(sn, [ty, ty + 0.9], [0, 1]);
	// Yalnız eski verilmişse kalem notu: not t anında kalemle yazılır; bulut ve üçgen yok
	// (bulut düzeltmenin işaretidir, not sorgulanmadan çizilirse sonucu önceden söyler).
	const kalem = !p.cizgi && !p.yeni;
	const uk = kalem ? ara(sn, [tb, tb + 1.3], [0, 1]) : 1;
	// eski metin kendi t'sinde belirir (eskiden sahne başında geliyordu); erken gelen metin ve başlık ilk karede
	// yarı görünür başlar, kesme geçişinde boş kâğıt karesi kalmaz (2026-11-20)
	const eskiU = tb <= 0.5 ? ara(sn, [0, 0.3], [0.6, 1]) : ara(sn, [tb - 0.2, tb + 0.3], [0, 1]);
	// kâğıt sahne boyunca çok yavaş yaklaşır: durgun kare kalmaz
	const olc = 1 + 0.045 * ara(sn, [0, Math.max(1, sure)], [0, 1]);
	return (
		<AbsoluteFill style={{background: PAFTA.kagit}}>
			<AbsoluteFill style={{transform: `scale(${olc})`, transformOrigin: '50% 45%'}}>
				{p.baslik ? (
					<div style={{position: 'absolute', left: 0, width: 1920, top: 190, textAlign: 'center', fontFamily: TEKNIK, fontSize: 30, letterSpacing: 3, color: PAFTA.grafitAcik, opacity: ara(sn, [0, 0.3], [0.6, 1])}}>{p.baslik}</div>
				) : null}
				<div style={{position: 'absolute', left: 0, width: 1920, top: ey - boy, textAlign: 'center', fontFamily: METIN, fontWeight: 600, fontSize: boy, lineHeight: `${boy * 1.2}px`, color: PAFTA.grafit, opacity: (kalem ? 1 : eskiU) * (1 - 0.35 * uc)}}>
					<span style={{display: 'inline-block', clipPath: kalem ? `inset(0 ${(1 - uk) * 100}% 0 0)` : undefined}}>{p.eski.metin}</span>
				</div>
				<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
					{kalem ? null : <path d={bulutYolu(x0, y0, x1, y1)} fill="none" stroke={PAFTA.redline} strokeWidth={3} strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - ub} />}
					{uc > 0 ? <line x1={cx - gen / 2 - 10} y1={ey - boy * 0.28} x2={cx - gen / 2 - 10 + (gen + 20) * uc} y2={ey - boy * 0.28} stroke={PAFTA.redline} strokeWidth={6} strokeLinecap="round" /> : null}
				</svg>
				{kalem ? null : <Delta x={x0 - 6} y={y0 - 30} n={1} op={ara(ub, [0.7, 1], [0, 1])} />}
				{p.yeni ? (
					<div style={{position: 'absolute', left: 0, width: 1920, top: y1 + 90, textAlign: 'center'}}>
						<span style={{display: 'inline-block', fontFamily: METIN, fontWeight: 700, fontSize: boy, lineHeight: `${boy * 1.25}px`, color: PAFTA.redline, clipPath: `inset(0 ${(1 - uy) * 100}% 0 0)`, whiteSpace: 'nowrap'}}>{p.yeni.metin}</span>
					</div>
				) : null}
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
