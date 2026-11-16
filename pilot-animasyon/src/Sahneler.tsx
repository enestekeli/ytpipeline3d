import React from 'react';
import {AbsoluteFill, Easing, Html5Audio, interpolate, random, Sequence, Series, staticFile, useCurrentFrame} from 'remotion';
import {Cizim} from './Cizim';
import {Cubuk} from './Cubuk';
import {BuharAkisi, Halka, IsiDalgasi, Ok, Soru, Tik, Yazi} from './Notlar';
import {BOY, EN, kelimeKaresi, Nokta, ONCE, SahneId, sahneKareSayisi, saniye} from './ortak';
import genlik from './genlik.json';

const KAGIT = '#f7efdc';

type SahneProps = {
	id: SahneId;
	cizimSn: number;
	odak: Nokta; // çizim bittikten sonra kameranın yaklaştığı nokta
	yakinlik: number;
	sarsinti?: number[]; // kamera sarsıntısının başladığı kareler
	children?: React.ReactNode;
};

const Sahne: React.FC<SahneProps> = ({id, cizimSn, odak, yakinlik, sarsinti = [], children}) => {
	const kare = useCurrentFrame();
	const toplam = sahneKareSayisi(id);
	const cizimKare = saniye(ONCE + cizimSn);
	const olcek = interpolate(kare, [cizimKare, toplam], [1, yakinlik], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
		easing: Easing.inOut(Easing.sin),
	});
	let dx = 0;
	let dy = 0;
	for (const s of sarsinti) {
		const gecen = kare - s;
		if (gecen >= 0 && gecen < 10) {
			const genislik = (1 - gecen / 10) * 9;
			dx += (random(`sx-${id}-${kare}`) - 0.5) * 2 * genislik;
			dy += (random(`sy-${id}-${kare}`) - 0.5) * 2 * genislik;
		}
	}
	// Sahne sonunda çizim silinir gibi solar, sıradaki sahne boş kâğıttan başlar.
	const solma = interpolate(kare, [toplam - 8, toplam], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

	return (
		<AbsoluteFill style={{backgroundColor: KAGIT}}>
			<Sequence from={saniye(ONCE)} layout="none">
				<Html5Audio src={staticFile(`ses/${id}.mp3`)} />
			</Sequence>
			<Sequence durationInFrames={cizimKare} layout="none">
				<Html5Audio src={staticFile('sfx/kalem.wav')} volume={0.18} />
			</Sequence>
			<AbsoluteFill
				style={{
					opacity: solma,
					transform: `translate(${dx}px, ${dy}px) scale(${olcek})`,
					transformOrigin: `${(odak[0] / EN) * 100}% ${(odak[1] / BOY) * 100}%`,
				}}
			>
				<svg viewBox={`0 0 ${EN} ${BOY}`} width={1920} height={1080} preserveAspectRatio="xMidYMid slice">
					<defs>
						<filter id="titrek" x="-10%" y="-10%" width="120%" height="120%">
							<feTurbulence type="fractalNoise" baseFrequency={0.035} numOctaves={2} seed={Math.floor(kare / 4)} result="gurultu" />
							<feDisplacementMap in="SourceGraphic" in2="gurultu" scale={2.6} xChannelSelector="R" yChannelSelector="G" />
						</filter>
					</defs>
					<Cizim id={id} cizimKare={cizimKare} />
					<g filter="url(#titrek)">{children}</g>
				</svg>
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

const sesBaslangic = saniye(ONCE);

const Sahne1: React.FC = () => {
	const tik = kelimeKaresi('s1', 'tık');
	const nasil = kelimeKaresi('s1', 'Nasıl');
	return (
		<Sahne id="s1" cizimSn={2.4} odak={[760, 400]} yakinlik={1.06} sarsinti={[tik]}>
			<Cubuk
				x={290}
				y={665}
				genlik={genlik.s1}
				sesBaslangic={sesBaslangic}
				jestler={[
					{bas: saniye(1.3), son: kelimeKaresi('s1', 'Ama') - 4, tip: 'goster', hedef: [950, 360]},
					{bas: kelimeKaresi('s1', 'tam'), son: nasil - 6, tip: 'goster', hedef: [1045, 455]},
					{bas: nasil, son: sahneKareSayisi('s1') + 10, tip: 'omuz'},
				]}
			/>
			<Tik x={760} y={350} bas={tik} />
			<Soru x={335} y={205} bas={nasil + 6} />
		</Sahne>
	);
};

const Sahne2: React.FC = () => {
	const cizimSonu = saniye(ONCE + 2.8);
	return (
		<Sahne id="s2" cizimSn={2.8} odak={[930, 380]} yakinlik={1.12}>
			<Yazi x={1050} y={240} metin="buhar kanalı" bas={cizimSonu + 2} />
			<Ok d="M 1045 262 Q 1005 268 982 300" bas={cizimSonu + 14} />
			<BuharAkisi
				d="M 748 98 C 752 120 760 135 800 142 C 850 150 905 165 935 210 C 960 250 968 300 968 360 C 968 420 960 460 935 488 C 905 515 868 530 852 560 C 846 575 846 590 842 600"
				bas={kelimeKaresi('s2', 'Kaynayan')}
			/>
		</Sahne>
	);
};

const Sahne3: React.FC = () => {
	const cizimSonu = saniye(ONCE + 2.2);
	const iki = kelimeKaresi('s3', 'iki');
	return (
		<Sahne id="s3" cizimSn={2.2} odak={[600, 450]} yakinlik={1.12}>
			<Yazi x={1010} y={250} metin="≈ bozuk para" bas={cizimSonu} />
			<Ok d="M 1030 270 Q 985 300 940 338" bas={cizimSonu + 12} />
			<Halka cx={470} cy={492} rx={118} ry={46} aci={10} bas={kelimeKaresi('s3', 'yapışık')} />
			<Yazi x={110} y={655} metin="iki farklı metal" bas={iki - 4} />
			<Ok d="M 300 615 Q 345 570 395 535" bas={iki + 10} />
		</Sahne>
	);
};

const Sahne4: React.FC = () => {
	const tik = kelimeKaresi('s4', 'tık');
	const disk = kelimeKaresi('s4', 'Disk');
	return (
		<Sahne id="s4" cizimSn={2.6} odak={[800, 360]} yakinlik={1.08} sarsinti={[tik]}>
			<IsiDalgasi bolge={[[110, 520], [430, 470]]} bas={saniye(ONCE + 0.3)} son={disk + 6} />
			<Ok d="M 760 470 Q 772 380 760 285" bas={disk - 2} sure={10} />
			<Tik x={1250} y={215} bas={tik} />
			<Yazi x={1150} y={95} metin="KAPALI" bas={kelimeKaresi('s4', 'şalteri')} boyut={40} />
		</Sahne>
	);
};

const Sahne5: React.FC = () => {
	const degilMi = kelimeKaresi('s5', 'değil', 1);
	return (
		<Sahne id="s5" cizimSn={2.2} odak={[700, 420]} yakinlik={1.05}>
			<Cubuk
				x={290}
				y={670}
				genlik={genlik.s5}
				sesBaslangic={sesBaslangic}
				jestler={[
					{bas: kelimeKaresi('s5', 'suyu'), son: kelimeKaresi('s5', 'Hiç') - 4, tip: 'goster', hedef: [895, 470]},
					{bas: degilMi - 4, son: sahneKareSayisi('s5') + 10, tip: 'omuz'},
				]}
			/>
			<Yazi x={890} y={120} metin="buhar!" bas={kelimeKaresi('s5', 'buharı')} />
			<Ok d="M 1000 112 Q 1030 108 1040 130" bas={kelimeKaresi('s5', 'buharı') + 12} />
			<Soru x={335} y={210} bas={degilMi + 4} />
		</Sahne>
	);
};

const SAHNELER: [SahneId, React.FC][] = [
	['s1', Sahne1],
	['s2', Sahne2],
	['s3', Sahne3],
	['s4', Sahne4],
	['s5', Sahne5],
];

export const toplamKare = SAHNELER.reduce((a, [id]) => a + sahneKareSayisi(id), 0);

export const Pilot: React.FC = () => (
	<AbsoluteFill style={{backgroundColor: KAGIT}}>
		<Series>
			{SAHNELER.map(([id, Bilesen]) => (
				<Series.Sequence key={id} durationInFrames={sahneKareSayisi(id)}>
					<Bilesen />
				</Series.Sequence>
			))}
		</Series>
	</AbsoluteFill>
);
