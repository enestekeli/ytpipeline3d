import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {BOY, EN, KEHRIBAR, YAZI_ETIKET, YAZI_METIN, dalgaYolu, rnd, sinirla} from './ortak';
import {Bolum, cumleKaresi, cumleSonu} from './zaman';

// Sahneler kodla çizilir (yapay zekâ görseli yok); her biri 1920x1080 SVG.
// Hareketler cümle zamanlarına bağlı: cumleKaresi(b, i) = i. cümlenin başladığı kare.

const Svg: React.FC<{children: React.ReactNode}> = ({children}) => (
	<svg width={EN} height={BOY} viewBox={`0 0 ${EN} ${BOY}`} style={{position: 'absolute'}}>
		{children}
	</svg>
);

const gecis = (kare: number, bas: number, sure: number, a = 0, b = 1) => interpolate(kare, [bas, bas + sure], [a, b], {...sinirla, easing: (x) => x * x * (3 - 2 * x)});

// Hex rengi koyulaştırır/açar (f < 1 koyu, f > 1 açık).
const ton = (hex: string, f: number) => {
	const n = parseInt(hex.slice(1), 16);
	const k = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
	return `rgb(${k(n >> 16)},${k((n >> 8) & 255)},${k(n & 255)})`;
};

// Suya düşen yansıma: yatay, titreyen kısa çizgiler.
const Yansima: React.FC<{x: number; y: number; genislik: number; boy: number; renk: string; opaklik: number}> = ({x, y, genislik, boy, renk, opaklik}) => {
	const kare = useCurrentFrame();
	return (
		<g opacity={opaklik}>
			{Array.from({length: Math.floor(boy / 14)}, (_, i) => {
				const g = genislik * (0.6 + 0.4 * Math.sin(i * 1.7 + kare / 7));
				return <rect key={i} x={x - g / 2 + Math.sin(kare / 9 + i) * 6} y={y + i * 14} width={g} height={6} rx={3} fill={renk} opacity={1 - i / (boy / 14)} />;
			})}
		</g>
	);
};

const Minare: React.FC<{cx: number; taban: number}> = ({cx, taban}) => (
	<g>
		<rect x={cx - 24} y={370} width={48} height={taban - 370} fill="#d9c6a5" />
		<rect x={cx + 4} y={370} width={20} height={taban - 370} fill="#b9a583" />
		{Array.from({length: 9}, (_, i) => (
			<line key={i} x1={cx - 24} x2={cx + 24} y1={400 + i * 30} y2={400 + i * 30} stroke="#a8946f" strokeWidth={2} opacity={0.6} />
		))}
		<polygon points={`${cx - 26},370 ${cx + 26},370 ${cx + 40},352 ${cx - 40},352`} fill="#c8b38f" />
		<rect x={cx - 42} y={338} width={84} height={14} fill="#e2d1b0" />
		{Array.from({length: 7}, (_, i) => (
			<rect key={i} x={cx - 38 + i * 12.5} y={322} width={3} height={16} fill="#e2d1b0" />
		))}
		<rect x={cx - 42} y={318} width={84} height={5} fill="#e2d1b0" />
		<rect x={cx - 18} y={250} width={36} height={70} fill="#d9c6a5" />
		<rect x={cx + 2} y={250} width={16} height={70} fill="#b9a583" />
		<polygon points={`${cx - 22},252 ${cx},150 ${cx + 22},252`} fill="#7c838f" />
		<polygon points={`${cx},150 ${cx + 22},252 ${cx + 4},252`} fill="#5f6672" />
		<line x1={cx} x2={cx} y1={150} y2={122} stroke="#d9b45a" strokeWidth={4} />
		<circle cx={cx} cy={112} r={11} fill="#d9b45a" />
		<circle cx={cx + 5} cy={109} r={9} fill="#6a5a7a" />
	</g>
);

// Halfeti: Fırat'ın ortasında yükselen minare. koyKaresi verilirse o karede su altındaki köy belirir.
export const Halfeti: React.FC<{koyKaresi?: number; tekneHizi?: number}> = ({koyKaresi, tekneHizi = 0.35}) => {
	const kare = useCurrentFrame();
	const su = 640;
	const koy = koyKaresi === undefined ? 0 : gecis(kare, koyKaresi, 45, 0, 0.5);
	const tekneX = 1250 + kare * tekneHizi;
	return (
		<Svg>
			<defs>
				<linearGradient id="hGok" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#1e2c50" />
					<stop offset="0.55" stopColor="#8a5a7a" />
					<stop offset="1" stopColor="#f0a868" />
				</linearGradient>
				<linearGradient id="hSu" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#5b6b86" />
					<stop offset="0.3" stopColor="#2f4a66" />
					<stop offset="1" stopColor="#0c1c2b" />
				</linearGradient>
			</defs>
			<rect width={EN} height={su} fill="url(#hGok)" />
			<circle cx={1330} cy={575} r={170} fill="#ffcf8a" opacity={0.22} />
			<circle cx={1330} cy={575} r={62} fill="#ffe1ad" />
			<path d="M0,590 C200,540 380,560 560,585 C760,520 980,540 1180,575 C1400,530 1660,545 1920,585 L1920,640 L0,640 Z" fill="#5b3f58" />
			<path d="M0,500 C150,520 330,560 560,640 L0,640 Z" fill="#3a2a3d" />
			<path d="M1080,640 C1300,600 1600,520 1920,470 L1920,640 Z" fill="#3f2e3a" />
			{Array.from({length: 15}, (_, i) => {
				const x = 1160 + i * 52 + rnd(i) * 20;
				const egim = 640 - (x - 1080) * 0.205;
				const h = 28 + rnd(i + 9) * 26;
				return (
					<g key={i}>
						<rect x={x} y={egim - h + 4} width={40} height={h} fill={ton('#c7a983', 0.75 + rnd(i + 3) * 0.3)} />
						<rect x={x + 8} y={egim - h + 12} width={8} height={9} fill="#3a2a2a" />
						{rnd(i + 5) > 0.5 && <rect x={x + 22} y={egim - h + 12} width={8} height={9} fill={rnd(i + 2) > 0.6 ? '#ffd08a' : '#3a2a2a'} />}
					</g>
				);
			})}
			<rect y={su} width={EN} height={BOY - su} fill="url(#hSu)" />
			<Yansima x={1330} y={su + 6} genislik={150} boy={380} renk="#ffc98a" opaklik={0.45} />
			<g opacity={koy}>
				<rect x={700} y={760} width={170} height={110} fill="#7fa2b5" />
				<path d="M712,760 A72,60 0 0 1 858,760 Z" fill="#7fa2b5" />
				{[440, 560, 930, 1050].map((x, i) => (
					<g key={x}>
						<rect x={x} y={800 + (i % 2) * 30} width={90} height={70} fill="#6d8fa3" />
						<polygon points={`${x - 6},${800 + (i % 2) * 30} ${x + 45},${770 + (i % 2) * 30} ${x + 96},${800 + (i % 2) * 30}`} fill="#6d8fa3" />
					</g>
				))}
			</g>
			<Minare cx={785} taban={su + 4} />
			<Yansima x={785} y={su + 8} genislik={46} boy={300} renk="#d9c6a5" opaklik={0.3} />
			{Array.from({length: 26}, (_, i) => (
				<rect key={i} x={((rnd(i) * EN + kare * (0.4 + rnd(i + 1))) % (EN + 200)) - 100} y={su + 20 + rnd(i + 40) * 400} width={60 + rnd(i + 2) * 120} height={3} rx={2} fill="#c9d6e6" opacity={0.12} />
			))}
			<g transform={`translate(${tekneX} ${su + 62 + Math.sin(kare / 14) * 4})`}>
				<path d="M-70,0 L70,0 L52,24 L-58,24 Z" fill="#2a1f22" />
				<rect x={-20} y={-26} width={44} height={26} fill="#3a2d30" />
				<rect x={-12} y={-20} width={10} height={9} fill="#ffd08a" />
			</g>
		</Svg>
	);
};

// Atlantis: Platon'un anlattığı iç içe halkalar, yukarıdan; batış cümlesinde su basar.
export const Atlantis: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const cx = 1180;
	const cy = 560;
	const batis = cumleKaresi(b, 3);
	const su = gecis(kare, batis, 70, 0, 0.78);
	const halkalar = [
		{r: 405, renk: '#2a7fa8'},
		{r: 315, renk: '#c9b48a'},
		{r: 225, renk: '#2a7fa8'},
		{r: 165, renk: '#d2bf95'},
		{r: 105, renk: '#2a7fa8'},
		{r: 75, renk: '#e0cfa6'},
	];
	return (
		<Svg>
			<rect width={EN} height={BOY} fill="#14557a" />
			{Array.from({length: 40}, (_, i) => (
				<path key={i} d={`M${rnd(i) * EN},${rnd(i + 5) * BOY} q30,-10 60,0 t60,0`} stroke="#5fa8c9" strokeWidth={3} fill="none" opacity={0.25} transform={`translate(${Math.sin(kare / 30 + i) * 10} 0)`} />
			))}
			<g transform={`rotate(${kare * 0.025} ${cx} ${cy})`}>
				<circle cx={cx} cy={cy} r={470} fill="#b9a77a" />
				{Array.from({length: 60}, (_, i) => {
					const a = (i / 60) * Math.PI * 2;
					const r = 430 + rnd(i) * 30;
					return <rect key={i} x={cx + Math.cos(a) * r - 7} y={cy + Math.sin(a) * r - 7} width={14} height={14} fill="#8f7c55" transform={`rotate(${(a * 180) / Math.PI} ${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r})`} />;
				})}
				{halkalar.map((h) => (
					<circle key={h.r} cx={cx} cy={cy} r={h.r} fill={h.renk} />
				))}
				{Array.from({length: 120}, (_, i) => {
					const halka = i < 70 ? [235, 305] : [115, 155];
					const a = rnd(i) * Math.PI * 2;
					const r = halka[0] + rnd(i + 11) * (halka[1] - halka[0]);
					return <rect key={i} x={cx + Math.cos(a) * r - 6} y={cy + Math.sin(a) * r - 6} width={12} height={12} fill={rnd(i + 3) > 0.5 ? '#f3ead6' : '#b06a4a'} />;
				})}
				<rect x={cx} y={cy - 12} width={530} height={24} fill="#2a7fa8" />
				<rect x={cx - 34} y={cy - 22} width={68} height={44} fill="#f6f0e2" />
				{Array.from({length: 6}, (_, i) => (
					<rect key={i} x={cx - 30 + i * 12} y={cy - 20} width={5} height={40} fill="#cbbf9f" />
				))}
				<polygon points={`${cx - 40},${cy - 22} ${cx},${cy - 40} ${cx + 40},${cy - 22}`} fill="#d9b45a" />
			</g>
			<circle cx={cx} cy={cy} r={520} fill="#0e4a6c" opacity={su} />
			{[0, 1, 2].map((i) => {
				const t = (kare - batis - i * 25) / 90;
				if (t < 0 || t > 1) return null;
				return <circle key={i} cx={cx} cy={cy} r={80 + t * 600} fill="none" stroke="#bfe9ff" strokeWidth={6} opacity={(1 - t) * 0.6} />;
			})}
			<text x={1790} y={1050} textAnchor="end" fill="white" opacity={0.6} fontFamily={YAZI_METIN} fontSize={24}>Temsilî çizim, Platon'un tarifine göre</text>
		</Svg>
	);
};

// Zeugma: kazıyla ortaya çıkan mozaik (temsilî), sonra baraj suyu.
export const Zeugma: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const sutun = 30;
	const satir = 32;
	const boyut = 26;
	const x0 = 790;
	const y0 = 124;
	const acilma = interpolate(kare, [10, cumleKaresi(b, 3)], [0, 1.25], sinirla);
	const tehdit = gecis(kare, cumleKaresi(b, 2), 60, 0, 1);
	const baskin = gecis(kare, cumleKaresi(b, 5), 90, 0, 1);
	const suY = 1080 - tehdit * 90 - baskin * 420;
	const renk = (c: number, r: number) => {
		const u = (c + 0.5) / sutun;
		const v = (r + 0.5) / satir;
		if (c < 2 || c >= sutun - 2 || r < 2 || r >= satir - 2) return (c + r) % 4 < 2 ? '#8c3b2a' : '#d9a441';
		if (c === 2 || c === sutun - 3 || r === 2 || r === satir - 3) return '#2b2b2b';
		const yuz = ((u - 0.5) / 0.2) ** 2 + ((v - 0.47) / 0.25) ** 2;
		const sac = ((u - 0.5) / 0.29) ** 2 + ((v - 0.42) / 0.33) ** 2;
		const goz = (gx: number) => ((u - gx) / 0.045) ** 2 + ((v - 0.44) / 0.022) ** 2 < 1;
		if (goz(0.42) || goz(0.58)) return '#1a1410';
		if (Math.abs(v - 0.405) < 0.012 && (Math.abs(u - 0.42) < 0.05 || Math.abs(u - 0.58) < 0.05)) return '#3b2418';
		if (((u - 0.5) / 0.06) ** 2 + ((v - 0.62) / 0.02) ** 2 < 1) return '#a3473a';
		if (Math.abs(u - 0.5) < 0.015 && v > 0.47 && v < 0.56) return '#b07a55';
		if (yuz < 1) return yuz > 0.7 ? '#c48a62' : '#d9a37a';
		if (sac < 1 && v < 0.7) return '#3b2418';
		if (Math.abs(u - 0.5) < 0.06 && v >= 0.7 && v < 0.82) return '#d9a37a';
		if (v >= 0.8) return '#6d7f5a';
		return '#e8dcc0';
	};
	return (
		<Svg>
			<rect width={EN} height={BOY} fill="#6b5640" />
			{Array.from({length: 220}, (_, i) => (
				<circle key={i} cx={rnd(i) * EN} cy={rnd(i + 7) * BOY} r={2 + rnd(i + 3) * 5} fill={rnd(i + 9) > 0.5 ? '#7d6650' : '#5a4735'} />
			))}
			<rect x={x0 - 10} y={y0 - 10} width={sutun * boyut + 20} height={satir * boyut + 20} fill="#cfc6b4" opacity={0.3 + 0.7 * Math.min(1, acilma)} />
			{Array.from({length: sutun * satir}, (_, i) => {
				const c = i % sutun;
				const r = Math.floor(i / sutun);
				const uzaklik = Math.hypot((c - sutun / 2) / sutun, (r - satir / 2) / satir) / 0.71;
				const gorunur = interpolate(acilma - uzaklik + rnd(i) * 0.12, [0, 0.12], [0, 1], sinirla);
				if (gorunur <= 0) return null;
				return (
					<rect key={i} x={x0 + c * boyut + (rnd(i + 1) - 0.5) * 2.4} y={y0 + r * boyut + (rnd(i + 2) - 0.5) * 2.4} width={boyut - 3} height={boyut - 3} rx={3}
						fill={ton(renk(c, r).startsWith('#') ? renk(c, r) : '#e8dcc0', 0.9 + rnd(i + 4) * 0.2)} opacity={gorunur} />
				);
			})}
			<path d={dalgaYolu(suY, 9, 300, kare / 10)} fill="#2f7fa3" opacity={0.62} />
			<path d={dalgaYolu(suY + 6, 5, 180, -kare / 8)} fill="#bfe9ff" opacity={0.12} />
			<text x={x0 + sutun * boyut} y={y0 + satir * boyut + 46} textAnchor="end" fill="white" opacity={0.6} fontFamily={YAZI_METIN} fontSize={24}>Temsilî çizim</text>
		</Svg>
	);
};

const Turbe: React.FC = () => (
	<g>
		<rect x={-62} y={-20} width={124} height={20} fill="#b58a5e" />
		<rect x={-52} y={-150} width={104} height={130} fill="#c08a5a" />
		<rect x={-52} y={-118} width={104} height={20} fill="#2f8f9d" />
		{Array.from({length: 7}, (_, i) => (
			<polygon key={i} points={`${-52 + i * 15},-98 ${-44 + i * 15},-110 ${-37 + i * 15},-98`} fill="#7fd0d9" />
		))}
		<rect x={-14} y={-70} width={28} height={50} rx={14} fill="#5a3a24" />
		<path d="M-56,-150 C-56,-215 56,-215 56,-150 Z" fill="#a8744a" />
		<path d="M0,-200 C30,-196 52,-178 56,-150 L20,-150 Z" fill="#8f603a" />
	</g>
);

// Hasankeyf: Dicle yükselir, köprü ayakları suya girer; Zeynel Bey Türbesi taşınır.
export const Hasankeyf: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const suY = interpolate(kare, [cumleKaresi(b, 2), cumleSonu(b, 2) + 30], [880, 610], {...sinirla, easing: (x) => x * x * (3 - 2 * x)});
	const tasima = interpolate(kare, [cumleKaresi(b, 4), cumleSonu(b, 4)], [0, 1], {...sinirla, easing: (x) => x * x * (3 - 2 * x)});
	const turbeX = 1450 + tasima * 210;
	return (
		<Svg>
			<defs>
				<linearGradient id="hkGok" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#8fc0dd" />
					<stop offset="1" stopColor="#f1e3c6" />
				</linearGradient>
				<linearGradient id="hkSu" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#4c8fa6" />
					<stop offset="1" stopColor="#173d50" />
				</linearGradient>
			</defs>
			<rect width={EN} height={BOY} fill="url(#hkGok)" />
			<path d="M500,560 C700,470 900,500 1100,520 C1300,480 1600,470 1920,500 L1920,700 L500,700 Z" fill="#c9b08a" opacity={0.6} />
			<rect x={400} y={640} width={1100} height={440} fill="#9c7f5a" />
			<path d="M400,700 C700,690 1000,720 1500,690 L1500,1080 L400,1080 Z" fill="#8a6e4c" />
			{[800, 1020, 1240].map((x, i) => (
				<g key={x}>
					<rect x={x - 45} y={520 + i * 12} width={90} height={500} fill="#c9a77c" />
					<rect x={x + 5} y={520 + i * 12} width={40} height={500} fill="#ad8a60" />
					{Array.from({length: 12}, (_, j) => (
						<line key={j} x1={x - 45} x2={x + 45} y1={560 + i * 12 + j * 40} y2={560 + i * 12 + j * 40} stroke="#8f6f4a" strokeWidth={3} />
					))}
					<path d={`M${x + 45},${520 + i * 12} Q${x + 85},${478 + i * 12} ${x + 118},${470 + i * 12} L${x + 118},${505 + i * 12} Q${x + 85},${510 + i * 12} ${x + 45},${565 + i * 12} Z`} fill="#c9a77c" />
				</g>
			))}
			<path d={dalgaYolu(suY, 6, 220, kare / 11, BOY, 420, 1500)} fill="url(#hkSu)" opacity={0.92} />
			<path d={dalgaYolu(suY + 4, 3, 140, -kare / 9, suY + 30, 420, 1500)} fill="#d8f1ff" opacity={0.18} />
			<path d="M0,1080 L0,250 L120,240 L180,265 L300,250 L420,280 L560,330 L640,520 L700,1080 Z" fill="#c4a173" />
			<path d="M0,250 L120,240 L180,265 L300,250 L420,280 L560,330 L640,520 L700,1080 L560,1080 L520,600 L420,420 Z" fill="#a8845a" />
			{Array.from({length: 18}, (_, i) => {
				const x = 40 + (i % 6) * 85 + (Math.floor(i / 6) % 2) * 30;
				const y = 360 + Math.floor(i / 6) * 120;
				return <path key={i} d={`M${x},${y + 50} L${x},${y + 18} A18,18 0 0 1 ${x + 36},${y + 18} L${x + 36},${y + 50} Z`} fill="#4a3424" />;
			})}
			{Array.from({length: 9}, (_, i) => (
				<rect key={i} x={30 + i * 50} y={i % 2 ? 216 : 206} width={34} height={i % 2 ? 34 : 44} fill="#b8946a" />
			))}
			<path d="M1330,1080 L1330,640 C1450,610 1650,590 1920,575 L1920,1080 Z" fill="#b89568" />
			<g transform={`translate(${turbeX} ${612 - (turbeX - 1330) * 0.07})`}>
				<Turbe />
				<rect x={-150} y={0} width={300} height={22} fill="#e2b02a" opacity={tasima > 0 || kare >= cumleKaresi(b, 4) - 20 ? 1 : 0} />
				{Array.from({length: 10}, (_, i) => (
					<circle key={i} cx={-135 + i * 30} cy={30} r={11} fill="#222" opacity={kare >= cumleKaresi(b, 4) - 20 ? 1 : 0} />
				))}
			</g>
		</Svg>
	);
};

// Kekova: su üstünde ada, su altında batık yerleşim; kıyıda yarı batık Likya lahdi.
export const Kekova: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const yuzey = 430;
	const yaklas = gecis(kare, cumleKaresi(b, 2), 70);
	const uzaklas = gecis(kare, cumleKaresi(b, 3), 60);
	const olcek = 1 + 0.35 * yaklas * (1 - uzaklas);
	const yasak = gecis(kare, cumleKaresi(b, 3), 20);
	const tekne = gecis(kare, cumleKaresi(b, 4) - 20, 30);
	return (
		<Svg>
			<defs>
				<linearGradient id="kGok" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#9fd6ef" />
					<stop offset="1" stopColor="#eaf6fb" />
				</linearGradient>
				<linearGradient id="kSu" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#3cc3d2" />
					<stop offset="0.5" stopColor="#127286" />
					<stop offset="1" stopColor="#063447" />
				</linearGradient>
			</defs>
			<g transform={`translate(${1500 * (1 - olcek)} ${430 * (1 - olcek)}) scale(${olcek})`}>
				<rect width={EN} height={yuzey} fill="url(#kGok)" />
				<path d="M0,430 C150,350 330,300 520,330 C700,250 860,280 980,360 C1060,400 1120,420 1180,430 Z" fill="#8a8a5a" />
				<path d="M560,320 L600,290 L640,300 L660,270 L700,282 L700,330 L560,340 Z" fill="#a89a74" />
				<path d="M1250,430 C1400,390 1600,380 1920,360 L1920,430 Z" fill="#7f8350" />
				<rect y={yuzey} width={EN} height={BOY - yuzey} fill="url(#kSu)" />
				{Array.from({length: 14}, (_, i) => (
					<path key={i} d={`M${-100 + i * 150 + Math.sin(kare / 25 + i) * 30},${yuzey + 40} q40,${60 + rnd(i) * 40} 10,${140 + rnd(i + 1) * 60} t20,120`} stroke="#bff6ff" strokeWidth={4} fill="none" opacity={0.18} />
				))}
				<path d="M0,1080 L0,820 C300,790 600,760 900,770 C1200,780 1500,740 1920,700 L1920,1080 Z" fill="#c9b78a" opacity={0.85} />
				{[
					[180, 700, 260, 120],
					[520, 660, 200, 110],
					[860, 690, 240, 90],
				].map(([x, y, g, h], i) => (
					<g key={i}>
						<rect x={x} y={y} width={g} height={h} fill="none" stroke="#e6dcc0" strokeWidth={14} opacity={0.75} />
						{Array.from({length: Math.floor(g / 40)}, (_, j) => (
							<line key={j} x1={x + j * 40} x2={x + j * 40} y1={y - 7} y2={y + 7} stroke="#a89a74" strokeWidth={3} />
						))}
					</g>
				))}
				{Array.from({length: 6}, (_, i) => (
					<rect key={i} x={1120 + i * 34} y={640 + i * 22} width={150 - i * 10} height={22} fill="#e0d4b4" opacity={0.75} />
				))}
				<g transform="translate(1500 300)">
					<rect x={-90} y={60} width={180} height={110} fill="#d6c9a6" />
					<rect x={-80} y={20} width={160} height={50} fill="#e2d6b4" />
					<path d="M-92,22 L-86,0 C-70,-40 -30,-62 0,-92 C30,-62 70,-40 86,0 L92,22 Z" fill="#cdbf98" />
					<path d="M0,-92 C30,-62 70,-40 86,0 L92,22 L14,22 Z" fill="#b5a77f" />
					<rect x={-6} y={-100} width={12} height={30} fill="#bfb28c" />
					<rect x={-70} y={86} width={140} height={14} fill="#bfb28c" />
				</g>
				<rect y={yuzey} width={EN} height={BOY - yuzey} fill="#3cc3d2" opacity={0.18} />
				<path d={dalgaYolu(yuzey, 4, 200, kare / 10, yuzey + 14)} fill="#e9fbff" opacity={0.6} />
				{Array.from({length: 7}, (_, i) => {
					const yon = i % 2 ? 1 : -1;
					const x = ((rnd(i) * EN + yon * kare * (1 + rnd(i + 1))) % EN + EN) % EN;
					const y = 520 + rnd(i + 2) * 260;
					return (
						<g key={i} transform={`translate(${x} ${y}) scale(${yon} 1)`}>
							<ellipse rx={18} ry={7} fill="#f2c94c" opacity={0.8} />
							<polygon points="-16,0 -28,-8 -28,8" fill="#f2c94c" opacity={0.8} />
						</g>
					);
				})}
			</g>
			<g opacity={tekne} transform={`translate(${700 + (kare - cumleKaresi(b, 4)) * 0.8} ${yuzey - 8})`}>
				<path d="M-140,0 L140,0 L110,34 L-120,34 Z" fill="#f4f1ea" />
				<rect x={-100} y={-40} width={170} height={40} fill="#3d6f8a" />
				{[-80, -45, -10, 25].map((x) => (
					<circle key={x} cx={x} cy={-20} r={9} fill="#2a2a2a" />
				))}
			</g>
			<g opacity={yasak} transform="translate(1720 170)">
				<circle r={78} fill="white" stroke="#c62828" strokeWidth={14} />
				<circle cx={-18} cy={-22} r={12} fill="#1b1b1b" />
				<path d="M-48,8 Q-20,-14 10,0 T52,6" stroke="#1b1b1b" strokeWidth={12} fill="none" strokeLinecap="round" />
				<path d="M-50,32 q12,-10 25,0 t25,0 t25,0 t25,0" stroke="#1b6fd0" strokeWidth={7} fill="none" />
				<line x1={-55} y1={55} x2={55} y2={-55} stroke="#c62828" strokeWidth={14} />
			</g>
		</Svg>
	);
};

// Rungholt: fırtına kasabayı yutar; sonra çamur düzlüğünde kilise temelinin izi.
export const Rungholt: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const sakin = gecis(kare, cumleKaresi(b, 4) - 15, 35);
	const dalga = interpolate(kare, [cumleKaresi(b, 1), cumleSonu(b, 1)], [790, 560], sinirla);
	const simsek = kare % 97 < 3 || kare % 151 < 2 ? 0.45 : 0;
	const cizgi = interpolate(kare, [cumleKaresi(b, 4) + 20, cumleKaresi(b, 4) + 110], [1, 0], sinirla);
	return (
		<Svg>
			<g opacity={1 - sakin}>
				<rect width={EN} height={BOY} fill="#232a31" />
				{Array.from({length: 9}, (_, i) => (
					<ellipse key={i} cx={((rnd(i) * 2400 + kare * 1.6) % 2400) - 240} cy={90 + rnd(i + 3) * 260} rx={260 + rnd(i + 5) * 200} ry={70 + rnd(i + 6) * 50} fill="#151a1f" opacity={0.75} />
				))}
				<rect y={640} width={EN} height={440} fill="#3a3f33" />
				{Array.from({length: 9}, (_, i) => {
					const x = 520 + i * 110;
					return (
						<g key={i}>
							<rect x={x} y={590} width={80} height={50} fill="#1c1f22" />
							<polygon points={`${x - 6},590 ${x + 40},555 ${x + 86},590`} fill="#1c1f22" />
						</g>
					);
				})}
				<rect x={960} y={430} width={70} height={210} fill="#15181b" />
				<polygon points="950,432 995,330 1040,432" fill="#15181b" />
				<rect x={1030} y={540} width={190} height={100} fill="#15181b" />
				<path d={dalgaYolu(dalga + 60, 26, 340, kare / 5)} fill="#24414f" />
				<path d={dalgaYolu(dalga + 20, 34, 420, -kare / 4)} fill="#2d5466" opacity={0.85} />
				<path d={dalgaYolu(dalga, 22, 260, kare / 3.5)} fill="#5f8a99" opacity={0.35} />
				<rect width={EN} height={BOY} fill="white" opacity={simsek} />
			</g>
			<g opacity={sakin}>
				<defs>
					<linearGradient id="rGok" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stopColor="#b9b6b8" />
						<stop offset="1" stopColor="#ead9cc" />
					</linearGradient>
				</defs>
				<rect width={EN} height={BOY} fill="url(#rGok)" />
				<rect y={520} width={EN} height={560} fill="#8d8170" />
				{Array.from({length: 5}, (_, i) => (
					<path key={i} d={`M${-50 + i * 300},${560 + i * 90} C${300 + i * 200},${520 + i * 90} ${700 + i * 120},${640 + i * 80} ${1960},${580 + i * 95}`} stroke="#a9bcc4" strokeWidth={18 - i * 2} fill="none" opacity={0.7} />
				))}
				{Array.from({length: 40}, (_, i) => (
					<path key={i} d={`M${rnd(i) * EN},${560 + rnd(i + 2) * 520} q20,-6 40,0`} stroke="#6f6556" strokeWidth={3} fill="none" opacity={0.5} />
				))}
				<g transform="translate(1180 760) skewX(-25) scale(1 0.45)">
					<path d="M-260,-120 L180,-120 A120,120 0 0 1 180,120 L-260,120 Z" fill="none" stroke={KEHRIBAR} strokeWidth={14} pathLength={1} strokeDasharray={`${1 - cizgi} 1`} />
				</g>
				<g opacity={gecis(kare, cumleKaresi(b, 4) + 100, 20)}>
					<rect x={1260} y={590} width={150} height={64} rx={10} fill={KEHRIBAR} />
					<text x={1335} y={636} textAnchor="middle" fill="#1b1b1b" fontFamily={YAZI_ETIKET} fontWeight={700} fontSize={44}>2023</text>
				</g>
			</g>
		</Svg>
	);
};

const Mamut: React.FC<{adim: number}> = ({adim}) => (
	<g fill="#4a3a2e">
		{[-70, -30, 30, 70].map((x, i) => (
			<rect key={x} x={x - 14} y={20} width={28} height={90 + Math.sin(adim + i * Math.PI) * 6} rx={10} />
		))}
		<ellipse rx={125} ry={82} />
		<path d="M-120,-30 C-90,-95 -30,-100 0,-90 C-40,-120 -100,-110 -120,-30 Z" />
		<circle cx={120} cy={-40} r={58} />
		<path d="M160,-20 C200,20 200,80 175,110 L162,104 C182,78 178,30 140,0 Z" />
		<path d="M140,10 C190,40 220,20 230,-10" stroke="#efe6d2" strokeWidth={10} fill="none" strokeLinecap="round" />
	</g>
);

// Doggerland: ovada mamutlar ve avcılar; deniz yükselip karayı örter; balıkçı ağı kemik çıkarır.
export const Doggerland: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const suY = interpolate(kare, [cumleKaresi(b, 3), cumleSonu(b, 3) + 20], [1100, 250], {...sinirla, easing: (x) => x * x * (3 - 2 * x)});
	const ag = gecis(kare, cumleKaresi(b, 5), 50);
	return (
		<Svg>
			<defs>
				<linearGradient id="dGok" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#bcd8e8" />
					<stop offset="1" stopColor="#f3ecdc" />
				</linearGradient>
				<linearGradient id="dSu" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#2c6f96" />
					<stop offset="1" stopColor="#0b2236" />
				</linearGradient>
			</defs>
			<rect width={EN} height={BOY} fill="url(#dGok)" />
			<path d="M0,700 C300,660 600,690 960,670 C1300,650 1600,690 1920,660 L1920,1080 L0,1080 Z" fill="#7c9a5a" />
			<path d="M0,760 C400,740 900,770 1920,740 L1920,1080 L0,1080 Z" fill="#6a8a4c" />
			{Array.from({length: 11}, (_, i) => {
				const x = 80 + i * 175 + rnd(i) * 60;
				const y = 690 - rnd(i + 3) * 20;
				return (
					<g key={i}>
						<rect x={x - 6} y={y - 70} width={12} height={70} fill="#5a4630" />
						<ellipse cx={x} cy={y - 100} rx={44} ry={56} fill={ton('#4f7a3c', 0.85 + rnd(i + 1) * 0.3)} />
					</g>
				);
			})}
			<g transform={`translate(${720 + kare * 0.45} 640) scale(0.9)`}>
				<Mamut adim={kare / 6} />
			</g>
			<g transform={`translate(${1320 + kare * 0.2} 690)`} fill="#3d2f22">
				<ellipse rx={46} ry={24} />
				<rect x={-34} y={10} width={8} height={46} />
				<rect x={26} y={10} width={8} height={46} />
				<path d="M36,-10 L60,-50 L70,-46 L50,-6 Z" />
				<path d="M62,-50 l-14,-26 M62,-50 l12,-26" stroke="#3d2f22" strokeWidth={5} />
			</g>
			<g transform={`translate(${420 + kare * 0.3} 690)`} stroke="#2a2018" strokeWidth={9} strokeLinecap="round" fill="none">
				<circle cy={-118} r={14} fill="#2a2018" stroke="none" />
				<path d="M0,-104 L0,-50 M0,-50 L-16,0 M0,-50 L18,0 M0,-90 L28,-70 M0,-90 L-22,-66" />
				<path d="M34,-150 L20,0" strokeWidth={5} />
			</g>
			<path d={dalgaYolu(suY, 8, 300, kare / 10)} fill="url(#dSu)" opacity={0.93} />
			<path d={dalgaYolu(suY + 3, 4, 160, -kare / 8, suY + 24)} fill="#d8f1ff" opacity={0.25} />
			<g opacity={ag}>
				<g transform={`translate(1240 ${suY - 6 + Math.sin(kare / 12) * 4})`}>
					<path d="M-160,0 L150,0 L120,46 L-140,46 Z" fill="#9b2c25" />
					<rect x={-40} y={-60} width={90} height={60} fill="#e8e2d4" />
					<line x1={90} y1={0} x2={150} y2={-110} stroke="#2a2a2a" strokeWidth={8} />
				</g>
				<path d={`M1390,${suY - 110} L1450,${880} M1390,${suY - 110} L1300,${880}`} stroke="#d9d2c0" strokeWidth={3} opacity={0.7} />
				<path d="M1290,880 Q1375,940 1460,880" stroke="#d9d2c0" strokeWidth={4} fill="none" opacity={0.7} />
				<path d="M1330,915 C1360,880 1410,880 1440,905" stroke="#efe6d2" strokeWidth={16} fill="none" strokeLinecap="round" />
			</g>
		</Svg>
	);
};

// Van Gölü: dalgıcın feneri karanlıkta taş duvarı gösterir; kanıt tartışmalı.
export const VanGolu: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const lambaX = 1430;
	const lambaY = 360;
	const aci = 2.6 + Math.sin(kare / 70) * 0.25; // fener sol aşağıyı tarar
	const uc = (a: number) => `${lambaX + Math.cos(a) * 1400},${lambaY + Math.sin(a) * 1400}`;
	const soru = gecis(kare, cumleKaresi(b, 3), 30, 0, 0.5);
	return (
		<Svg>
			<defs>
				<radialGradient id="fener" cx={lambaX} cy={lambaY} r={1200} gradientUnits="userSpaceOnUse">
					<stop offset="0" stopColor="white" stopOpacity="1" />
					<stop offset="1" stopColor="white" stopOpacity="0.15" />
				</radialGradient>
				<mask id="isik">
					<rect width={EN} height={BOY} fill="white" opacity={0.1} />
					<polygon points={`${lambaX},${lambaY} ${uc(aci - 0.2)} ${uc(aci + 0.2)}`} fill="url(#fener)" />
				</mask>
				<linearGradient id="vSu" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#0f3433" />
					<stop offset="1" stopColor="#020b0c" />
				</linearGradient>
			</defs>
			<rect width={EN} height={BOY} fill="url(#vSu)" />
			<g mask="url(#isik)">
				<path d="M0,1080 L0,900 C400,880 900,910 1920,880 L1920,1080 Z" fill="#2f3a33" />
				{Array.from({length: 7}, (_, r) =>
					Array.from({length: 16}, (_, c) => {
						const g = 80 + rnd(r * 16 + c) * 50;
						const x = 160 + c * 92 + (r % 2) * 40 + (rnd(c + r) - 0.5) * 12;
						const y = 880 - (r + 1) * 46;
						if (x + g > 1640 - r * 30 || x < 160 + r * 20) return null;
						return <rect key={`${r}-${c}`} x={x} y={y} width={g} height={42} rx={8} fill={ton('#5f6b5f', 0.8 + rnd(r * 31 + c) * 0.4)} />;
					}),
				)}
				<polygon points={`${lambaX},${lambaY} ${uc(aci - 0.2)} ${uc(aci + 0.2)}`} fill="#cdeee8" opacity={0.08} />
			</g>
			{Array.from({length: 50}, (_, i) => (
				<circle key={i} cx={rnd(i) * EN + Math.sin(kare / 40 + i) * 8} cy={(((rnd(i + 5) * BOY - kare * 0.3) % BOY) + BOY) % BOY} r={1 + rnd(i + 2) * 2} fill="#bfe" opacity={0.15} />
			))}
			<g transform={`translate(${lambaX + 70} ${lambaY - 10 + Math.sin(kare / 25) * 6}) rotate(-12)`} fill="#05090a">
				<ellipse cx={60} cy={0} rx={95} ry={30} />
				<rect x={20} y={-46} width={110} height={24} rx={12} />
				<circle cx={-40} cy={-6} r={30} />
				<path d="M150,0 L250,-30 L250,30 Z" />
				<path d="M-30,20 L-75,25 L-70,10 Z" />
			</g>
			<circle cx={lambaX} cy={lambaY} r={12} fill="#fffbe0" />
			{Array.from({length: 8}, (_, i) => {
				const t = ((kare + i * 22) % 176) / 176;
				return <circle key={i} cx={lambaX + 40 + Math.sin(t * 12 + i) * 10} cy={lambaY - 40 - t * 380} r={4 + t * 6} fill="none" stroke="#cfe" strokeWidth={2} opacity={0.6 * (1 - t)} />;
			})}
			<text x={560} y={640} textAnchor="middle" fill="white" opacity={soru} fontFamily={YAZI_ETIKET} fontWeight={700} fontSize={420}>?</text>
		</Svg>
	);
};
