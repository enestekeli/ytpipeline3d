/**
 * Bina sırları — 3D diyagram denemesi (2026-11-10).
 *
 * Amaç: 建物の深層 (JP) kanalının görsel dilini kodla yakalayabiliyor muyuz?
 * Krem zemin + ince ızgara, krem/turuncu sade modeller, ince kenar çizgisi,
 * etiket + kılavuz çizgisi, yavaş kamera. Konu: "Why Did Wallpaper Disappear?"
 * 5 çekim, ~40 sn, ses yok (yalnız görsel testi). Bilgi etiketleri genel ve
 * bilinen olgular; sayı uydurulmadı.
 */
import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import React, {useLayoutEffect, useMemo} from 'react';
import {AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';

// ---------------------------------------------------------------- palet
const KREM = '#f4efe6';
const IZGARA = 'rgba(120, 100, 80, 0.10)';
const DUVAR = '#f7ecd2';
const TURUNCU = '#e8893a';
const KOYU = '#3a2f25';
const GRI = '#d9d2c6';
const ALCI = '#ece7df';
const AHSAP = '#c9a27a';
const SIVA = '#e3d9c8';

export const BINA_FPS = 30;
const CEKIM = [
	{ad: 'baslik', sure: 6},
	{ad: 'kesit', sure: 9},
	{ad: 'alcipan', sure: 8},
	{ad: 'boya', sure: 8},
	{ad: 'plan', sure: 9},
] as const;
export const BINA_TOPLAM = CEKIM.reduce((t, c) => t + c.sure * BINA_FPS, 0);

const yumusak = Easing.bezier(0.45, 0, 0.2, 1);
const ara = (f: number, a: number, b: number, from = 0, to = 1) =>
	interpolate(f, [a, b], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: yumusak});

// ---------------------------------------------------------------- 3D yapı taşları
/** Kenar çizgili kutu — JP diyagramlarındaki ince turuncu/koyu dış hat. */
const Kutu: React.FC<{
	boyut: [number, number, number];
	konum?: [number, number, number];
	renk: string;
	cizgi?: string;
	saydam?: number;
	doku?: THREE.Texture | null;
}> = ({boyut, konum = [0, 0, 0], renk, cizgi = '#b9895a', saydam = 1, doku = null}) => {
	const kenar = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(...boyut)), [boyut[0], boyut[1], boyut[2]]);
	return (
		<group position={konum}>
			<mesh>
				<boxGeometry args={boyut} />
				<meshStandardMaterial color={renk} map={doku} transparent={saydam < 1} opacity={saydam} roughness={0.9} />
			</mesh>
			<lineSegments geometry={kenar}>
				<lineBasicMaterial color={cizgi} transparent opacity={0.85 * saydam} />
			</lineSegments>
		</group>
	);
};

/** Duvar kâğıdı dokusu: krem zemin, turuncu çiçek-çizgi deseni (kodla). */
const useDuvarKagidi = () =>
	useMemo(() => {
		const c = document.createElement('canvas');
		c.width = 256;
		c.height = 256;
		const g = c.getContext('2d')!;
		g.fillStyle = '#f6e7cf';
		g.fillRect(0, 0, 256, 256);
		g.strokeStyle = 'rgba(214, 120, 50, 0.55)';
		g.lineWidth = 3;
		for (let x = 16; x < 256; x += 64) {
			g.beginPath();
			g.moveTo(x, 0);
			g.lineTo(x, 256);
			g.stroke();
		}
		g.fillStyle = 'rgba(214, 120, 50, 0.6)';
		for (let y = 32; y < 256; y += 64)
			for (let x = 48; x < 256; x += 64) {
				g.beginPath();
				for (let i = 0; i < 6; i++) {
					const a = (i / 6) * Math.PI * 2;
					g.ellipse(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 5, 3, a, 0, Math.PI * 2);
				}
				g.fill();
			}
		const t = new THREE.CanvasTexture(c);
		t.wrapS = THREE.RepeatWrapping;
		t.wrapT = THREE.RepeatWrapping;
		t.repeat.set(3, 2);
		t.colorSpace = THREE.SRGBColorSpace;
		return t;
	}, []);

const Isik: React.FC = () => (
	<>
		<ambientLight intensity={1.6} />
		<directionalLight position={[6, 10, 8]} intensity={1.4} />
		<directionalLight position={[-8, 4, -2]} intensity={0.4} />
	</>
);

/**
 * Kamera her karede kodla konumlanır. Varsayılan R3F kamerası `useThree` ile
 * alınıp karede bir kez ayarlanır (çocuk efektleri ThreeCanvas'ın çiziminden
 * önce çalışır).
 */
const Kamera: React.FC<{konum: [number, number, number]; hedef?: [number, number, number]}> = ({konum, hedef = [0, 0, 0]}) => {
	const kamera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	useLayoutEffect(() => {
		kamera.fov = 28;
		kamera.near = 0.1;
		kamera.far = 200;
		kamera.position.set(...konum);
		kamera.lookAt(...hedef);
		kamera.updateProjectionMatrix();
	});
	return null;
};

// ---------------------------------------------------------------- 2D katman
const Zemin: React.FC = () => (
	<AbsoluteFill style={{backgroundColor: KREM}}>
		<svg width="100%" height="100%">
			<defs>
				<pattern id="izgara" width="48" height="48" patternUnits="userSpaceOnUse">
					<path d="M 48 0 L 0 0 0 48" fill="none" stroke={IZGARA} strokeWidth="1" />
				</pattern>
			</defs>
			<rect width="100%" height="100%" fill="url(#izgara)" />
		</svg>
	</AbsoluteFill>
);

/** Etiket + kılavuz çizgisi; çizgi soldan sağa çizilerek belirir. */
const Etiket: React.FC<{x: number; y: number; hx: number; hy: number; metin: string; alt?: string; bas: number}> = ({
	x, y, hx, hy, metin, alt, bas,
}) => {
	const f = useCurrentFrame();
	const p = ara(f, bas, bas + 14);
	const yazi = ara(f, bas + 8, bas + 20);
	const ex = hx + (x - hx) * p;
	const ey = hy + (y - hy) * p;
	return (
		<AbsoluteFill>
			<svg width="100%" height="100%" style={{position: 'absolute'}}>
				<circle cx={hx} cy={hy} r={6 * p} fill="none" stroke={TURUNCU} strokeWidth={2.5} />
				<line x1={hx} y1={hy} x2={ex} y2={ey} stroke={TURUNCU} strokeWidth={2} />
			</svg>
			<div
				style={{
					position: 'absolute', left: x + 10, top: y - 26, opacity: yazi, transform: `translateY(${(1 - yazi) * 8}px)`,
					fontFamily: 'Georgia, "Times New Roman", serif', color: KOYU,
				}}
			>
				<div style={{fontSize: 34, fontWeight: 600, background: 'rgba(244,239,230,0.85)', padding: '2px 10px'}}>{metin}</div>
				{alt && <div style={{fontSize: 22, color: '#7a6a58', padding: '2px 10px', fontFamily: '"Segoe UI", sans-serif'}}>{alt}</div>}
			</div>
		</AbsoluteFill>
	);
};

const YilRozeti: React.FC<{yil: string; bas: number}> = ({yil, bas}) => {
	const f = useCurrentFrame();
	const o = ara(f, bas, bas + 12);
	return (
		<div
			style={{
				position: 'absolute', left: 90, top: 80, opacity: o, fontFamily: 'Georgia, serif', color: TURUNCU,
				fontSize: 88, fontWeight: 700, letterSpacing: 2, borderLeft: `6px solid ${TURUNCU}`, paddingLeft: 22,
			}}
		>
			{yil}
		</div>
	);
};

const Baslik: React.FC<{ust: string; ana: string; bas: number; stil?: React.CSSProperties}> = ({ust, ana, bas, stil}) => {
	const f = useCurrentFrame();
	const o = ara(f, bas, bas + 18);
	return (
		<div style={{position: 'absolute', left: 110, bottom: 120, opacity: o, transform: `translateY(${(1 - o) * 14}px)`, ...stil}}>
			<div style={{fontFamily: '"Segoe UI", sans-serif', fontSize: 30, color: TURUNCU, letterSpacing: 6, fontWeight: 600}}>{ust}</div>
			<div style={{fontFamily: 'Georgia, serif', fontSize: 84, color: KOYU, fontWeight: 700, lineHeight: 1.1, maxWidth: 'inherit'}}>{ana}</div>
		</div>
	);
};

/** Çekim geçişi: krem zeminden yumuşak belirme/kaybolma. */
const Gecis: React.FC<{sure: number; children: React.ReactNode}> = ({sure, children}) => {
	const f = useCurrentFrame();
	const o = Math.min(ara(f, 0, 10), 1 - ara(f, sure - 10, sure));
	return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

// ---------------------------------------------------------------- çekimler
const Oda: React.FC<{kagit: THREE.Texture}> = ({kagit}) => (
	<group>
		<Kutu boyut={[8, 0.2, 6]} konum={[0, -0.1, 0]} renk={GRI} />
		<Kutu boyut={[8, 4, 0.2]} konum={[0, 2, -3]} renk="#ffffff" doku={kagit} />
		<Kutu boyut={[0.2, 4, 6]} konum={[-4, 2, 0]} renk="#ffffff" doku={kagit} />
		{/* kanepe */}
		<Kutu boyut={[3, 0.7, 1.1]} konum={[0, 0.35, -2.2]} renk={TURUNCU} cizgi="#a85a1e" />
		<Kutu boyut={[3, 0.9, 0.3]} konum={[0, 0.95, -2.65]} renk={TURUNCU} cizgi="#a85a1e" />
		{/* sehpa */}
		<Kutu boyut={[1.4, 0.45, 0.8]} konum={[0.4, 0.22, -0.6]} renk={AHSAP} />
		{/* pencere */}
		<Kutu boyut={[0.1, 1.6, 1.6]} konum={[-3.88, 2.3, 0.6]} renk="#cfe1ea" cizgi="#6b8794" />
	</group>
);

const CekimBaslik: React.FC = () => {
	const f = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const aci = interpolate(f, [0, 180], [0.55, 0.85]);
	const kagit = useDuvarKagidi();
	return (
		<>
			<ThreeCanvas width={width} height={height} flat gl={{alpha: true, antialias: true}}>
				<Kamera konum={[Math.sin(aci) * 15, 7.5, Math.cos(aci) * 15]} hedef={[0, 1.4, -0.8]} />
				<Isik />
				<Oda kagit={kagit} />
			</ThreeCanvas>
			<Baslik ust="THE HIDDEN DESIGN OF HOMES" ana="Why Did Wallpaper Disappear?" bas={18} />
		</>
	);
};

/** 1940'lar duvar kesiti: dikme, çıta, sıva, kâğıt — patlatılmış görünüm. */
const CekimKesit: React.FC = () => {
	const f = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const kagit = useDuvarKagidi();
	const ayir = ara(f, 25, 95); // katmanlar öne doğru ayrılır
	const ciztalar = Array.from({length: 9}, (_, i) => i);
	return (
		<>
			<ThreeCanvas width={width} height={height} flat gl={{alpha: true, antialias: true}}>
				<Kamera konum={[9, 4.2, 10]} hedef={[0.4, 1.6, 0.4]} />
				<Isik />
				{/* dikmeler */}
				{[-1.6, 0, 1.6].map((x) => (
					<Kutu key={x} boyut={[0.25, 3.6, 0.5]} konum={[x, 1.8, -0.35]} renk={AHSAP} cizgi="#8a6a48" />
				))}
				{/* ahşap çıtalar */}
				{ciztalar.map((i) => (
					<Kutu key={i} boyut={[3.8, 0.14, 0.08]} konum={[0, 0.25 + i * 0.4, 0 + ayir * 0.4]} renk="#b98d60" cizgi="#8a6a48" />
				))}
				{/* üç kat sıva */}
				<Kutu boyut={[3.8, 3.6, 0.12]} konum={[0, 1.8, 0.15 + ayir * 1.2]} renk={SIVA} />
				{/* duvar kâğıdı */}
				<Kutu boyut={[3.8, 3.6, 0.03]} konum={[0, 1.8, 0.25 + ayir * 2.1]} renk="#ffffff" doku={kagit} />
			</ThreeCanvas>
			<YilRozeti yil="1940s" bas={6} />
			<Etiket hx={1205} hy={700} x={1300} y={760} metin="Wood studs" bas={100} />
			<Etiket hx={1110} hy={470} x={1300} y={560} metin="Wood lath strips" bas={118} />
			<Etiket hx={1000} hy={560} x={1300} y={360} metin="Wet plaster" alt="applied in coats, days to dry" bas={136} />
			<Etiket hx={690} hy={300} x={1300} y={190} metin="Wallpaper" alt="hid cracks in the plaster" bas={154} />
		</>
	);
};

/** Alçıpan: tek levha kayarak çıta+sıvanın yerini alır. */
const CekimAlcipan: React.FC = () => {
	const f = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const eski = 1 - ara(f, 20, 60);
	const kay = ara(f, 50, 120);
	return (
		<>
			<ThreeCanvas width={width} height={height} flat gl={{alpha: true, antialias: true}}>
				<Kamera konum={[9, 4.2, 10]} hedef={[0.4, 1.6, 0.4]} />
				<Isik />
				{[-1.6, 0, 1.6].map((x) => (
					<Kutu key={x} boyut={[0.25, 3.6, 0.5]} konum={[x, 1.8, -0.35]} renk={AHSAP} cizgi="#8a6a48" />
				))}
				{eski > 0.01 && <Kutu boyut={[3.8, 3.6, 0.2]} konum={[0, 1.8, 0.1]} renk={SIVA} saydam={eski} />}
				<Kutu boyut={[3.8, 3.6, 0.13]} konum={[6 - kay * 6, 1.8, 0.1]} renk={ALCI} cizgi="#9c9488" />
			</ThreeCanvas>
			<YilRozeti yil="1950s" bas={6} />
			<Etiket hx={900} hy={420} x={1280} y={300} metin="Drywall panel" alt="gypsum board, screwed on in hours" bas={130} />
			<Etiket hx={760} hy={700} x={1280} y={640} metin="Smooth, flat surface" alt="no cracks left to hide" bas={160} />
		</>
	);
};

/** Boya rulosu duvarı boyar, kâğıt şeritleri düşer. */
const CekimBoya: React.FC = () => {
	const f = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const kagit = useDuvarKagidi();
	const rulo = ara(f, 25, 170);
	const serit = (i: number) => ara(f, 20 + i * 18, 60 + i * 18);
	return (
		<>
			<ThreeCanvas width={width} height={height} flat gl={{alpha: true, antialias: true}}>
				<Kamera konum={[0.6, 2.2, 14]} hedef={[0, 1.6, 0]} />
				<Isik />
				<Kutu boyut={[6, 3.8, 0.12]} konum={[0, 1.9, -0.1]} renk={ALCI} cizgi="#9c9488" />
				{/* boyalı alan rulo ile sola doğru genişler */}
				<Kutu boyut={[Math.max(0.01, rulo * 6), 3.8, 0.02]} konum={[3 - (rulo * 6) / 2, 1.9, 0]} renk="#f8dcbc" cizgi="#e8893a" />
				{/* rulo */}
				<group position={[3 - rulo * 6, 1.9, 0.3]}>
					<mesh>
						<cylinderGeometry args={[0.2, 0.2, 3.5, 24]} />
						<meshStandardMaterial color="#f0a96a" roughness={0.8} />
					</mesh>
					{/* sap */}
					<mesh position={[0.45, -1.9, 0.15]} rotation={[0, 0, -0.5]}>
						<cylinderGeometry args={[0.05, 0.05, 1.4, 12]} />
						<meshStandardMaterial color={KOYU} />
					</mesh>
				</group>
				{/* düşen kâğıt şeritleri */}
				{[0, 1, 2, 3].map((i) => (
					<group key={i} position={[-2.4 + i * 1.2, 1.9 - serit(i) * 5, 0.4 + serit(i) * 0.6]} rotation={[serit(i) * 0.6, 0, serit(i) * (i % 2 ? 0.3 : -0.3)]}>
						<Kutu boyut={[1.1, 3.6, 0.02]} renk="#ffffff" doku={kagit} saydam={1 - serit(i) * 0.9} />
					</group>
				))}
			</ThreeCanvas>
			<YilRozeti yil="1948 →" bas={6} />
			<Etiket hx={1150} hy={640} x={1280} y={930} metin="Water-based latex paint" alt="dries fast, washes off brushes with water" bas={70} />
		</>
	);
};

/** Kat planı: kâğıtlı odalar (turuncu) azalır. */
const CekimPlan: React.FC = () => {
	const f = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const azal = ara(f, 70, 200);
	const odalar: {k: [number, number, number]; b: [number, number]; kalir?: boolean}[] = [
		{k: [-2.1, 0, -1.5], b: [3, 2.6], kalir: true},
		{k: [1.5, 0, -1.5], b: [4.2, 2.6]},
		{k: [-2.1, 0, 1.5], b: [3, 3.4]},
		{k: [0.7, 0, 1.5], b: [2.6, 3.4]},
		{k: [2.8, 0, 1.5], b: [1.6, 3.4]},
	];
	const DX = 2.4; // plan sağa kaydırılır, başlığa yer kalsın
	return (
		<>
			<ThreeCanvas width={width} height={height} flat gl={{alpha: true, antialias: true}}>
				<Kamera konum={[0.0001, 19, 3.2]} hedef={[0, 0, 0.25]} />
				<Isik />
				<group position={[DX, 0, 0]}>
					{odalar.map((o, i) => {
						const kagitli = o.kalir ? 1 : 1 - azal;
						const renk = new THREE.Color(DUVAR).lerp(new THREE.Color(TURUNCU), 0.85 * kagitli);
						return <Kutu key={i} boyut={[o.b[0] - 0.1, 0.1, o.b[1] - 0.1]} konum={o.k} renk={`#${renk.getHexString()}`} cizgi="#8a6a48" />;
					})}
					{/* dış duvarlar */}
					<Kutu boyut={[7.3, 0.35, 0.1]} konum={[0, 0.17, -2.8]} renk="#5a4a3a" cizgi="#5a4a3a" />
					<Kutu boyut={[7.3, 0.35, 0.1]} konum={[0, 0.17, 3.2]} renk="#5a4a3a" cizgi="#5a4a3a" />
					<Kutu boyut={[0.1, 0.35, 6.1]} konum={[-3.6, 0.17, 0.2]} renk="#5a4a3a" cizgi="#5a4a3a" />
					<Kutu boyut={[0.1, 0.35, 6.1]} konum={[3.6, 0.17, 0.2]} renk="#5a4a3a" cizgi="#5a4a3a" />
					{/* iç duvarlar */}
					<Kutu boyut={[7.2, 0.3, 0.06]} konum={[0, 0.15, -0.2]} renk="#7a6a58" cizgi="#7a6a58" />
					<Kutu boyut={[0.06, 0.3, 2.6]} konum={[-0.6, 0.15, -1.5]} renk="#7a6a58" cizgi="#7a6a58" />
					<Kutu boyut={[0.06, 0.3, 3.4]} konum={[-0.6, 0.15, 1.5]} renk="#7a6a58" cizgi="#7a6a58" />
					<Kutu boyut={[0.06, 0.3, 3.4]} konum={[2.0, 0.15, 1.5]} renk="#7a6a58" cizgi="#7a6a58" />
				</group>
			</ThreeCanvas>
			<div style={{position: 'absolute', right: 110, bottom: 90, fontFamily: '"Segoe UI", sans-serif', color: KOYU, fontSize: 30}}>
				<div style={{display: 'flex', alignItems: 'center', gap: 14}}>
					<span style={{width: 34, height: 22, background: TURUNCU, display: 'inline-block', border: '2px solid #8a6a48'}} /> papered rooms
				</div>
				<div style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 12}}>
					<span style={{width: 34, height: 22, background: DUVAR, display: 'inline-block', border: '2px solid #8a6a48'}} /> painted rooms
				</div>
			</div>
			<Baslik ust="TODAY" ana="From every room… to one accent wall" bas={150} stil={{bottom: 'auto', top: 380, maxWidth: 620}} />
		</>
	);
};

const CEKIM_BILESEN: Record<(typeof CEKIM)[number]['ad'], React.FC> = {
	baslik: CekimBaslik,
	kesit: CekimKesit,
	alcipan: CekimAlcipan,
	boya: CekimBoya,
	plan: CekimPlan,
};

export const BinaDeneme: React.FC = () => {
	let bas = 0;
	return (
		<AbsoluteFill>
			<Zemin />
			{CEKIM.map((c) => {
				const kare = c.sure * BINA_FPS;
				const Bilesen = CEKIM_BILESEN[c.ad];
				const el = (
					<Sequence key={c.ad} from={bas} durationInFrames={kare}>
						<Gecis sure={kare}>
							<Bilesen />
						</Gecis>
					</Sequence>
				);
				bas += kare;
				return el;
			})}
		</AbsoluteFill>
	);
};
