/**
 * Bina kiti — sahne planı çalıştırıcı.
 *
 * Plan (JSON): { fps?, sahneler: [{ tip, sure, p, kamera?, bolum?, gecis? }] }
 *   tip    : SAHNE_TIPLERI anahtarı
 *   sure   : saniye
 *   p      : tipin parametreleri (sahneler-a/b.tsx'teki *P tipleri)
 *   kamera : [{t, p:[x,y,z], h:[x,y,z], fov?}] sahne içi saniye (yoksa tipin varsayılanı)
 *   bolum  : {ust:"CHAPTER 01", ad:"..."} — sağ üst etiket, sonraki sahnelere devreder; null → gizle
 *   gecis  : bu sahneye GİRİŞ: "beyaz" (varsayılan; beyaza dip) | "kesme" | "karisma" (0,6 sn üst üste karışma —
 *            iki farklı 3D sahnede ÇİFT GÖRÜNTÜ verir; yalnız aynı kadrajlı sahneler arasında kullan)
 */
import React from 'react';
import {denetimAcik} from './denetim';
import {BlenderSahne} from './blender-sahne';
import {AbsoluteFill, type CalculateMetadataFunction, Sequence, useCurrentFrame, useVideoConfig} from 'remotion';
import {GunesAcisi, KatmanYakin, ParselPlan, SinirDuzlemi, VeriIzgara} from './sahneler-a';
import {BaslikKarti, IsaretliEv, KesitSahne, MalzemeBloklari, NoktaHarita, Sokak, VurguSira} from './sahneler-b';
import {AbKiyas, Akis, Belge, GrafikLevha, IcMekan, OranCubugu, Sayac, ZamanRayi} from './sahneler-c';
import {TemelKesit} from './sahneler-d';
import {SifonDetay, TesisatKesit} from './sahneler-e';
import {BanyoElektrik, DugmeDetay, KacakDetay} from './sahneler-g';
import {OdaKesit} from './oda-kesit';
import {DetayPafta} from './detay-pafta';
import {AciklikSistemi3D} from './aciklik-sistemi-3d';
import {YanBahce} from './yan-bahce';
import {PencerePervazi} from './pencere-pervazi';
import {DeneyDuzengi, PatlatilmisDuvar, RontgenDetay, TehlikeRotasi} from './sahneler-f';
import {AsBuilt, AntetSeridi, Kase, KapakPaftasi, PaftaKarti, type PaftaBilgi, PaftaListesi, RevizyonNotu} from './pafta';
import {AltyaziPayi, BolumEtiketi, type Anahtar, GorselDil, type GorselDilAyar, Kimlik, type KimlikTip, METIN, PAFTA, RenderKalitesi, type RenderKalite, SERIF, SahneSure, ara, yumusat} from './temel';
import {CizimIlerleme, OrtamCtx, type OrtamTip} from '../noki/parcalar';

// biome-ignore lint/suspicious/noExplicitAny: tip parametreleri tip bazında doğrulanır
type HerhangiSahne = React.FC<{sn: number; sure: number; p: any; kamera?: Anahtar[]}>;

export const SAHNE_TIPLERI: Record<string, HerhangiSahne> = {
	blender: BlenderSahne,
	sokak: Sokak,
	kesit: KesitSahne,
	baslikKarti: BaslikKarti,
	veriIzgara: VeriIzgara,
	parselPlan: ParselPlan,
	gunesAcisi: GunesAcisi,
	sinirDuzlemi: SinirDuzlemi,
	katmanYakin: KatmanYakin,
	isaretliEv: IsaretliEv,
	malzemeBloklari: MalzemeBloklari,
	noktaHarita: NoktaHarita,
	vurguSira: VurguSira,
	// bizim iskelet (çizim seti): ISKELET.md
	kapak: KapakPaftasi,
	pafta: PaftaKarti,
	asBuilt: AsBuilt,
	// kütüphane 1. paket (REFERANS-KATALOG.md)
	icMekan: IcMekan,
	akis: Akis,
	belge: Belge,
	abKiyas: AbKiyas,
	oranCubugu: OranCubugu,
	grafikLevha: GrafikLevha,
	zamanRayi: ZamanRayi,
	sayac: Sayac,
	// zemin altı: bodrum, döşeme, sürünme boşluğu, şerit temel, don hattı (sahneler-d.tsx)
	temelKesit: TemelKesit,
	// tesisat: banyo kesiti, ana boru, sifon detayı (sahneler-e.tsx)
	tesisatKesit: TesisatKesit,
	sifonDetay: SifonDetay,
	// banyo elektriği: çekme ip / duvar düğmesi, küvet bölgeleri, kaçak akım detayı (sahneler-g.tsx)
	banyoElektrik: BanyoElektrik,
	kacakDetay: KacakDetay,
	dugmeDetay: DugmeDetay,
	detayPafta: DetayPafta,
	aciklikSistemi: AciklikSistemi3D,
	yanBahce: YanBahce,
	pencerePervazi: PencerePervazi,
	revizyonNotu: RevizyonNotu,
	rontgenDetay: RontgenDetay,
	patlatilmisDuvar: PatlatilmisDuvar,
	tehlikeRotasi: TehlikeRotasi,
	deneyDuzengi: DeneyDuzengi,
	// genel oda kesiti: nesne kütüphanesinden adla yerleşen nesneler (oda-kesit.tsx, nesneler/, NESNELER.md)
	odaKesit: OdaKesit,
};

/** Çerçeve (kart) sahneleri: çizim evresi, antet şeridi yok; altyazı antet kutusunun üstünde. */
const KART_TIPLERI = new Set(['baslikKarti', 'kapak', 'pafta', 'asBuilt']);

export type PlanSahne = {
	id?: string;
	tip: string;
	sure: number;
	varlik?: string;
	p?: Record<string, unknown>;
	rol?: 'destek' | 'kahraman';
	sfx?: {t: number; tur: 'kalem' | 'tik'; ses?: number}[];
	kamera?: Anahtar[];
	bolum?: {ust: string; ad: string; olcek?: string} | null;
	/** aydinger: yeni pafta yarı saydam kâğıt gibi sağdan kayar (silme, çift görüntü yok). */
	gecis?: 'beyaz' | 'kesme' | 'karisma' | 'aydinger';
	/** Işık ortamı (gün varsayılan). */
	ortam?: OrtamTip;
	/** Kaynak/yıl kaşeleri (sahne içi saniye). */
	kase?: {t: number; metin: string; alt?: string; x?: number; y?: number; aci?: number}[];
	/** Altyazı satırları (sahne içi saniye). Plan düzeyinde altyazi:true ise gösterilir. */
	altyazi?: {t: number; sure: number; metin: string}[];
};
export type Plan = {
	fps?: number;
	altyazi?: boolean;
	/** 'pafta' = bizim iskelet; yoksa referans kalibrasyon görünümü. */
	kimlik?: KimlikTip;
	/** Video başlığı (kapak ve antet kutusu). */
	baslik?: string;
	/** Anlatı kalıbı (ISKELET.md §3): supheliler | takip | zaman | sokum | ikiBina. */
	kalip?: string;
	_render?: RenderKalite;
	/** Kanal profilinden gelen semantik renk dili: su/hata/guvenli/vurgu vb. */
	gorselDil?: GorselDilAyar;
	/** Derleyicinin sahneler arasında tutarlı tuttuğu varlık şablonları. */
	varliklar?: Record<string, unknown>;
	sahneler: PlanSahne[];
};

/** Üst üste binen geçişlerin süresi (sn). */
export const ORTUSME: Record<string, number> = {karisma: 0.6, aydinger: 0.8};

const Altyazi: React.FC<{satirlar: NonNullable<PlanSahne['altyazi']>; sn: number; koyu?: boolean; pafta?: boolean; kart?: boolean}> = ({satirlar, sn, koyu, pafta, kart}) => {
	const s = satirlar.find((x) => sn >= x.t && sn < x.t + x.sure);
	if (!s) return null;
	const op = Math.min(ara(sn, [s.t, s.t + 0.15], [0, 1]), ara(sn, [s.t + s.sure - 0.15, s.t + s.sure], [1, 0]));
	return (
		<div
			style={{
				position: 'absolute',
				left: 180,
				right: 180,
				bottom: pafta && kart ? 186 : 62,
				textAlign: 'center',
				fontFamily: pafta ? METIN : SERIF,
				fontWeight: pafta ? 600 : 700,
				fontSize: pafta ? 48 : 46,
				lineHeight: 1.2,
				color: koyu ? '#f1f2f6' : pafta ? PAFTA.grafit : '#2b2621',
				opacity: op,
				textShadow: koyu ? '0 0 8px rgba(20,28,52,0.9)' : '0 0 8px rgba(255,255,255,0.95), 0 0 3px rgba(255,255,255,0.95)',
			}}
		>
			{/* pafta kimliğinde 3D sahnelerde metnin arkasında yarı saydam kâğıt şerit: kâğıt çizgileri, toprak dokusu üstünde okunur */}
			{pafta && !koyu && !kart ? (
				<span style={{background: 'rgba(242,238,227,0.9)', padding: '6px 18px', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone'}}>{s.metin}</span>
			) : (
				s.metin
			)}
		</div>
	);
};

export const KARISMA_SN = 0.6;

const SahneKap: React.FC<{i: number; s: PlanSahne; sonrakiGecis?: PlanSahne['gecis']; bolum: PlanSahne['bolum']; altyazi?: boolean; kimlik: KimlikTip}> = ({
	i,
	s,
	sonrakiGecis,
	bolum,
	altyazi,
	kimlik,
}) => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const sn = frame / fps;
	if (denetimAcik()) console.log('DENETIMSAHNE ' + JSON.stringify({i, tip: s.tip, frame}));
	const Bilesen = SAHNE_TIPLERI[s.tip];
	if (!Bilesen) throw new Error(`Bilinmeyen sahne tipi: ${s.tip}`);
	const kart = KART_TIPLERI.has(s.tip);
	const pafta = kimlik === 'pafta';
	const giris = s.gecis ?? 'beyaz';
	const bas = giris === 'beyaz' ? ara(sn, [0, 0.45], [1, 0]) : 0;
	const son = (sonrakiGecis ?? 'beyaz') === 'beyaz' ? ara(sn, [s.sure - 0.35, s.sure], [0, 1]) : 0;
	const beyaz = Math.max(bas, son);
	const gor = giris === 'karisma' ? ara(sn, [0, KARISMA_SN], [0, 1]) : 1;
	// aydinger: sahne sağdan kayarak eskisinin üstünü örter (silme); üstünde sönen kâğıt tülü
	const ay = giris === 'aydinger' ? yumusat(ara(sn, [0, ORTUSME.aydinger], [0, 1])) : 1;
	// çizim evresi (yalnız pafta kimliğinde, 3D sahnelerde): önce çizgi, sonra renk
	// (beyaz geçişin altında biter: gri, dokusuz model ekranda kalmaz)
	// düz kesmede çizim evresi yok (kâğıt rengi gri model kesmenin hemen ardından hata gibi görünüyordu)
	const cz = pafta && !kart && giris !== 'kesme' ? ara(sn, [0.05, 0.55], [0, 1]) : 1;
	return (
		<AbsoluteFill style={{opacity: gor, transform: ay < 1 ? `translateX(${(1 - ay) * 1920}px)` : undefined}}>
			<SahneSure.Provider value={s.sure}>
			<OrtamCtx.Provider value={s.ortam ?? 'gun'}>
				<CizimIlerleme.Provider value={cz}>
					{kart ? (
						// kartlar (2D) çok yavaş yaklaşır: 8–12 sn'lik kartta donmuş kare kalmaz
						<AbsoluteFill style={{transform: `scale(${1 + 0.035 * Math.min(1, sn / Math.max(1, s.sure))})`, transformOrigin: '50% 46%'}}>
							<Bilesen sn={sn} sure={s.sure} p={s.p ?? {}} kamera={s.kamera} />
						</AbsoluteFill>
					) : (
						<Bilesen sn={sn} sure={s.sure} p={s.p ?? {}} kamera={s.kamera} />
					)}
				</CizimIlerleme.Provider>
			</OrtamCtx.Provider>
			</SahneSure.Provider>
			{bolum && !kart ? (
				pafta ? (
					<AntetSeridi no={bolum.ust} olcek={bolum.olcek ?? ''} ad={bolum.ad} op={ara(sn, [0.3, 0.8], [0, 1])} />
				) : (
					<BolumEtiketi ust={bolum.ust} ad={bolum.ad} />
				)
			) : null}
			{/* sahne kaşesi her zaman sağ üst köşede, küçük: içeriğin ve etiket sütunlarının üstüne binmez */}
			{s.kase?.map((k, i) => <Kase key={i} sn={sn} t={k.t} metin={k.metin} alt={k.alt} aci={k.aci ?? -6} x={1700} y={kart ? 150 + i * 100 : 96 + i * 100} boy={0.8} />)}
			{/* geçiş karartması: pafta kimliğinde saf beyaz yerine kâğıt rengi (izleyici her kesmede beyaz parlama görüyordu) */}
			<AbsoluteFill style={{background: pafta ? PAFTA.kagit : '#ffffff', opacity: beyaz}} />
			{ay < 1 ? (
				<>
					<AbsoluteFill style={{background: PAFTA.kagit, opacity: 0.55 * (1 - ay)}} />
					<div style={{position: 'absolute', left: -46, top: 0, width: 46, height: 1080, background: 'linear-gradient(90deg, rgba(40,36,30,0), rgba(40,36,30,0.22))'}} />
				</>
			) : null}
			{altyazi && s.altyazi ? <Altyazi satirlar={s.altyazi} sn={sn} koyu={s.tip === 'baslikKarti' || s.ortam === 'gece'} pafta={pafta} kart={kart} /> : null}
		</AbsoluteFill>
	);
};

const ortusme = (s: PlanSahne, i: number, fps: number) => (i > 0 && s.gecis && ORTUSME[s.gecis] ? Math.round(ORTUSME[s.gecis] * fps) : 0);

export const BinaVideo: React.FC<{plan: Plan}> = ({plan}) => {
	const {fps} = useVideoConfig();
	const kimlik: KimlikTip = plan.kimlik ?? 'referans';
	const liste: PaftaBilgi[] = [];
	for (const s of plan.sahneler) {
		const p = s.tip === 'pafta' ? ((s.p ?? {}) as {no?: string; ad?: string; olcek?: string}) : null;
		const q = p ? {no: p.no ?? '', ad: p.ad ?? '', olcek: p.olcek ?? ''} : s.bolum ? {no: s.bolum.ust, ad: s.bolum.ad, olcek: s.bolum.olcek ?? ''} : null;
		if (q?.no && !liste.some((x) => x.no === q.no)) liste.push(q);
	}
	let bas = 0;
	let bolum: PlanSahne['bolum'] = null;
	const parcalar = plan.sahneler.map((s, i) => {
		const kare = Math.round(s.sure * fps);
		if (s.tip === 'pafta') {
			const p = (s.p ?? {}) as {no?: string; ad?: string; olcek?: string};
			bolum = {ust: p.no ?? '', ad: p.ad ?? '', olcek: p.olcek};
		} else if (s.bolum !== undefined) bolum = s.bolum;
		bas -= ortusme(s, i, fps);
		const el = (
			<Sequence key={i} from={bas} durationInFrames={kare} name={`${i + 1}. ${s.tip}`}>
				<SahneKap i={i} s={s} sonrakiGecis={plan.sahneler[i + 1]?.gecis} bolum={bolum} altyazi={plan.altyazi} kimlik={kimlik} />
			</Sequence>
		);
		bas += kare;
		return el;
	});
	return (
		<RenderKalitesi.Provider value={plan._render ?? {profil: 'final', ao: 'ultra'}}>
			<GorselDil.Provider value={plan.gorselDil ?? {}}>
			<Kimlik.Provider value={kimlik}>
				<PaftaListesi.Provider value={{liste, baslik: plan.baslik ?? ''}}>
					<AltyaziPayi.Provider value={plan.altyazi ? 95 : 0}>
						<AbsoluteFill style={{background: kimlik === 'pafta' ? PAFTA.kagit : '#ffffff'}}>{parcalar}</AbsoluteFill>
					</AltyaziPayi.Provider>
				</PaftaListesi.Provider>
			</Kimlik.Provider>
			</GorselDil.Provider>
		</RenderKalitesi.Provider>
	);
};

export const planSuresi: CalculateMetadataFunction<{plan: Plan}> = ({props}) => {
	const fps = props.plan.fps ?? 30;
	return {
		fps,
		durationInFrames: props.plan.sahneler.reduce((t, s, i) => t + Math.round(s.sure * fps) - ortusme(s, i, fps), 0),
	};
};
