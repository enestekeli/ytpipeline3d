// Kırmızı kalem notları ve küçük kod animasyonları (ok, el yazısı, TIK!, buhar akışı, ısı dalgası).
import React, {useMemo} from 'react';
import {Easing, Html5Audio, interpolate, random, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {getLength, getPointAtLength} from '@remotion/paths';
import {KIRMIZI, MUREKKEP, Nokta} from './ortak';

const sinirla = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// Elle çizilmiş ok: gövde çizilir, sonra uç belirir.
export const Ok: React.FC<{d: string; bas: number; sure?: number; renk?: string}> = ({d, bas, sure = 12, renk = KIRMIZI}) => {
	const kare = useCurrentFrame();
	const uzunluk = useMemo(() => getLength(d), [d]);
	const t = interpolate(kare, [bas, bas + sure], [0, 1], {...sinirla, easing: Easing.out(Easing.quad)});
	if (t <= 0) return null;
	const uc = getPointAtLength(d, uzunluk)!;
	const geri = getPointAtLength(d, Math.max(uzunluk - 14, 0))!;
	const aci = Math.atan2(uc.y - geri.y, uc.x - geri.x);
	const kanat = (sapma: number) => [uc.x - 18 * Math.cos(aci + sapma), uc.y - 18 * Math.sin(aci + sapma)].join(' ');
	return (
		<g stroke={renk} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none">
			<path d={d} strokeDasharray={`${uzunluk} ${uzunluk}`} strokeDashoffset={uzunluk * (1 - t)} />
			{t >= 1 && <path d={`M ${kanat(0.45)} L ${uc.x} ${uc.y} L ${kanat(-0.45)}`} />}
		</g>
	);
};

// El yazısı not: soldan sağa açılan kırpma ile "yazılıyor" görünümü.
export const Yazi: React.FC<{x: number; y: number; metin: string; bas: number; boyut?: number; aci?: number; renk?: string; sure?: number}> = ({
	x, y, metin, bas, boyut = 34, aci = -4, renk = KIRMIZI, sure = 16,
}) => {
	const kare = useCurrentFrame();
	const t = interpolate(kare, [bas, bas + sure], [0, 1], sinirla);
	if (t <= 0) return null;
	const genislik = metin.length * boyut * 0.62;
	const id = `yazi-${x}-${y}`;
	return (
		<g transform={`rotate(${aci} ${x} ${y})`}>
			<defs>
				<clipPath id={id}>
					<rect x={x - 10} y={y - boyut * 1.4} width={(genislik + 30) * t} height={boyut * 2.2} />
				</clipPath>
			</defs>
			<text x={x} y={y} fill={renk} fontFamily="'Segoe Print', 'Comic Sans MS', cursive" fontSize={boyut} fontWeight={700} clipPath={`url(#${id})`}>
				{metin}
			</text>
		</g>
	);
};

// "TIK!" patlaması + tık sesi.
export const Tik: React.FC<{x: number; y: number; bas: number}> = ({x, y, bas}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	const s = spring({frame: kare - bas, fps, config: {damping: 9, stiffness: 220}});
	const sonme = interpolate(kare, [bas + 30, bas + 42], [1, 0], sinirla);
	return (
		<>
			<Sequence from={bas} durationInFrames={10} layout="none">
				<Html5Audio src={staticFile('sfx/tik.wav')} volume={0.9} />
			</Sequence>
			{kare >= bas && (
				<g transform={`translate(${x} ${y}) scale(${s}) rotate(-8)`} opacity={sonme}>
					{[0, 1, 2, 3, 4, 5, 6].map((i) => {
						const a = (i / 7) * Math.PI * 2 + 0.3;
						return <path key={i} d={`M ${Math.cos(a) * 52} ${Math.sin(a) * 40} L ${Math.cos(a) * 74} ${Math.sin(a) * 58}`} stroke={KIRMIZI} strokeWidth={4} strokeLinecap="round" />;
					})}
					<text textAnchor="middle" y={14} fill={KIRMIZI} fontFamily="'Segoe Print', 'Comic Sans MS', cursive" fontSize={44} fontWeight={700}>
						TIK!
					</text>
				</g>
			)}
		</>
	);
};

// Soru işaretleri: kafanın üstünde zıplayarak belirir.
export const Soru: React.FC<{x: number; y: number; bas: number}> = ({x, y, bas}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	return (
		<g>
			{[0, 1, 2].map((i) => {
				const s = spring({frame: kare - bas - i * 5, fps, config: {damping: 10}});
				if (s <= 0.01) return null;
				return (
					<text key={i} x={x + i * 34 - 34} y={y - i * 16 - Math.sin((kare + i * 9) / 7) * 4} fontSize={40 - i * 6} fill={MUREKKEP} opacity={s}
						fontFamily="'Segoe Print', 'Comic Sans MS', cursive" fontWeight={700} transform={`rotate(${(i - 1) * 12} ${x + i * 34 - 34} ${y})`}>
						?
					</text>
				);
			})}
		</g>
	);
};

// Bir yol boyunca akan buhar kıvrımları (döngü).
export const BuharAkisi: React.FC<{d: string; bas: number; adet?: number; hiz?: number}> = ({d, bas, adet = 7, hiz = 50}) => {
	const kare = useCurrentFrame();
	const uzunluk = useMemo(() => getLength(d), [d]);
	const giris = interpolate(kare, [bas, bas + 10], [0, 1], sinirla);
	if (giris <= 0) return null;
	return (
		<g opacity={giris}>
			<path d={d} stroke={KIRMIZI} strokeWidth={3} strokeDasharray="10 12" strokeDashoffset={-(kare - bas) * 2.5} fill="none" opacity={0.55} />
			{Array.from({length: adet}).map((_, i) => {
				const yol = (((kare - bas) / hiz + i / adet) % 1) * uzunluk;
				const p = getPointAtLength(d, yol)!;
				const sonuk = Math.sin((yol / uzunluk) * Math.PI);
				return (
					<path key={i} d={`M ${p.x - 9} ${p.y} q 4 -7 9 0 t 9 0`} stroke={KIRMIZI} strokeWidth={3.5} fill="none" strokeLinecap="round" opacity={0.4 + 0.6 * sonuk} />
				);
			})}
		</g>
	);
};

// Soldan sağa ilerleyen ısı dalgaları.
export const IsiDalgasi: React.FC<{bolge: [Nokta, Nokta]; bas: number; son: number}> = ({bolge, bas, son}) => {
	const kare = useCurrentFrame();
	const gorunur = interpolate(kare, [bas, bas + 8, son - 8, son], [0, 1, 1, 0], sinirla);
	if (gorunur <= 0) return null;
	const [[x0, y0], [x1, y1]] = bolge;
	return (
		<g opacity={gorunur} stroke={KIRMIZI} strokeWidth={3.5} fill="none" strokeLinecap="round">
			{[0, 1, 2, 3].map((i) => {
				const t = (((kare - bas) / 40 + i / 4) % 1);
				const x = x0 + (x1 - x0) * t;
				const y = y0 + (y1 - y0) * t + (random(`dalga-${i}`) - 0.5) * 40;
				return <path key={i} d={`M ${x} ${y} q 8 -10 16 0 t 16 0 t 16 0`} opacity={Math.sin(t * Math.PI)} />;
			})}
		</g>
	);
};

// Elle çizilmiş vurgu halkası.
export const Halka: React.FC<{cx: number; cy: number; rx: number; ry: number; aci?: number; bas: number}> = ({cx, cy, rx, ry, aci = 0, bas}) => {
	const kare = useCurrentFrame();
	const t = interpolate(kare, [bas, bas + 14], [0, 1], {...sinirla, easing: Easing.inOut(Easing.quad)});
	if (t <= 0) return null;
	// Halka biraz taşar (1.08 tur) — elle çizilmiş his.
	const d = `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0 a ${rx * 1.03} ${ry * 1.1} 0 0 0 ${rx * 0.35} ${-ry * 0.9}`;
	return (
		<path d={d} transform={`rotate(${aci} ${cx} ${cy})`} stroke={KIRMIZI} strokeWidth={4.5} fill="none" strokeLinecap="round" pathLength={1}
			strokeDasharray={1} strokeDashoffset={1 - t} />
	);
};
