// Mürekkep çizgili, konuşan çöp adam. Ağız ses yüksekliğine göre açılır, kollar jest zaman çizelgesini izler.
import React from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {MUREKKEP, Nokta} from './ortak';

export type Jest = {bas: number; son: number; tip: 'goster' | 'omuz'; hedef?: Nokta};

type Props = {
	x: number; // ayakların ortası (görsel koordinatı)
	y: number;
	genlik: number[]; // kare başına 0..1 ses yüksekliği
	sesBaslangic: number; // sesin sahnede başladığı kare
	jestler: Jest[];
	olcek?: number;
};

const KOL_UST = 62;
const KOL_ALT = 58;
const BACAK = 72;

// Açı: 0 = aşağı, 90 = sağ, -90 = sol, 180 = yukarı.
const uzan = ([x, y]: Nokta, aci: number, boy: number): Nokta => [
	x + boy * Math.sin((aci * Math.PI) / 180),
	y + boy * Math.cos((aci * Math.PI) / 180),
];

const karistir = (a: number, b: number, w: number) => a + (b - a) * w;

// Belirli bir kareye kadar parça parça kendini çizer (pathLength=1 hilesi).
const cizgiStili = (t: number) => ({strokeDasharray: 1, strokeDashoffset: 1 - Math.min(Math.max(t, 0), 1)});

export const Cubuk: React.FC<Props> = ({x, y, genlik, sesBaslangic, jestler, olcek = 1.3}) => {
	const kare = useCurrentFrame();
	const g = genlik[kare - sesBaslangic] ?? 0;

	// Jest ağırlıkları: 7 karede yumuşak giriş/çıkış.
	const agirlik = (j: Jest) =>
		interpolate(kare, [j.bas, j.bas + 7, j.son - 7, j.son], [0, 1, 1, 0], {
			extrapolateLeft: 'clamp',
			extrapolateRight: 'clamp',
			easing: Easing.inOut(Easing.sin),
		});
	const goster = jestler.filter((j) => j.tip === 'goster').map((j) => ({j, w: agirlik(j)})).sort((a, b) => b.w - a.w)[0];
	const omuz = Math.max(0, ...jestler.filter((j) => j.tip === 'omuz').map(agirlik));

	const nefes = Math.sin(kare / 14) * 1.5;
	const sallanma = Math.sin(kare / 26) * 1.3 + g * 1.5;
	const kalca: Nokta = [0, -140];
	const omuzNoktasi: Nokta = [0, -255 + nefes - omuz * 8];
	const bas: Nokta = [0, -298 + nefes - omuz * 6];

	// Sağ kol: boşta → hedefi göster → omuz silk.
	let sagUst = 18 + g * 6;
	let sagAlt = -6 + g * 18;
	if (goster && goster.j.hedef) {
		const [hx, hy] = goster.j.hedef;
		const hedefAci = (Math.atan2((hx - x) / olcek - omuzNoktasi[0], (hy - y) / olcek - omuzNoktasi[1]) * 180) / Math.PI;
		sagUst = karistir(sagUst, hedefAci - 6, goster.w);
		sagAlt = karistir(sagAlt, 6, goster.w);
	}
	sagUst = karistir(sagUst, 40, omuz);
	sagAlt = karistir(sagAlt, 82, omuz);
	// Sol kol konuşurken sesle birlikte kalkıp iner.
	const solUst = karistir(-14 - g * 22, -40, omuz);
	const solAlt = karistir(4 - g * 34, -82, omuz);

	const sagDirsek = uzan(omuzNoktasi, sagUst, KOL_UST);
	const sagEl = uzan(sagDirsek, sagUst + sagAlt, KOL_ALT);
	const solDirsek = uzan(omuzNoktasi, solUst, KOL_UST);
	const solEl = uzan(solDirsek, solUst + solAlt, KOL_ALT);
	const sagDiz = uzan(kalca, 12, BACAK);
	const sagAyak = uzan(sagDiz, 6, BACAK);
	const solDiz = uzan(kalca, -12, BACAK);
	const solAyak = uzan(solDiz, -6, BACAK);

	// Göz kırpma: ~3 sn'de bir, 4 kare.
	const kirpma = (kare + 40) % 97 < 4 ? 0.15 : 1;
	const kafaEgim = omuz * -7 + Math.sin(kare / 19) * 2;
	const agizAcik = g > 0.1;

	// Kendini çizme sırası (kare): yer, gövde, kafa, kollar, bacaklar.
	const c = (bas0: number) => cizgiStili((kare - bas0) / 6);
	const yuzOpaklik = interpolate(kare, [14, 18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	const yol = (...n: Nokta[]) => 'M' + n.map((p) => p.join(' ')).join(' L');

	return (
		<g transform={`translate(${x} ${y}) scale(${olcek})`} filter="url(#titrek)">
			<path d="M -70 2 Q -20 -4 20 1 T 75 0" stroke={MUREKKEP} strokeWidth={3} fill="none" opacity={0.6} pathLength={1} style={c(0)} />
			<g transform={`rotate(${sallanma} 0 0)`} stroke={MUREKKEP} strokeWidth={6.5} strokeLinecap="round" strokeLinejoin="round" fill="none">
				<path d={yol(omuzNoktasi, kalca)} pathLength={1} style={c(2)} />
				<path d={yol(kalca, sagDiz, sagAyak, [sagAyak[0] + 14, sagAyak[1]])} pathLength={1} style={c(10)} />
				<path d={yol(kalca, solDiz, solAyak, [solAyak[0] - 14, solAyak[1]])} pathLength={1} style={c(10)} />
				<path d={yol(omuzNoktasi, sagDirsek, sagEl)} pathLength={1} style={c(7)} />
				<path d={yol(omuzNoktasi, solDirsek, solEl)} pathLength={1} style={c(7)} />
				<circle cx={sagEl[0]} cy={sagEl[1]} r={6} strokeWidth={4} pathLength={1} style={c(12)} />
				<circle cx={solEl[0]} cy={solEl[1]} r={6} strokeWidth={4} pathLength={1} style={c(12)} />
				<g transform={`rotate(${kafaEgim} ${bas[0]} ${bas[1] + 36})`}>
					<circle cx={bas[0]} cy={bas[1]} r={38} fill="#fbf6ea" pathLength={1} style={c(4)} />
					<path d={`M ${bas[0] - 14} ${bas[1] - 37} q 4 -14 12 -16 M ${bas[0]} ${bas[1] - 38} q 3 -15 13 -15 M ${bas[0] + 12} ${bas[1] - 35} q 6 -10 14 -9`} strokeWidth={4} pathLength={1} style={c(9)} />
					<g opacity={yuzOpaklik} stroke="none" fill={MUREKKEP}>
						<ellipse cx={bas[0] - 13} cy={bas[1] - 6} rx={4} ry={5 * kirpma} />
						<ellipse cx={bas[0] + 13} cy={bas[1] - 6} rx={4} ry={5 * kirpma} />
						<path d={`M ${bas[0] - 22} ${bas[1] - 19 - omuz * 4} l 13 ${-2 - omuz * 3} M ${bas[0] + 9} ${bas[1] - 21 - omuz * 4} l 13 ${2 - omuz * 3}`} stroke={MUREKKEP} strokeWidth={3} />
						{agizAcik ? (
							<ellipse cx={bas[0]} cy={bas[1] + 15} rx={7 + g * 3} ry={2 + g * 9} />
						) : (
							<path d={`M ${bas[0] - 10} ${bas[1] + 13} Q ${bas[0]} ${bas[1] + 19} ${bas[0] + 10} ${bas[1] + 13}`} stroke={MUREKKEP} strokeWidth={3.5} fill="none" />
						)}
					</g>
				</g>
			</g>
		</g>
	);
};
