import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {BUZ, EN, KEHRIBAR, LACIVERT, YAZI_ETIKET, dalgaYolu, rnd, sinirla} from './ortak';
import {DURAKLAR, KATMAN_ADLARI} from './zaman';

// Buz dağı kendi koordinatlarında çizilir: 1920 x 3300, su çizgisi y=500.
const SU = 500;
export const KATMAN_Y = [SU, 1150, 1800, 2450, 3100];
const BUZ_YOLU =
	'M700,500 L560,800 L470,1150 L420,1500 L380,1800 L400,2150 L440,2450 L520,2800 L700,3080 L960,3170 L1180,3080 L1380,2800 L1460,2450 L1500,2150 L1540,1800 L1520,1500 L1470,1150 L1380,780 L1220,500 Z';
const TEPE = 'M700,500 L760,420 L820,300 L880,230 L940,160 L990,210 L1040,180 L1100,300 L1160,400 L1220,500 Z';
const TEPE_GOLGE = 'M990,210 L1040,180 L1100,300 L1160,400 L1220,500 L1020,500 Z';

// Kamera: buz dağı koordinatlarında ekranın ortasına gelen nokta ve ölçek.
export type Kamera = {x: number; y: number; olcek: number};
export const TAM: Kamera = {x: -270, y: 1640, olcek: 0.325}; // buz dağı sağda, solda yazıya yer
export const TEPE_KAMERA: Kamera = {x: 960, y: 380, olcek: 1.25};
export const katmanKamerasi = (k: number): Kamera => ({x: 1000, y: (KATMAN_Y[k - 1] + KATMAN_Y[k]) / 2, olcek: 1.22});

// Etiketlerin buz dağı üzerindeki yeri: her katmanda iki durak.
const etiketYeri = (sira: number) => {
	const k = DURAKLAR[sira].katman;
	const orta = (KATMAN_Y[k - 1] + KATMAN_Y[k]) / 2;
	const ikinci = DURAKLAR.findIndex((d) => d.katman === k) !== sira;
	return {x: ikinci ? 1060 : 860, y: orta + (ikinci ? 110 : -110)};
};

export const BuzDagi: React.FC<{
	kamera: Kamera;
	vurgu?: number; // vurgulanan katman
	etiketler: {id: string; kare: number}[]; // hangi durak etiketi hangi karede belirir
	soluk?: boolean; // vurgulanmayan katmanların etiketleri soluk
	katmanYazisi?: boolean; // sağdaki katman adları (yalnız uzak görünümde)
}> = ({kamera, vurgu, etiketler, soluk, katmanYazisi = true}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	const donusum = `translate(960 540) scale(${kamera.olcek}) translate(${-kamera.x} ${-kamera.y})`;
	return (
		<svg width={EN} height={1080} style={{position: 'absolute'}}>
			<defs>
				<linearGradient id="gok" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#07111d" />
					<stop offset="1" stopColor="#25496d" />
				</linearGradient>
				<linearGradient id="deniz" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#1d6f8f" />
					<stop offset="0.45" stopColor="#0a2c44" />
					<stop offset="1" stopColor="#01070d" />
				</linearGradient>
				<linearGradient id="buzAlti" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#bfe3f2" stopOpacity="0.95" />
					<stop offset="0.5" stopColor="#5b9bb8" stopOpacity="0.8" />
					<stop offset="1" stopColor="#1c4a63" stopOpacity="0.75" />
				</linearGradient>
				<clipPath id="buzKirp">
					<path d={BUZ_YOLU} />
				</clipPath>
			</defs>
			<g transform={donusum}>
				<rect x={-9000} y={-4000} width={20000} height={SU + 4000} fill="url(#gok)" />
				{Array.from({length: 90}, (_, i) => (
					<circle key={i} cx={-1200 + rnd(i) * 4300} cy={-1800 + rnd(i + 50) * 2150} r={1.5 + rnd(i + 90) * 3} fill="white" opacity={0.2 + 0.5 * rnd(i + 7) * (0.7 + 0.3 * Math.sin(kare / 20 + i))} />
				))}
				<rect x={-9000} y={SU} width={20000} height={6000} fill="url(#deniz)" />
				<path d={BUZ_YOLU} fill="url(#buzAlti)" />
				<g clipPath="url(#buzKirp)">
					{[1, 2, 3, 4].map((k) => (
						<rect key={k} x={0} y={KATMAN_Y[k - 1]} width={EN} height={KATMAN_Y[k] - KATMAN_Y[k - 1]} fill={k === vurgu ? KEHRIBAR : LACIVERT} opacity={k === vurgu ? 0.16 + 0.05 * Math.sin(kare / 9) : 0.08 * k} />
					))}
					{KATMAN_Y.slice(1, 4).map((y) => (
						<line key={y} x1={0} x2={EN} y1={y} y2={y} stroke="white" strokeWidth={6} strokeDasharray="28 22" opacity={0.55} />
					))}
					{Array.from({length: 26}, (_, i) => (
						<path key={i} d={`M${500 + rnd(i) * 900},${600 + rnd(i + 30) * 2400} l${40 + rnd(i + 60) * 120},${-30 + rnd(i + 90) * 60}`} stroke="white" strokeWidth={5} opacity={0.12} />
					))}
				</g>
				<path d={TEPE} fill={BUZ} />
				<path d={TEPE_GOLGE} fill="#a9cfe0" />
				<path d={dalgaYolu(SU, 7, 260, kare / 12, SU + 40, -9000, 11000)} fill="#2a86a8" opacity={0.6} />
				{katmanYazisi && [1, 2, 3, 4].map((k) => {
					const yazilir = !soluk || k === vurgu;
					return (
						<g key={k} opacity={yazilir ? 1 : 0.35}>
							<text x={1610} y={(KATMAN_Y[k - 1] + KATMAN_Y[k]) / 2 - 10} fill={k === vurgu ? KEHRIBAR : 'white'} fontFamily={YAZI_ETIKET} fontWeight={700} fontSize={92} letterSpacing={6}>
								{k}. KATMAN
							</text>
							<text x={1610} y={(KATMAN_Y[k - 1] + KATMAN_Y[k]) / 2 + 80} fill="#cfe9f5" fontFamily={YAZI_ETIKET} fontSize={72}>
								{KATMAN_ADLARI[k]}
							</text>
						</g>
					);
				})}
				{etiketler.map(({id, kare: bas}) => {
					const sira = DURAKLAR.findIndex((d) => d.id === id);
					const {x, y} = etiketYeri(sira);
					const s = spring({frame: kare - bas, fps, config: {damping: 13}});
					const durak = DURAKLAR[sira];
					const genislik = durak.ad.length * 40 + 90;
					const sonuk = soluk && durak.katman !== vurgu;
					return (
						<g key={id} transform={`translate(${x} ${y}) scale(${s})`} opacity={interpolate(s, [0, 0.4], [0, sonuk ? 0.5 : 1], sinirla)}>
							<rect x={-genislik / 2} y={-52} width={genislik} height={104} rx={52} fill="white" opacity={0.92} />
							<text textAnchor="middle" y={22} fill={LACIVERT} fontFamily={YAZI_ETIKET} fontWeight={700} fontSize={62}>
								{durak.ad}
							</text>
						</g>
					);
				})}
			</g>
		</svg>
	);
};

// İki kamera konumu arasında yumuşak geçiş.
export const kameraGecisi = (kare: number, bas: number, son: number, a: Kamera, b: Kamera): Kamera => {
	const t = interpolate(kare, [bas, son], [0, 1], {...sinirla, easing: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)});
	// Ölçek logaritmik karışır: uzaklaşma ve yakınlaşma eşit hızda görünür.
	return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, olcek: Math.exp(Math.log(a.olcek) + (Math.log(b.olcek) - Math.log(a.olcek)) * t)};
};
