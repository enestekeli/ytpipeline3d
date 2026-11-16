/**
 * 軒 kalibrasyonu (2026-11-10) — 建物の深層 "なぜ昔の家にあった軒は、消えたのか"
 * açılışının (0–49 sn, PROLOGUE) birebir kurulumu. Yalnız sistem çözmek için;
 * yayınlanmaz. Altyazı yok (kullanıcı isteği).
 */
import {useThree} from '@react-three/fiber';
import {EffectComposer, N8AO, Vignette} from '@react-three/postprocessing';
import {loadFont} from '@remotion/google-fonts/NotoSerifJP';
import {ThreeCanvas} from '@remotion/three';
import React, {useLayoutEffect} from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {Agac, Araba, BlokDuvar, Dikme, Direk, EskiEv, GunesEv, KutuEv, P, Serit, Tas, Teller, Zemin} from './parcalar';

const {fontFamily: MINCHO} = loadFont('normal', {weights: ['700', '900'], ignoreTooManyRequestsWarning: true});

export const NOKI_FPS = 30;
export const NOKI_TOPLAM = Math.round(49.6 * NOKI_FPS);

type V3 = [number, number, number];

// ---------------------------------------------------------------- kamera yolu
/** Anahtar kareler (saniye). Catmull-Rom ile sürekli hız. */
const ANAHTAR: {t: number; p: V3; h: V3; fov?: number}[] = [
	{t: 0, p: [15.5, 9.6, 21.5], h: [0, 2.6, -4]},
	{t: 5.2, p: [14.2, 9.2, 20.2], h: [-0.5, 2.6, -4]},
	{t: 7.0, p: [17.3, 7.3, 4.3], h: [10.5, 4.9, -2.5]},
	{t: 10.6, p: [18.0, 7.1, 3.8], h: [11, 4.9, -2.8]},
	{t: 12.2, p: [22, 9, 13], h: [30, 3.5, -3]},
	{t: 13.6, p: [41, 17, 31], h: [41, 2, -5]},
	{t: 15.8, p: [39.5, 16.5, 30], h: [40, 2, -5]},
	{t: 17.0, p: [25.5, 8.5, 10], h: [32, 4.5, -3]},
	{t: 19.2, p: [22, 5.9, 8.2], h: [29.3, 5.5, -1.5]},
	{t: 23.4, p: [22.6, 5.8, 7.4], h: [29.5, 5.6, -1.5]},
	{t: 24.8, p: [13, 6.5, 9], h: [28, 4, -3]},
	{t: 27.6, p: [23, 19, 36], h: [21, 0, -12]},
	{t: 29.2, p: [9, 16, 30], h: [0, 2, -4]},
	{t: 31.6, p: [5, 15.5, 29], h: [-3, 2, -4]},
	{t: 33.2, p: [-29, 16, 26], h: [-40, 2, -8]},
	{t: 39.8, p: [-33, 15.5, 25], h: [-39, 2, -8]},
	{t: 41.6, p: [-17, 22, 39], h: [-22, 0, -8]},
	{t: 44.0, p: [-13, 21, 37], h: [-18, 0, -8]},
	{t: 46.0, p: [22.5, 9.5, 16], h: [24.5, 1, -14]},
	{t: 47.4, p: [24.5, 6.6, 5.5], h: [30, 5.4, -1.5]},
		{t: 49.6, p: [28.6, 5.6, 1.2], h: [31, 5.4, -1.5]},
];

const cr = (p0: number, p1: number, p2: number, p3: number, u: number) =>
	0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);

const kameraAn = (sn: number) => {
	const A = ANAHTAR;
	let i = 0;
	while (i < A.length - 2 && sn >= A[i + 1].t) i++;
	const u0 = Math.min(1, Math.max(0, (sn - A[i].t) / (A[i + 1].t - A[i].t)));
	// segment içi yumuşatma: hız sürekliliği Catmull-Rom'dan, ivme hafifçe yumuşatılır
	const u = u0 * u0 * (3 - 2 * u0) * 0.5 + u0 * 0.5;
	const a = A[Math.max(0, i - 1)];
	const b = A[i];
	const c = A[i + 1];
	const d = A[Math.min(A.length - 1, i + 2)];
	const k = (s: 'p' | 'h') => [0, 1, 2].map((j) => cr(a[s][j], b[s][j], c[s][j], d[s][j], u)) as V3;
	const fov = cr(a.fov ?? 30, b.fov ?? 30, c.fov ?? 30, d.fov ?? 30, u);
	return {p: k('p'), h: k('h'), fov};
};

const Kamera: React.FC = () => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	useLayoutEffect(() => {
		const {p, h, fov} = kameraAn(frame / fps);
		camera.fov = fov;
		camera.near = 0.1;
		camera.far = 600;
		camera.position.set(...p);
		camera.lookAt(...h);
		camera.updateProjectionMatrix();
	}, [frame, fps, camera]);
	return null;
};

/** EffectComposer ilk advance'ten sonra kuruluyor; her karede bir kez daha çiz. */
const TekrarCiz: React.FC = () => {
	const frame = useCurrentFrame();
	const advance = useThree((s) => s.advance);
	useLayoutEffect(() => {
		const h = delayRender('noki-tekrar-ciz');
		const id = requestAnimationFrame(() => {
			advance(performance.now());
			requestAnimationFrame(() => {
				advance(performance.now());
				continueRender(h);
			});
		});
		return () => {
			cancelAnimationFrame(id);
			continueRender(h);
		};
	}, [frame, advance]);
	return null;
};

// ---------------------------------------------------------------- dünya
const DIREKLER: V3[] = [
	[-56, 0, 1.7],
	[-24.6, 0, 1.7],
	[-12, 0, 1.7],
	[18.6, 0, 1.7],
	[38, 0, 1.7],
	[62, 0, 1.7],
];

/** Dar parsel sırası: 8 m parseller, araba önde. */
const YeniSira: React.FC = () => {
	const xs = [-16, -8, 0, 8, 16];
	return (
		<group>
			{xs.map((x, i) =>
				i === 2 ? (
					<GunesEv key={x} k={[x, 0, -4.4]} w={5.4} d={6.0} hAlt={5.4} hUst={7.1} />
				) : (
					<KutuEv key={x} k={[x, 0, -4.4]} w={5.4} d={6.0} h={[5.9, 5.6, 0, 5.8, 5.5][i]} />
				),
			)}
			{xs.map((x) => (
				<group key={`p${x}`}>
					{/* parsel sınırı + otopark şeridi */}
					<Serit x0={x - 4.05} x1={x - 3.95} z0={-9} z1={1.6} y={0.12} renk={P.blok} />
					<Serit x0={x - 3.6} x1={x + 3.8} z0={-1.2} z1={1.6} y={0.03} renk="#e2dfd9" />
					<Serit x0={x - 2.9} x1={x - 2.4} z0={-0.6} z1={1.4} y={0.05} renk="#d9d6d0" />
					<Araba k={[x + 2.3, 0.03, 0.2]} />
					<Tas k={[x - 0.6, 0.03, 0.8]} />
				</group>
			))}
			<Serit x0={19.95} x1={20.05} z0={-9} z1={1.6} y={0.12} renk={P.blok} />
			{/* arka sınır duvarı */}
			<BlokDuvar a={[-20, -9.5]} b={[20, -9.5]} h={1.0} />
		</group>
	);
};

/** Eski mahalle: blok duvarlı geniş parseller. */
const EskiSira: React.FC = () => (
	<group>
		<EskiEv k={[32, 0, -4.2]} />
		<EskiEv k={[44.5, 0, -4.0]} tip="beşik" />
		<EskiEv k={[57, 0, -4.2]} />
		{[
			[26.5, 38],
			[39, 50.6],
			[51.6, 63],
		].map(([a, b], i) => (
			<group key={i}>
				<BlokDuvar a={[a, 0.9]} b={[a + 4.2, 0.9]} />
				<BlokDuvar a={[a + 5.8, 0.9]} b={[b, 0.9]} />
				<Dikme k={[a + 4.2, 0, 0.9]} />
				<Dikme k={[a + 5.8, 0, 0.9]} />
				<BlokDuvar a={[a, 0.9]} b={[a, -11]} />
			</group>
		))}
		<Agac k={[37.2, 0, -0.6]} o={1.05} />
		<Agac k={[39.0, 0, -0.9]} o={1.2} />
		<Agac k={[51, 0, -0.8]} o={1.0} />
		<Tas k={[45.2, 0, 0.3]} o={0.42} />
	</group>
);

/** Geniş parsel: bahçe, ağaçlar, iki araba. */
const GenisParsel: React.FC = () => (
	<group>
		<KutuEv k={[-38, 0, -7.5]} w={6.4} d={6.6} />
		<BlokDuvar a={[-53, 0.9]} b={[-31, 0.9]} />
		<BlokDuvar a={[-26.5, 0.9]} b={[-26.5, -17]} />
		<BlokDuvar a={[-53, -17]} b={[-26.5, -17]} />
		<BlokDuvar a={[-53, 0.9]} b={[-53, -17]} />
		<Dikme k={[-31, 0, 0.9]} />
		<Serit x0={-40.8} x1={-37.6} z0={-4.2} z1={0.9} y={0.03} renk="#e0ddd7" />
		<Serit x0={-31} x1={-26.6} z0={-4.5} z1={0.9} y={0.03} renk="#e0ddd7" />
		<Araba k={[-30.0, 0.03, -1.6]} />
		<Araba k={[-27.8, 0.03, -1.6]} />
		{/* bahçe dairesi + basamak taşları */}
		<mesh rotation={[-Math.PI / 2, 0, 0]} position={[-46, 0.025, -6]}>
			<ringGeometry args={[3.0, 3.05, 64]} />
			<meshBasicMaterial color="#77716a" transparent opacity={0.5} />
		</mesh>
		{[0, 1, 2, 3, 4, 5, 6].map((i) => (
			<Serit key={i} x0={-48.5 + i * 1.0} x1={-48 + i * 1.0} z0={-2.4} z1={-2.0} y={0.05} renk="#d7d4ce" />
		))}
		<Agac k={[-49, 0, -3]} o={1.1} />
		<Agac k={[-44, 0, -12]} o={1.15} />
		<Agac k={[-42.5, 0, -12.6]} o={1.0} />
		<Agac k={[-29.5, 0, -12]} o={0.95} />
		<Agac k={[-55.5, 0, -12]} o={1.0} />
		<Tas k={[-31.6, 0, 0.3]} o={0.45} />
		<KutuEv k={[-62, 0, -5]} />
	</group>
);

const Dunya: React.FC = () => (
	<group>
		<Zemin />
		{/* ana yol (x boyunca) + bordür */}
		<Serit x0={-120} x1={120} z0={2.2} z1={9} y={0.04} renk={P.yol} />
		<Serit x0={-120} x1={120} z0={1.6} z1={2.2} y={0.16} renk="#e3e0da" />
		<Serit x0={-120} x1={120} z0={9} z1={9.5} y={0.16} renk="#e3e0da" />
		{/* ara sokaklar (z boyunca) */}
		<Serit x0={20.4} x1={26.2} z0={-60} z1={2.2} y={0.04} renk={P.yol} />
		<Serit x0={-26} x1={-20.4} z0={-60} z1={2.2} y={0.04} renk={P.yol} />
		<mesh rotation={[-Math.PI / 2, 0, 0]} position={[2, 0.05, 5.6]}>
			<ringGeometry args={[0.32, 0.36, 32]} />
			<meshBasicMaterial color="#77716a" transparent opacity={0.5} />
		</mesh>
		<YeniSira />
		<EskiSira />
		<GenisParsel />
		{DIREKLER.map((d, i) => (
			<Direk key={i} k={d} />
		))}
		<Teller direkler={DIREKLER} />
	</group>
);

const Isik: React.FC = () => (
	<>
		<hemisphereLight args={['#ffffff', '#e8e3da', 1.3]} />
		<directionalLight
			castShadow
			position={[-45, 62, 40]}
			intensity={2.35}
			color="#fffaf2"
			shadow-mapSize={[4096, 4096]}
			shadow-bias={-0.0004}
			shadow-normalBias={0.03}
			shadow-radius={4}
			shadow-camera-left={-90}
			shadow-camera-right={90}
			shadow-camera-top={60}
			shadow-camera-bottom={-60}
			shadow-camera-near={1}
			shadow-camera-far={220}
		/>
	</>
);

// ---------------------------------------------------------------- 2D katman
const BolumEtiketi: React.FC = () => (
	<div
		style={{
			position: 'absolute',
			right: 0,
			top: 0,
			width: 222,
			height: 108,
			background: 'rgba(252,251,248,0.96)',
			boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
			display: 'flex',
			flexDirection: 'column',
			justifyContent: 'center',
			paddingLeft: 40,
		}}
	>
		<div style={{fontFamily: 'Arial, sans-serif', fontWeight: 700, fontSize: 13, letterSpacing: 3.2, color: '#c2843f'}}>PROLOGUE</div>
		<div style={{fontFamily: MINCHO, fontWeight: 900, fontSize: 29, letterSpacing: 2, color: '#2b2621', marginTop: 4}}>消えた軒</div>
	</div>
);

export const Noki: React.FC<{ao?: boolean; test?: boolean}> = ({ao = true, test = false}) => {
	const frame = useCurrentFrame();
	const {width, height, fps} = useVideoConfig();
	const sn = frame / fps;
	const etiket = interpolate(sn, [20.6, 21.4, 23.3, 23.7], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	const giris = interpolate(sn, [0, 0.6], [0, 1], {extrapolateRight: 'clamp'});
	const cikis = interpolate(sn, [48.8, 49.6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	return (
		<AbsoluteFill style={{background: P.gok}}>
			<ThreeCanvas width={width} height={height} flat shadows="percentage" gl={{antialias: true}} camera={{fov: 30}}>
				<color attach="background" args={[P.gok]} />
				<fog attach="fog" args={[P.gok, 70, 230]} />
				<Kamera />
				<Isik />
				<Dunya />
				{ao ? (
				<EffectComposer multisampling={4}>
					{test ? <Vignette offset={0.3} darkness={0.5} /> : <N8AO aoRadius={1.4} distanceFalloff={0.7} intensity={1.6} color="#3a342c" quality="ultra" denoiseRadius={10} />}
				</EffectComposer>
				) : null}
				<TekrarCiz />
			</ThreeCanvas>
			<div
				style={{
					position: 'absolute',
					left: 590,
					top: 196,
					fontFamily: MINCHO,
					fontWeight: 700,
					fontSize: 34,
					color: '#a86a2c',
					opacity: etiket,
				}}
			>
				軒
			</div>
			<BolumEtiketi />
			<AbsoluteFill style={{background: '#ffffff', opacity: (1 - giris) * 0.6 + cikis}} />
		</AbsoluteFill>
	);
};
