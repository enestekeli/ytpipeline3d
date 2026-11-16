/**
 * Bina kiti — ortak temel: 3D sahne sarmalayıcı (ışık, gölge, AO, zemin, kamera),
 * yazı tipleri, 2D etiketler (3D noktaya bağlı), kırmızı daire işareti, bölüm etiketi.
 *
 * Bir sahne bileşeni `sn` (sahne içi saniye) alır; kamera anahtarları da sahne içi saniyedir.
 */
import {useThree} from '@react-three/fiber';
import {EffectComposer, N8AO} from '@react-three/postprocessing';
import {loadFont as plexYukle} from '@remotion/google-fonts/IBMPlexSans';
import {loadFont as plexDarYukle} from '@remotion/google-fonts/IBMPlexSansCondensed';
import {loadFont as plexMonoYukle} from '@remotion/google-fonts/IBMPlexMono';
import {loadFont as serifYukle} from '@remotion/google-fonts/NotoSerif';
import {ThreeCanvas} from '@remotion/three';
import React, {useLayoutEffect} from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {type Anahtar, type KameraAn, izdus, kameraYolu} from '../noki/kamera';
import {CizimIlerleme, KAGIT, OrtamCtx, P, Zemin} from '../noki/parcalar';
import {CapaGorunurlukDenetci, type CapaGorunurlukSonucu, CarpismaDenetci, etiketDenetimi} from './denetim';
import {capaKadrajOpakligi, capaKadrajda, kameraTamamla} from './sahne-cekirdegi';

export type {Anahtar, KameraAn};

/** Altyazı açıkken görüntü yukarı kaydırılır (px): konu alt banda girmesin. */
export const AltyaziPayi = React.createContext(0);
export type RenderKalite = {profil?: string; ao?: 'performance' | 'low' | 'medium' | 'high' | 'ultra'};
export const RenderKalitesi = React.createContext<RenderKalite>({profil: 'final', ao: 'ultra'});
export type GorselDilAyar = {kavramRenkleri?: Record<string, string>};
export const GorselDil = React.createContext<GorselDilAyar>({kavramRenkleri: {su: '#4f86c6', hata: '#c8423a', guvenli: '#4f8758', vurgu: '#c2843f'}});
export const useKavramRengi = (ad: string, varsayilan: string) => React.useContext(GorselDil).kavramRenkleri?.[ad] ?? varsayilan;
export type V3 = [number, number, number];

export const {fontFamily: SERIF} = serifYukle('normal', {weights: ['400', '700', '900'], subsets: ['latin']});
export const {fontFamily: METIN} = plexYukle('normal', {weights: ['400', '500', '600'], subsets: ['latin']});
export const {fontFamily: TEKNIK} = plexDarYukle('normal', {weights: ['400', '500', '600'], subsets: ['latin']});
export const {fontFamily: MONO} = plexMonoYukle('normal', {weights: ['400', '500'], subsets: ['latin']});

/** Görsel kimlik: 'referans' (建物の深層 kalibrasyonu) | 'pafta' (bizim çizim seti iskeleti). */
export type KimlikTip = 'referans' | 'pafta';
export const Kimlik = React.createContext<KimlikTip>('referans');
/** Etiket yazı tipi kimliğe göre. */
export const useYazi = () => (React.useContext(Kimlik) === 'pafta' ? TEKNIK : SERIF);
/** Pafta kimliği renkleri. */
export const PAFTA = {kagit: KAGIT, kagitKoyu: '#e7e1d2', grafit: '#34332f', grafitAcik: '#68665f', redline: '#c8372d', mavi: '#2f5d8a'};

export const RENK = {
	kirmizi: '#c8423a',
	kirmiziAcik: '#d9837b',
	turuncu: P.turuncu,
	mavi: '#4f78c4',
	maviAlan: 'rgba(79,120,196,0.30)',
	yazi: '#2b2621',
	altin: '#c2843f',
	gunes: '#f2c14e',
};

export const ara = (sn: number, g: number[], d: number[]) => interpolate(sn, g, d, {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
export const yumusat = (u: number) => u * u * (3 - 2 * u);

/** EffectComposer ilk advance'ten sonra kuruluyor; her karede bir kez daha çiz. */
const TekrarCiz: React.FC = () => {
	const frame = useCurrentFrame();
	const advance = useThree((s) => s.advance);
	useLayoutEffect(() => {
		const h = delayRender('kit-tekrar-ciz');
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

const KameraKur: React.FC<{an: KameraAn; kaydir: number}> = ({an, kaydir}) => {
	const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	useLayoutEffect(() => {
		if (kaydir) camera.setViewOffset(1920, 1080, 0, kaydir, 1920, 1080);
		else camera.clearViewOffset();
		camera.fov = an.fov;
		camera.near = 0.3;
		camera.far = 600;
		camera.position.set(...an.p);
		camera.lookAt(...an.h);
		camera.updateProjectionMatrix();
	}, [an, camera, kaydir]);
	return null;
};

export type SahneProps = {
	sn: number;
	kamera: Anahtar[];
	zemin?: boolean;
	sis?: [number, number];
	arka?: string;
	/** Işık yönü: güneş konumu (gölge kamerası ±golgeAlan). */
	isik?: V3;
	golgeAlan?: number;
	ao?: number;
	children?: React.ReactNode;
	/** Etiketlenecek etkin 3B çapalar; ortak çekirdek kadraj ve duvar arkası görünürlüğünü ölçer. */
	capalar?: Record<string, V3>;
	/** 3D'ye bağlı 2D katman: kameranın o anki hali verilir. */
	ust?: (an: KameraAn, izd: (n: V3) => {x: number; y: number}, capaGorunurluk: CapaGorunurlukSonucu) => React.ReactNode;
};

/** Sahnenin süresi (sn): BinaVideo verir; Sahne3D kamera yolunu sahne sonuna kadar uzatır. */
export const SahneSure = React.createContext(0);

/** Tek 3D sahne: kil maket ışığı + gölge + AO + ızgaralı zemin + anahtar kareli kamera. */
export const Sahne3D: React.FC<SahneProps> = ({
	sn,
	kamera,
	zemin = true,
	sis = [40, 140],
	arka = P.gok,
	isik = [-30, 45, 38],
	golgeAlan = 40,
	ao = 1.5,
	children,
	capalar = {},
	ust,
}) => {
	const [capaGorunurluk, setCapaGorunurluk] = React.useState<CapaGorunurlukSonucu>({});
	const sonCapa = React.useRef('');
	const capaSonucu = React.useCallback((sonuc: CapaGorunurlukSonucu) => {
		const yeni = JSON.stringify(sonuc);
		if (yeni !== sonCapa.current) {
			sonCapa.current = yeni;
			setCapaGorunurluk(sonuc);
		}
	}, []);
	const sahneSure = React.useContext(SahneSure);
	// son anahtar sahne bitmeden geliyorsa sahne sonuna taşınır: kamera hareketi bitişe kadar sürer
	const kameraTam = React.useMemo(() => {
		return kameraTamamla(kamera, sahneSure);
	}, [kamera, sahneSure]);
	const yol = React.useMemo(() => kameraYolu(kameraTam), [kameraTam]);
	const an = yol(sn);
	const kimlik = React.useContext(Kimlik);
	const cz = React.useContext(CizimIlerleme);
	if (kimlik === 'pafta' && arka === P.gok) arka = '#eeeadf';
	// ışık ortamı: gece (lacivert, ay ışığı, pencereler kendi ışığıyla) | akşam (alçak turuncu güneş)
	const ortam = React.useContext(OrtamCtx);
	const isikAyar =
		ortam === 'gece'
			? {gok: '#9fb2d6', yer: '#262a33', hemi: 0.5, renk: '#b7c6f2', guc: 0.55, konum: isik}
			: ortam === 'aksam'
				? {gok: '#fff0dd', yer: '#d9ccbd', hemi: 1.15, renk: '#ffb978', guc: 1.9, konum: [isik[0] * 1.5, isik[1] * 0.42, isik[2]] as V3}
				: {gok: '#ffffff', yer: '#e8e3da', hemi: 1.3, renk: '#fffaf2', guc: 2.3, konum: isik};
	if (ortam === 'gece') arka = '#283043';
	if (ortam === 'aksam') arka = '#efe0cf';
	const kaydir = React.useContext(AltyaziPayi);
	const renderKalitesi = React.useContext(RenderKalitesi);
	const taslak = renderKalitesi.profil === 'taslak';
	const izd = (n: V3) => izdus(an, n, 1920, 1080, kaydir);
	return (
		<AbsoluteFill style={{background: arka}}>
			<ThreeCanvas width={1920} height={1080} flat shadows="percentage" gl={{antialias: true}} camera={{fov: 30}}>
				<color attach="background" args={[arka]} />
				<fog attach="fog" args={[arka, sis[0], sis[1]]} />
				<KameraKur an={an} kaydir={kaydir} />
				<hemisphereLight args={[isikAyar.gok, isikAyar.yer, isikAyar.hemi]} />
				<directionalLight
					castShadow
					position={isikAyar.konum}
					intensity={isikAyar.guc * (0.25 + 0.75 * cz)}
					color={isikAyar.renk}
					shadow-mapSize={taslak ? [2048, 2048] : [4096, 4096]}
					shadow-bias={-0.0004}
					shadow-normalBias={0.02}
					shadow-radius={4}
					shadow-camera-left={-golgeAlan}
					shadow-camera-right={golgeAlan}
					shadow-camera-top={golgeAlan}
					shadow-camera-bottom={-golgeAlan}
					shadow-camera-near={1}
					shadow-camera-far={golgeAlan * 4}
				/>
				{zemin ? <Zemin /> : null}
				{children}
				<EffectComposer multisampling={taslak ? 0 : 4}>
					<N8AO aoRadius={1.0} distanceFalloff={0.6} intensity={ao * cz} color="#3a342c" quality={renderKalitesi.ao ?? 'ultra'} denoiseRadius={taslak ? 4 : 10} />
				</EffectComposer>
				<TekrarCiz />
				<CarpismaDenetci />
				{Object.keys(capalar).length ? <CapaGorunurlukDenetci capalar={capalar} onSonuc={capaSonucu} /> : null}
			</ThreeCanvas>
			{ust ? ust(an, izd, capaGorunurluk) : null}
		</AbsoluteFill>
	);
};

// ---------------------------------------------------------------- 2D yardımcılar
/** Kılavuz çizgili etiket: 3D noktadan (x,y) metne. yon: metnin noktaya göre yeri. */
export const Etiket: React.FC<{
	x: number;
	y: number;
	metin: string;
	op: number;
	yon?: 'sol' | 'sag' | 'ust';
	uzak?: number;
	boy?: number;
	renk?: string;
	kutu?: boolean;
	capaId?: string;
	capaGorunur?: boolean;
}> = ({x, y, metin, op, yon = 'sol', uzak = 130, boy = 34, renk = RENK.yazi, kutu = false, capaId, capaGorunur}) => {
	const hamOp = op;
	op *= capaKadrajOpakligi(x, y) * (capaGorunur === false ? 0 : 1);
	const yazi = useYazi();
	const dx = yon === 'sol' ? -uzak : yon === 'sag' ? uzak : 0;
	const dy = yon === 'ust' ? -uzak : -uzak * 0.45;
	const tx = x + dx;
	const ty = y + dy;
	const yatay = yon === 'ust' ? 0 : yon === 'sol' ? -40 : 40;
	const gen = metin.length * boy * 0.55 + 24;
	const merkezX = yon === 'ust' ? tx : yon === 'sol' ? tx + yatay - gen / 2 - 10 : tx + yatay + gen / 2 + 10;
	etiketDenetimi([{metin, x0: merkezX - gen / 2, y0: ty - boy * 0.85, x1: merkezX + gen / 2, y1: ty + boy * 0.45 + 6,
		kilavuz: [x, y, tx, ty, tx + yatay, ty], op, hamOp, capaKadrajda: capaKadrajda(x, y), capaId}]);
	return (
		<>
			<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
				<polyline points={`${tx + yatay},${ty} ${tx},${ty} ${x},${y}`} fill="none" stroke={renk} strokeWidth={1.6} />
				<circle cx={x} cy={y} r={3.5} fill={renk} />
			</svg>
			<div
				style={{
					position: 'absolute',
					left: yon === 'sag' ? tx + yatay + 10 : undefined,
					right: yon === 'sol' ? 1920 - (tx + yatay) + 10 : undefined,
					top: ty - boy * 0.72,
					...(yon === 'ust' ? {left: tx - 300, width: 600, textAlign: 'center' as const, top: ty - boy * 1.5} : {}),
					fontFamily: yazi,
					fontWeight: 700,
					fontSize: boy,
					color: renk,
					opacity: op,
					whiteSpace: 'nowrap',
				}}
			>
				{/* kutu yalnız yazının kendisini sarar (üst etiketlerde 600 px'lik kap boyunca değil) */}
				<span style={{padding: kutu ? '4px 12px' : 0, background: kutu ? 'rgba(250,249,246,0.92)' : 'transparent'}}>{metin}</span>
			</div>
		</>
	);
};

/** Büyük sayı + birim (60cm, 41.5%) — kutulu. */
export const Sayi: React.FC<{x: number; y: number; deger: string; birim?: string; op: number; renk?: string; boy?: number; kutu?: boolean; hiza?: 'sol' | 'orta' | 'sag'}> = ({
	x,
	y,
	deger,
	birim = '',
	op,
	renk = RENK.yazi,
	boy = 56,
	kutu = false,
	hiza = 'orta',
}) => {
	const yazi = useYazi();
	return (
	<div
		style={{
			position: 'absolute',
			left: hiza === 'sol' ? x : hiza === 'orta' ? x - 300 : x - 600,
			width: 600,
			textAlign: hiza === 'sol' ? 'left' : hiza === 'orta' ? 'center' : 'right',
			top: y - boy * 0.7,
			opacity: op,
			fontFamily: yazi,
			fontWeight: 700,
			color: renk,
			whiteSpace: 'nowrap',
		}}
	>
		<span style={{padding: kutu ? '4px 14px' : 0, background: kutu ? 'rgba(250,249,246,0.92)' : 'transparent'}}>
			<span style={{fontSize: boy}}>{deger}</span>
			<span style={{fontSize: boy * 0.48, marginLeft: 3}}>{birim}</span>
		</span>
	</div>
	);
};

/** Çizilerek beliren kırmızı daire (u: 0→1 çizim ilerlemesi). */
export const KirmiziDaire: React.FC<{x: number; y: number; r: number; u: number; op?: number; carpi?: boolean}> = ({x, y, r, u, op = 1, carpi}) => {
	const cevre = 2 * Math.PI * r;
	return (
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
			<circle
				cx={x}
				cy={y}
				r={r}
				fill="none"
				stroke={RENK.kirmizi}
				strokeWidth={2.4}
				strokeDasharray={cevre}
				strokeDashoffset={cevre * (1 - u)}
				transform={`rotate(-90 ${x} ${y})`}
			/>
			{carpi && u > 0.5 ? (
				<g stroke="#2b2621" strokeWidth={2.6} opacity={ara(u, [0.5, 1], [0, 1])}>
					<line x1={x - r * 0.62} y1={y - r * 0.62} x2={x + r * 0.62} y2={y + r * 0.62} />
					<line x1={x + r * 0.62} y1={y - r * 0.62} x2={x - r * 0.62} y2={y + r * 0.62} />
				</g>
			) : null}
		</svg>
	);
};

/** Sağ üst bölüm etiketi (CHAPTER 01 / başlık). */
export const BolumEtiketi: React.FC<{ust: string; ad: string; op?: number}> = ({ust, ad, op = 1}) => (
	<div
		style={{
			position: 'absolute',
			right: 0,
			top: 0,
			minWidth: 222,
			height: 108,
			opacity: op,
			background: 'rgba(252,251,248,0.96)',
			display: 'flex',
			flexDirection: 'column',
			justifyContent: 'center',
			padding: '0 36px 0 40px',
			boxSizing: 'border-box',
		}}
	>
		<div style={{fontFamily: 'Arial, sans-serif', fontWeight: 700, fontSize: 13, letterSpacing: 3.2, color: RENK.altin}}>{ust}</div>
		<div style={{fontFamily: SERIF, fontWeight: 700, fontSize: 27, color: RENK.yazi, marginTop: 4, whiteSpace: 'nowrap'}}>{ad}</div>
	</div>
);

/** Deterministik rastgele (tohumlu). */
export const tohumlu = (tohum: number) => {
	let s = tohum % 2147483647 || 1;
	return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
