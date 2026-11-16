/**
 * 軒 kalibrasyonu — 2. parça (49,6–71,1 sn): blueprint geçişi, lacivert başlık
 * kartları (建物の深層 / 第一層 軒の陰), kesit evler, yağmur, ıslak duvar, 60cm.
 * Tüm zamanlar videonun küresel saniyesiyle yazılır (T0 = 49,6).
 */
import {useThree} from '@react-three/fiber';
import {EffectComposer, N8AO} from '@react-three/postprocessing';
import {loadFont} from '@remotion/google-fonts/NotoSerifJP';
import {ThreeCanvas} from '@remotion/three';
import React, {useLayoutEffect} from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {Kamera, izdus, kameraYolu} from './kamera';
import {KESIT, IslakDuvar, KesitEv, Yagmur, ZeminKesit} from './kesit';
import {Kutu, P, Zemin} from './parcalar';

const {fontFamily: MINCHO} = loadFont('normal', {weights: ['400', '700', '900'], ignoreTooManyRequestsWarning: true});

export const T0 = 49.6;
export const T1 = 71.1;
export const NOKI2_KARE = Math.round((T1 - T0) * 30);
const KESME = 54.1; // blueprint → kesit sahnesi

const yolBlue = kameraYolu([
	{t: 49.6, p: [4.2, 4.0, 28], h: [0.4, 2.3, -2]},
	{t: 50.4, p: [4.0, 3.4, 27.5], h: [0.4, 1.6, -2]},
	{t: 51.0, p: [3.4, 1.0, 23], h: [0.4, -0.6, -2]},
	{t: 51.6, p: [3.0, -0.4, 21], h: [0.4, -1.9, -2]},
	{t: 53.0, p: [2.7, -2.0, 19.5], h: [0.4, -3.4, -2]},
	{t: 54.1, p: [2.5, -2.6, 19], h: [0.4, -4.0, -2]},
]);
const yolKesit = kameraYolu([
	{t: 54.1, p: [-1.3, 7.0, 28], h: [-1.3, 3.4, 0]},
	{t: 59.4, p: [-1.4, 6.9, 26.5], h: [-1.4, 3.4, 0]},
	{t: 61.0, p: [-12.8, 5.1, 9.8], h: [-8.6, 4.5, -1.5]},
	{t: 64.0, p: [-12.4, 5.3, 8.4], h: [-8.7, 4.8, -1.5]},
	{t: 65.4, p: [-11.6, 5.9, 6.8], h: [-8.9, 5.3, -1.2]},
	{t: 71.1, p: [-11.5, 5.9, 6.5], h: [-8.9, 5.35, -1.2]},
]);
const yol = (sn: number) => (sn < KESME ? yolBlue(sn) : yolKesit(sn));

const ara = (sn: number, g: number[], d: number[]) => interpolate(sn, g, d, {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

/** EffectComposer ilk advance'ten sonra kuruluyor; her karede bir kez daha çiz. */
const TekrarCiz: React.FC = () => {
	const frame = useCurrentFrame();
	const advance = useThree((s) => s.advance);
	useLayoutEffect(() => {
		const h = delayRender('noki2-tekrar-ciz');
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

const Isik: React.FC = () => (
	<>
		<hemisphereLight args={['#ffffff', '#e8e3da', 1.3]} />
		<directionalLight
			castShadow
			position={[-22, 30, 26]}
			intensity={2.3}
			color="#fffaf2"
			shadow-mapSize={[4096, 4096]}
			shadow-bias={-0.0004}
			shadow-normalBias={0.02}
			shadow-radius={4}
			shadow-camera-left={-25}
			shadow-camera-right={25}
			shadow-camera-top={20}
			shadow-camera-bottom={-20}
			shadow-camera-near={1}
			shadow-camera-far={90}
		/>
	</>
);

const SOL_X = -5.3;
const SAG_X = 5.0;
const SACAK = 0.6;
const DUVAR_DIS = SOL_X - KESIT.W / 2; // -8.2
const SACAK_UC: [number, number, number] = [DUVAR_DIS - SACAK, KESIT.ust + 0.05 - SACAK * KESIT.egim, 0];

const Sahne: React.FC<{sn: number}> = ({sn}) => {
	if (sn < KESME) {
		return (
			<group>
				<KesitEv k={[0, 0, 0]} hayalet />
				<ZeminKesit opak={1} />
			</group>
		);
	}
	const sol = ara(sn, [54.1, 54.7], [0, 1]);
	const sag = ara(sn, [55.8, 56.4], [0, 1]);
	const yagmur = ara(sn, [57.0, 59.6], [0, 1]);
	const islak = ara(sn, [59.0, 61.2], [0, 1]);
	const olcu = ara(sn, [64.6, 65.2], [0, 1]);
	return (
		<group>
			<Zemin />
			<KesitEv k={[SOL_X, 0, 0]} sacak={SACAK} opak={sol} />
			{sag > 0.01 ? <KesitEv k={[SAG_X, 0, 0]} sacak={0.05} kutuTip opak={sag} /> : null}
			{islak > 0 ? <IslakDuvar x={DUVAR_DIS - 0.012} y0={0.5} y1={KESIT.ust} D={KESIT.D} kuru={1.05} opak={islak} /> : null}
			{yagmur > 0 ? <Yagmur sn={sn} opak={yagmur} alan={[-24, 14, 0, 13, -7, 2.5]} /> : null}
			{olcu > 0 ? (
				<group>
					<Kutu b={[SACAK, 0.012, 0.012]} k={[DUVAR_DIS - SACAK / 2, SACAK_UC[1] - 0.12, 0.02]} renk="#3a332b" cizgi={0} opak={olcu} golgeAt={false} />
					<Kutu b={[0.012, 0.09, 0.012]} k={[DUVAR_DIS - SACAK, SACAK_UC[1] - 0.165, 0.02]} renk="#3a332b" cizgi={0} opak={olcu} golgeAt={false} />
					<Kutu b={[0.012, 0.09, 0.012]} k={[DUVAR_DIS, SACAK_UC[1] - 0.165, 0.02]} renk="#3a332b" cizgi={0} opak={olcu} golgeAt={false} />
				</group>
			) : null}
		</group>
	);
};

// ---------------------------------------------------------------- 2D katmanlar
const KATLAR = ['第一層', '第二層', '第三層', '第四層', '第五層', '最深部'];

const DerinlikCetveli: React.FC<{op: number; isaret: boolean}> = ({op, isaret}) => (
	<div style={{position: 'absolute', left: 1700, top: 330, width: 200, height: 480, opacity: op, fontFamily: MINCHO}}>
		<div style={{position: 'absolute', left: 92, top: 0, width: 1, height: 470, background: 'rgba(220,225,240,0.45)'}} />
		<div style={{position: 'absolute', left: 80, top: -6, fontSize: 11, color: 'rgba(220,225,240,0.6)', letterSpacing: 1}}>GL</div>
		{Array.from({length: 24}, (_, i) => (
			<div key={i} style={{position: 'absolute', left: i % 4 === 0 ? 84 : 88, top: 14 + i * 19, width: i % 4 === 0 ? 17 : 9, height: 1, background: 'rgba(220,225,240,0.35)'}} />
		))}
		{KATLAR.map((k, i) => (
			<div
				key={k}
				style={{
					position: 'absolute',
					right: 120,
					top: 30 + i * 84,
					fontSize: 13,
					letterSpacing: 2,
					whiteSpace: 'nowrap',
					color: i === 0 && isaret ? '#d6b27a' : 'rgba(220,225,240,0.55)',
				}}
			>
				{k}
			</div>
		))}
		{isaret ? (
			<div style={{position: 'absolute', left: 100, top: 30, fontSize: 11, color: '#d6b27a', whiteSpace: 'nowrap', fontFamily: 'Arial'}}>◀ −3.6m</div>
		) : null}
	</div>
);

const Koseler: React.FC<{op: number}> = ({op}) => {
	const c = 'rgba(225,230,245,0.55)';
	const s = (st: React.CSSProperties) => <div style={{position: 'absolute', width: 34, height: 34, ...st}} />;
	return (
		<div style={{position: 'absolute', inset: 0, opacity: op}}>
			{s({left: 52, top: 52, borderLeft: `1.5px solid ${c}`, borderTop: `1.5px solid ${c}`})}
			{s({right: 52, top: 52, borderRight: `1.5px solid ${c}`, borderTop: `1.5px solid ${c}`})}
			{s({left: 52, bottom: 52, borderLeft: `1.5px solid ${c}`, borderBottom: `1.5px solid ${c}`})}
			{s({right: 52, bottom: 52, borderRight: `1.5px solid ${c}`, borderBottom: `1.5px solid ${c}`})}
		</div>
	);
};

const BolumEtiketi: React.FC<{op: number}> = ({op}) => (
	<div
		style={{
			position: 'absolute',
			right: 0,
			top: 0,
			width: 222,
			height: 108,
			opacity: op,
			background: 'rgba(252,251,248,0.96)',
			display: 'flex',
			flexDirection: 'column',
			justifyContent: 'center',
			paddingLeft: 40,
		}}
	>
		<div style={{fontFamily: 'Arial, sans-serif', fontWeight: 700, fontSize: 13, letterSpacing: 3.2, color: '#c2843f'}}>CHAPTER 01</div>
		<div style={{fontFamily: MINCHO, fontWeight: 900, fontSize: 29, letterSpacing: 2, color: '#2b2621', marginTop: 4}}>軒の陰</div>
	</div>
);

export const Noki2: React.FC = () => {
	const frame = useCurrentFrame();
	const {width, height, fps} = useVideoConfig();
	const sn = T0 + frame / fps;
	const an = yol(sn);

	const beyazGiris = ara(sn, [49.6, 50.1], [1, 0]);
	const cerceve = ara(sn, [49.8, 50.2, 50.9, 51.3], [0, 1, 1, 0]);
	const lacivert = ara(sn, [50.4, 52.1], [-20, 120]);
	const lacivertOp = ara(sn, [53.6, 54.1], [1, 0]);
	const baslik1 = ara(sn, [50.8, 51.3, 51.95, 52.35], [0, 1, 1, 0]);
	const kay1 = ara(sn, [51.95, 52.35], [0, -260]);
	const baslik2 = ara(sn, [52.3, 52.8, 53.5, 53.85], [0, 1, 1, 0]);
	const cetvel = ara(sn, [50.9, 51.4, 53.5, 53.85], [0, 1, 1, 0]);
	const beyazKesme = ara(sn, [53.6, 54.05, 54.15, 54.7], [0, 1, 1, 0]);
	const etiket = ara(sn, [54.4, 54.9], [0, 1]);
	const noki = ara(sn, [56.3, 56.7, 59.3, 59.7], [0, 1, 1, 0]);
	const olcu = ara(sn, [64.6, 65.2], [0, 1]);

	const uc = izdus(an, SACAK_UC, width, height);
	const olcuNokta = izdus(an, [SACAK_UC[0], SACAK_UC[1] - 0.12, 0.02], width, height);
	const bg = sn < KESME ? '#f3f1ea' : P.gok;

	return (
		<AbsoluteFill style={{background: bg}}>
			<ThreeCanvas width={width} height={height} flat shadows="percentage" gl={{antialias: true}} camera={{fov: 30}}>
				<color attach="background" args={[bg]} />
				{sn >= KESME ? <fog attach="fog" args={[P.gok, 30, 95]} /> : null}
				<Kamera yol={yol} ofset={T0} />
				<Isik />
				<Sahne sn={sn} />
				<EffectComposer multisampling={4}>
					<N8AO aoRadius={0.9} distanceFalloff={0.6} intensity={1.5} color="#3a342c" quality="ultra" denoiseRadius={10} />
				</EffectComposer>
				<TekrarCiz />
			</ThreeCanvas>

			{/* blueprint çerçevesi */}
			<div style={{position: 'absolute', inset: 10, border: '2px solid rgba(40,40,40,0.75)', opacity: cerceve}} />
			<div style={{position: 'absolute', inset: 18, border: '1px solid rgba(40,40,40,0.55)', opacity: cerceve}} />

			{/* lacivert yükselen katman */}
			<AbsoluteFill
				style={{
					opacity: lacivertOp,
					background: `linear-gradient(to top, rgba(27,36,66,0.86) 0%, rgba(30,40,72,0.82) ${lacivert}%, rgba(30,40,72,0) ${lacivert + 18}%)`,
				}}
			/>
			<Koseler op={cetvel} />
			<DerinlikCetveli op={cetvel} isaret={sn > 52.3} />

			{/* başlık 1 */}
			<div style={{position: 'absolute', left: 0, right: 0, top: 455, textAlign: 'center', opacity: baslik1, transform: `translateX(${kay1}px)`}}>
				<div style={{fontFamily: MINCHO, fontWeight: 400, fontSize: 104, letterSpacing: 38, color: '#f1f2f6', paddingLeft: 38}}>建物の深層</div>
				<div style={{margin: '18px auto 0', width: 860, height: 1, background: 'rgba(214,178,122,0.75)'}} />
				<div style={{marginTop: 22, fontFamily: 'Arial', fontSize: 13, letterSpacing: 7, color: 'rgba(220,225,240,0.6)'}}>THE DEEP STRUCTURE OF BUILDINGS</div>
			</div>

			{/* başlık 2 */}
			<div style={{position: 'absolute', left: 0, right: 0, top: 425, textAlign: 'center', opacity: baslik2}}>
				<div
					style={{
						position: 'absolute',
						left: 1250,
						top: -90,
						fontFamily: MINCHO,
						fontWeight: 400,
						fontSize: 330,
						color: 'transparent',
						WebkitTextStroke: '1.2px rgba(220,225,240,0.22)',
						letterSpacing: 10,
					}}
				>
					01
				</div>
				<div style={{fontFamily: MINCHO, fontWeight: 700, fontSize: 30, letterSpacing: 14, color: '#d6b27a', paddingLeft: 14}}>第一層</div>
				<div style={{margin: '14px auto 0', width: 520, height: 1, background: 'rgba(214,178,122,0.75)'}} />
				<div style={{marginTop: 14, fontFamily: MINCHO, fontWeight: 700, fontSize: 86, letterSpacing: 8, color: '#f4f4f7'}}>軒の陰</div>
				<div style={{marginTop: 18, fontFamily: 'Arial', fontSize: 13, letterSpacing: 6, color: 'rgba(220,225,240,0.55)'}}>TOPSOIL · 表土　 GL −3.5 m</div>
			</div>

			{/* 軒 etiketi + kılavuz çizgisi */}
			<svg width={width} height={height} style={{position: 'absolute', inset: 0, opacity: noki}}>
				<polyline points={`${uc.x - 150},${uc.y - 78} ${uc.x - 108},${uc.y - 78} ${uc.x - 4},${uc.y - 4}`} fill="none" stroke="#3a332b" strokeWidth={1.6} />
			</svg>
			<div style={{position: 'absolute', left: uc.x - 212, top: uc.y - 104, fontFamily: MINCHO, fontWeight: 700, fontSize: 44, color: '#2b2621', opacity: noki}}>軒</div>

			{/* 60cm */}
			<div
				style={{
					position: 'absolute',
					left: olcuNokta.x - 168,
					top: olcuNokta.y - 38,
					width: 152,
					padding: '6px 0',
					textAlign: 'center',
					background: 'rgba(250,249,246,0.9)',
					fontFamily: MINCHO,
					fontWeight: 700,
					color: '#2b2621',
					opacity: olcu,
				}}
			>
				<span style={{fontSize: 54}}>60</span>
				<span style={{fontSize: 26}}>cm</span>
			</div>

			<BolumEtiketi op={etiket} />
			<AbsoluteFill style={{background: '#ffffff', opacity: Math.max(beyazGiris, beyazKesme)}} />
		</AbsoluteFill>
	);
};
