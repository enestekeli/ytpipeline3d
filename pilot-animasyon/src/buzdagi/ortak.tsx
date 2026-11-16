import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Bolum, FPS, KATMAN_ADLARI, ONCE, saniye} from './zaman';

export const EN = 1920;
export const BOY = 1080;
export const BUZ = '#e6f4fa';
export const KEHRIBAR = '#f2b134';
export const LACIVERT = '#0b2236';
export const YAZI_ETIKET = "Bahnschrift, 'Segoe UI', sans-serif";
export const YAZI_METIN = "'Segoe UI', sans-serif";

// Tekrarlanabilir rastgele sayı (0–1): aynı i her karede aynı değeri verir.
export const rnd = (i: number) => {
	const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
	return x - Math.floor(x);
};

export const sinirla = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// Dalgalı su yüzeyi: y0 çizgisinden aşağısı dolu kapalı yol.
export const dalgaYolu = (y0: number, genlik: number, boy: number, faz: number, alt = BOY, sol = 0, sag = EN) => {
	let d = `M${sol},${alt} L${sol},${y0}`;
	for (let x = sol; x <= sag; x += 16) {
		const y = y0 + genlik * Math.sin((x / boy) * Math.PI * 2 + faz) + genlik * 0.4 * Math.sin((x / (boy * 0.47)) * Math.PI * 2 - faz * 1.3);
		d += ` L${x},${y.toFixed(1)}`;
	}
	return `${d} L${sag},${alt} Z`;
};

// Su altı arka planı: derinlik 0 (yüzey) → 1 (dip).
export const Okyanus: React.FC<{derinlik: number}> = ({derinlik}) => {
	const kare = useCurrentFrame();
	const ust = interpolate(derinlik, [0, 1], [0, 1]);
	const renk = (a: string, b: string) => `color-mix(in srgb, ${a} ${Math.round((1 - ust) * 100)}%, ${b})`;
	return (
		<svg width={EN} height={BOY} style={{position: 'absolute'}}>
			<defs>
				<linearGradient id="okyanus" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor={renk('#1f6f8b', '#06192a')} />
					<stop offset="1" stopColor={renk('#0b3a52', '#010509')} />
				</linearGradient>
			</defs>
			<rect width={EN} height={BOY} fill="url(#okyanus)" />
			{[0, 1, 2, 3, 4].map((i) => {
				const x = 300 + i * 340 + Math.sin(kare / 50 + i) * 40;
				return (
					<polygon key={i} points={`${x - 30},0 ${x + 50},0 ${x + 260},${BOY} ${x - 120},${BOY}`} fill="#bfe9ff"
						opacity={(0.05 + 0.04 * Math.sin(kare / 37 + i * 1.7)) * (1 - derinlik)} />
				);
			})}
			{Array.from({length: 70}, (_, i) => {
				const hiz = 0.25 + rnd(i + 200) * 0.6;
				const y = (((rnd(i + 100) * BOY - kare * hiz) % BOY) + BOY) % BOY;
				return <circle key={i} cx={rnd(i) * EN + Math.sin(kare / 40 + i) * 6} cy={y} r={1 + rnd(i + 300) * 2.2} fill="#d8f3ff" opacity={0.12 + rnd(i + 400) * 0.3} />;
			})}
		</svg>
	);
};

// Cümleyi ekranda okunur parçalara böler (≤44 karakter, kısa son parça öncekine eklenir).
const parcala = (metin: string) => {
	const parcalar: string[] = [];
	let satir = '';
	for (const kelime of metin.split(' ')) {
		if (satir && (satir + ' ' + kelime).length > 44) {
			parcalar.push(satir);
			satir = kelime;
		} else satir = satir ? `${satir} ${kelime}` : kelime;
	}
	if (parcalar.length && satir.length < 14) parcalar[parcalar.length - 1] += ` ${satir}`;
	else parcalar.push(satir);
	return parcalar;
};

// Altyazı: her cümle parçalara bölünür, süre parçaların harf sayısına göre paylaştırılır.
export const Altyazi: React.FC<{b: Bolum; sol?: boolean}> = ({b, sol}) => {
	const kare = useCurrentFrame();
	const t = kare / FPS - ONCE;
	let gosterilen = '';
	b.cumleler.forEach((c, i) => {
		const sonraki = b.cumleler[i + 1]?.bas ?? c.son + 0.6;
		if (t < c.bas || t >= sonraki) return;
		const parcalar = parcala(c.metin);
		const toplam = parcalar.reduce((s, p) => s + p.length, 0);
		let bas = c.bas;
		for (const p of parcalar) {
			const son = bas + ((c.son - c.bas) * p.length) / toplam;
			if (t >= bas) gosterilen = p;
			bas = son;
		}
	});
	if (!gosterilen) return null;
	return (
		<div style={{position: 'absolute', left: sol ? 120 : 0, right: sol ? undefined : 0, bottom: 62, display: 'flex', justifyContent: 'center'}}>
			<div style={{fontFamily: YAZI_METIN, fontWeight: 600, fontSize: 46, color: 'white', background: 'rgba(3,12,20,0.58)', padding: '10px 26px', borderRadius: 12, textShadow: '0 2px 6px rgba(0,0,0,0.6)'}}>
				{gosterilen}
			</div>
		</div>
	);
};

// Sol üstte durağın adı, yeri ve tarihi.
export const DurakKarti: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	const giris = spring({frame: kare - 6, fps, config: {damping: 18}});
	return (
		<div style={{position: 'absolute', left: 90, top: 80, transform: `translateX(${(1 - giris) * -60}px)`, opacity: giris}}>
			<div style={{fontFamily: YAZI_ETIKET, fontSize: 28, letterSpacing: 4, color: KEHRIBAR, fontWeight: 700}}>
				{b.katman}. KATMAN · {KATMAN_ADLARI[b.katman].toLocaleUpperCase('tr')}
			</div>
			<div style={{fontFamily: YAZI_ETIKET, fontSize: 104, lineHeight: 1.05, color: 'white', fontWeight: 700, textShadow: '0 4px 18px rgba(0,0,0,0.55)'}}>
				{b.ad.toLocaleUpperCase('tr')}
			</div>
			<div style={{fontFamily: YAZI_METIN, fontSize: 34, color: '#d6ecf5', textShadow: '0 2px 8px rgba(0,0,0,0.6)'}}>
				{b.yer} · {b.tarih}
			</div>
		</div>
	);
};

// Sağ kenarda dört katmanlı derinlik göstergesi.
export const DerinlikGostergesi: React.FC<{katman: number}> = ({katman}) => {
	const kare = useCurrentFrame();
	const ust = 170;
	const alt = 910;
	const dilim = (alt - ust) / 4;
	const hedef = ust + dilim * (katman - 0.5);
	const y = interpolate(kare, [0, saniye(1.2)], [hedef - dilim, hedef], {...sinirla, easing: (x) => 1 - (1 - x) ** 3});
	return (
		<svg width={EN} height={BOY} style={{position: 'absolute'}}>
			<text x={1838} y={ust - 26} textAnchor="middle" fill="#cfe9f5" fontFamily={YAZI_ETIKET} fontSize={20} letterSpacing={3} opacity={0.8}>DERİNLİK</text>
			{[0, 1, 2, 3].map((i) => (
				<g key={i}>
					<rect x={1830} y={ust + i * dilim + 4} width={16} height={dilim - 8} rx={8} fill={i + 1 === katman ? KEHRIBAR : 'white'} opacity={i + 1 === katman ? 0.95 : 0.18 + i * 0.04} />
					<text x={1812} y={ust + (i + 0.5) * dilim + 8} textAnchor="end" fill="white" opacity={i + 1 === katman ? 1 : 0.45} fontFamily={YAZI_ETIKET} fontSize={24}>{i + 1}</text>
				</g>
			))}
			<polygon points={`1872,${y} 1890,${y - 12} 1890,${y + 12}`} fill={KEHRIBAR} />
		</svg>
	);
};
