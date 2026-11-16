import React from 'react';
import {AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import fotolar from './fotolar.json';
import {YAZI_METIN, sinirla} from './ortak';
import {Bolum, cumleKaresi} from './zaman';

// Fotoğraflı sürüm: her durakta Wikimedia Commons'tan serbest lisanslı fotoğraflar,
// cümleye bağlı sırayla, yavaş yakınlaşma/kaydırma (Ken Burns) ve çapraz geçişle.

const GECIS = 16; // fotoğraflar arası çapraz geçiş (kare)

type Kaynak = {baslik: string; sanatci: string; lisans: string; sayfa: string; en: number; boy: number};
const KAYNAKLAR = fotolar.kaynaklar as Record<string, Kaynak>;
const DURAKLAR = fotolar.duraklar as Record<string, {dosya: string; cumle: number; not: string}[]>;

const Foto: React.FC<{dosya: string; sure: number; sira: number; not: string}> = ({dosya, sure, sira, not}) => {
	const kare = useCurrentFrame();
	const k = KAYNAKLAR[dosya];
	const dikey = k.en / k.boy < 1.45; // dikey ya da kareye yakın: bulanık arka planla ortada durur
	const t = interpolate(kare, [0, sure], [0, 1], sinirla);
	const olcek = sira % 2 ? 1.04 + 0.1 * t : 1.14 - 0.1 * t;
	const yon = [-1, 1, 0][sira % 3];
	const kayma = yon * (t - 0.5) * 3; // yüzde
	const belirme = interpolate(kare, [0, GECIS], [0, 1], sinirla);
	const src = staticFile(`buzdagi/foto/${dosya}`);
	return (
		<AbsoluteFill style={{opacity: sira === 0 ? 1 : belirme}}>
			{dikey ? (
				<>
					<Img src={src} style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(38px) brightness(0.5)', transform: 'scale(1.2)'}} />
					<AbsoluteFill style={{transform: `scale(${1 + (olcek - 1) * 0.5})`}}>
						<Img src={src} style={{width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 12px 40px rgba(0,0,0,0.6))'}} />
					</AbsoluteFill>
				</>
			) : (
				<Img src={src} style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${olcek}) translateX(${kayma}%)`}} />
			)}
			{not && (
				<div style={{position: 'absolute', left: 90, bottom: 150, fontFamily: YAZI_METIN, fontSize: 26, color: 'white', background: 'rgba(3,12,20,0.55)', padding: '6px 14px', borderRadius: 8}}>
					{not}
				</div>
			)}
			<div style={{position: 'absolute', right: 40, bottom: 18, fontFamily: YAZI_METIN, fontSize: 17, color: 'rgba(255,255,255,0.75)', textShadow: '0 1px 3px rgba(0,0,0,0.9)'}}>
				Foto: {k.sanatci || 'Wikimedia Commons'} · {k.lisans}
			</div>
		</AbsoluteFill>
	);
};

// Bir bölümün fotoğrafları: her biri bağlı olduğu cümlede başlar, sonrakinin başına kadar kalır.
export const FotoSahne: React.FC<{b: Bolum; sure: number}> = ({b, sure}) => {
	const liste = DURAKLAR[b.id];
	const baslar = liste.map((f, i) => (i === 0 ? 0 : cumleKaresi(b, f.cumle) - GECIS / 2));
	return (
		<AbsoluteFill style={{background: '#01070d'}}>
			{liste.map((f, i) => {
				const son = i + 1 < liste.length ? baslar[i + 1] + GECIS : sure;
				return (
					<Sequence key={i} from={baslar[i]} durationInFrames={son - baslar[i]}>
						<Foto dosya={f.dosya} sure={son - baslar[i]} sira={i} not={f.not} />
					</Sequence>
				);
			})}
		</AbsoluteFill>
	);
};
