// Flow çizimini "kalemle çiziliyormuş" gibi belirtir: boş kâğıt → vektör yollar boyunca açılan maske → asıl görsel.
import React, {useMemo} from 'react';
import {Easing, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {getPointAtLength} from '@remotion/paths';
import {BOY, EN, MUREKKEP, SahneId} from './ortak';
import s1 from './vektor/s1.json';
import s2 from './vektor/s2.json';
import s3 from './vektor/s3.json';
import s4 from './vektor/s4.json';
import s5 from './vektor/s5.json';

const VEKTOR: Record<SahneId, {d: string; l: number}[]> = {s1, s2, s3, s4, s5};

type Zamanli = {d: string; l: number; bas: number; son: number};

// Uzun yollar biraz daha uzun sürer ama orantılı değil; kısa tarama çizgileri hızlı geçer.
const zamanla = (yollar: {d: string; l: number}[]): Zamanli[] => {
	const agirlik = yollar.map((y) => Math.pow(y.l, 0.6) + 4);
	const toplam = agirlik.reduce((a, b) => a + b, 0);
	let birikim = 0;
	return yollar.map((y, i) => {
		const bas = birikim / toplam;
		birikim += agirlik[i];
		return {...y, bas, son: birikim / toplam};
	});
};

const Kalem: React.FC<{x: number; y: number; opaklik: number}> = ({x, y, opaklik}) => (
	<g transform={`translate(${x} ${y}) rotate(28)`} opacity={opaklik}>
		<g transform="translate(6 4)" opacity={0.18}>
			<path d="M0 0 L9 -26 L9 -150 L-9 -150 L-9 -26 Z" fill="#000" />
		</g>
		<path d="M0 0 L9 -26 L-9 -26 Z" fill="#e9d9b8" stroke={MUREKKEP} strokeWidth={2} strokeLinejoin="round" />
		<path d="M0 0 L3 -9 L-3 -9 Z" fill={MUREKKEP} />
		<path d="M-9 -26 L9 -26 L9 -140 L-9 -140 Z" fill="#f6eed9" stroke={MUREKKEP} strokeWidth={2} />
		<path d="M-3 -28 L-3 -138 M3 -28 L3 -138" stroke={MUREKKEP} strokeWidth={1} opacity={0.5} />
		<path d="M-9 -140 L9 -140 L9 -158 Q0 -166 -9 -158 Z" fill="#d9b6a6" stroke={MUREKKEP} strokeWidth={2} />
	</g>
);

export const Cizim: React.FC<{id: SahneId; cizimKare: number}> = ({id, cizimKare}) => {
	const kare = useCurrentFrame();
	const yollar = useMemo(() => zamanla(VEKTOR[id]), [id]);
	const ilerleme = interpolate(kare, [0, cizimKare], [0, 1], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
		easing: Easing.inOut(Easing.quad),
	});
	const bitti = ilerleme >= 1;
	// Çizim bitince asıl görsel tam görünür (maskelenmemiş ton ve tarama dahil).
	const tamGorsel = interpolate(kare, [cizimKare - 4, cizimKare + 10], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

	let uc: [number, number] | null = null;
	const maskeYollari = bitti
		? null
		: yollar.map((y, i) => {
				const t = Math.min(Math.max((ilerleme - y.bas) / (y.son - y.bas), 0), 1);
				if (t <= 0) return null;
				if (t < 1) {
					const p = getPointAtLength(y.d, y.l * t)!;
					uc = [p.x, p.y];
				}
				return <path key={i} d={y.d} strokeDasharray={t < 1 ? `${y.l} ${y.l}` : undefined} strokeDashoffset={t < 1 ? y.l * (1 - t) : undefined} />;
			});
	// Etkin yol yoksa (başta ya da sonda) kalem ilk/son yolun ucunda bekler.
	const bekleme = ilerleme > 0 ? yollar[yollar.length - 1] : yollar[0];
	const beklemeNoktasi = getPointAtLength(bekleme.d, ilerleme > 0 ? bekleme.l : 0)!;
	const [kx, ky]: [number, number] = uc ?? [beklemeNoktasi.x, beklemeNoktasi.y];
	// Kalem çizim bitince sağ alta çekilir.
	const cekilme = interpolate(kare, [cizimKare, cizimKare + 12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad)});
	const giris = interpolate(kare, [0, 6], [0, 1], {extrapolateRight: 'clamp'});

	return (
		<g>
			<image href={staticFile(`kagit/${id}.jpg`)} width={EN} height={BOY} preserveAspectRatio="none" />
			{!bitti && (
				<>
					<defs>
						<mask id={`maske-${id}`} maskUnits="userSpaceOnUse" x={0} y={0} width={EN} height={BOY}>
							<g fill="none" stroke="#fff" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round">
								{maskeYollari}
							</g>
						</mask>
					</defs>
					<image href={staticFile(`gorsel/${id}.jpg`)} width={EN} height={BOY} preserveAspectRatio="none" mask={`url(#maske-${id})`} />
				</>
			)}
			<image href={staticFile(`gorsel/${id}.jpg`)} width={EN} height={BOY} preserveAspectRatio="none" opacity={tamGorsel} />
			{cekilme < 1 && <Kalem x={kx + cekilme * 500} y={ky + cekilme * 420} opaklik={giris * (1 - cekilme)} />}
		</g>
	);
};
