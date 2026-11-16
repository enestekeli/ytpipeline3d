import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {BuzDagi, Kamera, TAM, TEPE_KAMERA, kameraGecisi, katmanKamerasi} from './BuzDagi';
import {Atlantis, Doggerland, Halfeti, Hasankeyf, Kekova, Rungholt, VanGolu, Zeugma} from './Cizimler';
import {FotoSahne} from './Fotolar';
import {Altyazi, DerinlikGostergesi, DurakKarti, KEHRIBAR, YAZI_ETIKET, sinirla} from './ortak';
import {Bolum, DURAKLAR, KATMAN_ADLARI, ONCE, ORTUSME, PARCALAR, Parca, cumleKaresi, saniye} from './zaman';

const CIZIMLER: Record<string, React.FC<{b: Bolum}>> = {
	atlantis: Atlantis,
	halfeti: () => <Halfeti />,
	zeugma: Zeugma,
	hasankeyf: Hasankeyf,
	kekova: Kekova,
	rungholt: Rungholt,
	doggerland: Doggerland,
	van: VanGolu,
};

// Gelen sahne öncekinin üstünde belirir (çapraz geçiş).
const Belirme: React.FC<{children: React.ReactNode}> = ({children}) => {
	const kare = useCurrentFrame();
	return <AbsoluteFill style={{opacity: interpolate(kare, [0, ORTUSME], [0, 1], sinirla)}}>{children}</AbsoluteFill>;
};

// Çizimlere yavaş yakınlaşma.
const Yaklasma: React.FC<{sure: number; children: React.ReactNode}> = ({sure, children}) => {
	const kare = useCurrentFrame();
	return <AbsoluteFill style={{transform: `scale(${1 + (0.06 * kare) / sure})`}}>{children}</AbsoluteFill>;
};

const Golge: React.FC = () => (
	<AbsoluteFill
		style={{
			background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.5) 100%), linear-gradient(160deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 38%)',
		}}
	/>
);

const Ses: React.FC<{b: Bolum}> = ({b}) => (
	<Sequence from={saniye(ONCE)}>
		<Audio src={staticFile(`buzdagi/ses/${b.id}.wav`)} />
	</Sequence>
);

const GecisSesi: React.FC = () => <Audio src={staticFile('buzdagi/gecis.wav')} volume={0.5} />;

// Etiketleri görünenler: verilen sıraya kadarki duraklar, belirtilen karelerde.
const etiketler = (adet: number, kare: (i: number) => number) => DURAKLAR.slice(0, adet).map((d, i) => ({id: d.id, kare: kare(i)}));

const Giris: React.FC<{b: Bolum; sure: number; fotolu: boolean}> = ({b, sure, fotolu}) => {
	const kare = useCurrentFrame();
	const buzBas = cumleKaresi(b, 3) - 12;
	const buz = interpolate(kare, [buzBas, buzBas + 24], [0, 1], sinirla);
	const kamera = kameraGecisi(kare, buzBas, sure, {x: 960, y: 300, olcek: 1.7}, TEPE_KAMERA);
	return (
		<AbsoluteFill>
			{fotolu ? (
				<FotoSahne b={b} sure={sure} />
			) : (
				<Yaklasma sure={sure}>
					<Halfeti koyKaresi={cumleKaresi(b, 2)} tekneHizi={0.5} />
				</Yaklasma>
			)}
			<AbsoluteFill style={{opacity: buz}}>
				<BuzDagi kamera={kamera} etiketler={[]} katmanYazisi={false} />
			</AbsoluteFill>
			<Golge />
			<Altyazi b={b} />
			<Ses b={b} />
		</AbsoluteFill>
	);
};

const Baslik: React.FC<{sure: number}> = ({sure}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	const yazi = spring({frame: kare - 14, fps, config: {damping: 16}});
	return (
		<AbsoluteFill>
			<BuzDagi kamera={kameraGecisi(kare, 0, sure - 12, TEPE_KAMERA, TAM)} etiketler={[]} />
			<div style={{position: 'absolute', left: 120, top: 360, opacity: yazi, transform: `translateY(${(1 - yazi) * 30}px)`}}>
				<div style={{fontFamily: YAZI_ETIKET, fontWeight: 700, fontSize: 88, color: 'white', letterSpacing: 4}}>BATIK ŞEHİRLER</div>
				<div style={{fontFamily: YAZI_ETIKET, fontWeight: 700, fontSize: 168, lineHeight: 1, color: KEHRIBAR}}>BUZ DAĞI</div>
			</div>
			<GecisSesi />
		</AbsoluteFill>
	);
};

const KatmanGecisi: React.FC<{katman: number}> = ({katman}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	const onceki: Kamera = katman === 1 ? TAM : katmanKamerasi(katman - 1);
	const ilk = DURAKLAR.findIndex((d) => d.katman === katman);
	const yazi = spring({frame: kare - 8, fps, config: {damping: 17}});
	return (
		<AbsoluteFill>
			<BuzDagi
				kamera={kameraGecisi(kare, 0, 50, onceki, katmanKamerasi(katman))}
				vurgu={katman}
				soluk
				katmanYazisi={false}
				etiketler={etiketler(ilk + 2, (i) => (i < ilk ? -100 : 42 + (i - ilk) * 14))}
			/>
			<div style={{position: 'absolute', left: 90, top: 80, opacity: yazi, transform: `translateX(${(1 - yazi) * -50}px)`, textShadow: '0 4px 18px rgba(0,0,0,0.6)'}}>
				<div style={{fontFamily: YAZI_ETIKET, fontWeight: 700, fontSize: 44, letterSpacing: 8, color: KEHRIBAR}}>{katman}. KATMAN</div>
				<div style={{fontFamily: YAZI_ETIKET, fontWeight: 700, fontSize: 104, color: 'white'}}>{KATMAN_ADLARI[katman]}</div>
			</div>
			<GecisSesi />
		</AbsoluteFill>
	);
};

const Durak: React.FC<{b: Bolum; sure: number; fotolu: boolean}> = ({b, sure, fotolu}) => {
	const Cizim = CIZIMLER[b.id];
	return (
		<AbsoluteFill>
			{fotolu ? (
				<FotoSahne b={b} sure={sure} />
			) : (
				<Yaklasma sure={sure}>
					<Cizim b={b} />
				</Yaklasma>
			)}
			<Golge />
			<DurakKarti b={b} />
			<DerinlikGostergesi katman={b.katman} />
			<Altyazi b={b} />
			<Ses b={b} />
		</AbsoluteFill>
	);
};

const Kapanis: React.FC<{b: Bolum}> = ({b}) => {
	const kare = useCurrentFrame();
	const {fps} = useVideoConfig();
	const soru = spring({frame: kare - cumleKaresi(b, 2), fps, config: {damping: 16}});
	return (
		<AbsoluteFill>
			<BuzDagi kamera={kameraGecisi(kare, 0, 40, katmanKamerasi(4), TAM)} vurgu={kare >= cumleKaresi(b, 3) ? 4 : undefined} etiketler={etiketler(DURAKLAR.length, (i) => 30 + i * 6)} />
			<div style={{position: 'absolute', left: 120, top: 380, width: 820, opacity: soru, transform: `translateY(${(1 - soru) * 30}px)`}}>
				<div style={{fontFamily: YAZI_ETIKET, fontWeight: 700, fontSize: 96, lineHeight: 1.05, color: 'white'}}>Sen hangisini biliyordun?</div>
				<div style={{fontFamily: YAZI_ETIKET, fontSize: 44, color: KEHRIBAR, marginTop: 24}}>Yorumlarda buluşalım.</div>
			</div>
			<Altyazi b={b} sol />
			<Ses b={b} />
		</AbsoluteFill>
	);
};

const Sahne: React.FC<{p: Parca; fotolu: boolean}> = ({p, fotolu}) => {
	if (p.tur === 'baslik') return <Baslik sure={p.kare} />;
	if (p.tur === 'katman') return <KatmanGecisi katman={p.katman} />;
	if (p.bolum.id === 'giris') return <Giris b={p.bolum} sure={p.kare} fotolu={fotolu} />;
	if (p.bolum.id === 'kapanis') return <Kapanis b={p.bolum} />;
	return <Durak b={p.bolum} sure={p.kare} fotolu={fotolu} />;
};

// fotolu: çizim sahneleri yerine Wikimedia fotoğrafları (BuzDagiFoto kompozisyonu).
export const BuzDagiVideo: React.FC<{fotolu?: boolean}> = ({fotolu = false}) => (
	<AbsoluteFill style={{background: '#01070d'}}>
		<Audio src={staticFile('buzdagi/ortam.wav')} volume={0.16} loop />
		{PARCALAR.map((p, i) => (
			<Sequence key={i} from={p.bas} durationInFrames={p.kare}>
				<Belirme>
					<Sahne p={p} fotolu={fotolu} />
				</Belirme>
			</Sequence>
		))}
	</AbsoluteFill>
);
