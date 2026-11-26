/**
 * Cephe açıklığı kiti — gerçek Three.js geometri.
 *
 * Plan sözleşmesi eski `aciklikSistemi` ile aynıdır. Böylece daha önce yazılmış
 * storyboard'lar değişmeden 3D ev, pencere, kepenk, kesit ve üretim sahnelerine
 * dönüşür. SVG sürümü yalnız arşiv/karşılaştırma için tutulur.
 */
import React from 'react';
import * as THREE from 'three';
import {AbsoluteFill} from 'remotion';
import {EskiEv, Kutu, P, Pencere} from '../noki/parcalar';
import type {SahneBilesen} from './sahneler-a';
import type {AciklikSistemiP} from './aciklik-sistemi';
import {Etiket, PAFTA, RENK, Sahne3D, type V3, ara, useYazi, yumusat} from './temel';

type Sistem = AciklikSistemiP['sistemler'][number];
type Bina = NonNullable<AciklikSistemiP['binalar']>[number];
type PanelTur = NonNullable<Sistem['panel']>;

const PANEL = '#66766f';
/** İki evli bina modunda evlerin x konumu (aralarında 4,6 m boşluk). */
const BINA_X = [-5.6, 5.6];
const PANEL_ACIK = '#87958e';
const HATA = RENK.kirmizi;

const kameraCephe = [
	{t: 0, p: [9.8, 5.8, 15.5] as V3, h: [0, 2.7, 0] as V3, fov: 34},
	{t: 16, p: [8.7, 5.4, 14.2] as V3, h: [0, 2.7, 0] as V3, fov: 34},
];
// iki ev yan yana: kamera önden ve hafif yukarıdan bakar (yandan bakınca arka ev öndekinin arkasına giriyordu)
const kameraBina = [
	{t: 0, p: [5.5, 8.4, 27] as V3, h: [0, 3.4, 0] as V3, fov: 40},
	{t: 18, p: [4.6, 8.0, 25] as V3, h: [0, 3.4, 0] as V3, fov: 40},
];
// kalıp: önden, kalıbın iki yarısı solda ve sağda, kanat ortada öne çıkar
const kameraUretim = [
	{t: 0, p: [1.6, 4.2, 13.2] as V3, h: [0, 2.8, .6] as V3, fov: 36},
	{t: 16, p: [1.3, 4.0, 12.2] as V3, h: [0, 2.8, .6] as V3, fov: 36},
];
const kameraBinaTek = [
	{t: 0, p: [8.5, 7.2, 17.5] as V3, h: [0, 3.4, 0] as V3, fov: 38},
	{t: 18, p: [7.4, 6.8, 16] as V3, h: [0, 3.4, 0] as V3, fov: 38},
];
const kameraKesit = [
	{t: 0, p: [9.5, 5.4, 11] as V3, h: [0, 2.5, 0] as V3, fov: 35},
	{t: 16, p: [8.2, 5.0, 9.8] as V3, h: [0, 2.5, 0] as V3, fov: 35},
];

const Baslik: React.FC<{metin?: string}> = ({metin}) => {
	const yazi = useYazi();
	return metin ? <div style={{position: 'absolute', left: 150, top: 66, padding: '12px 20px', background: 'rgba(250,249,246,.92)', color: PAFTA.grafit, fontFamily: yazi, fontSize: 42, fontWeight: 800, letterSpacing: .3}}>{metin}</div> : null;
};

/** Ayrı levha ve çıtalardan oluşan kepenk kanadı. Alt merkez y=0'dır. */
export const KepenkKanadi3D: React.FC<{w: number; h: number; tur?: PanelTur; renk?: string; lamelYon?: Sistem['lamelYon']}> = ({w, h, tur = 'lamelli', renk = PANEL, lamelYon = 'dogru'}) => {
	// sokaktan okunur eğim: doğru = lamelin dış kenarı aşağı (yağmur dışarı akar), ters = dış kenarı yukarı
	const egim = lamelYon === 'ters' ? .42 : -.42;
	const cerceve = tur === 'cerceveli';
	const tahta = tur === 'tahta' || tur === 'tahtaKusak';
	const lamel = tur === 'lamelli' || tur === 'kalip';
	return <group>
		<Kutu b={[w, h, .075]} renk={tur === 'kalip' ? PANEL_ACIK : renk} cizgi={.55} />
		{tahta ? Array.from({length: 4}, (_, i) => <Kutu key={i} b={[.025, h - .12, .018]} k={[-w / 2 + (i + 1) * w / 4, .06, .047]} renk="#d4ddd7" cizgi={0} golgeAt={false} />) : null}
		{tur === 'tahtaKusak' ? [h * .25, h * .72].map((y) => <Kutu key={y} b={[w - .08, .12, .045]} k={[0, y, .06]} renk="#4f6058" cizgi={.3} />) : null}
		{cerceve ? <>
			<Kutu b={[w - .12, .11, .045]} k={[0, .10, .06]} renk="#d4ddd7" cizgi={.2} />
			<Kutu b={[w - .12, .11, .045]} k={[0, h - .21, .06]} renk="#d4ddd7" cizgi={.2} />
			<Kutu b={[.11, h - .2, .045]} k={[-w / 2 + .105, .10, .06]} renk="#d4ddd7" cizgi={.2} />
			<Kutu b={[.11, h - .2, .045]} k={[w / 2 - .105, .10, .06]} renk="#d4ddd7" cizgi={.2} />
			<Kutu b={[w - .2, .1, .045]} k={[0, h / 2 - .05, .06]} renk="#d4ddd7" cizgi={.2} />
		</> : null}
		{lamel ? Array.from({length: 10}, (_, i) => <Kutu key={i} b={[w - .14, .055, .105]} k={[0, .13 + i * (h - .26) / 9, .055]} don={[egim, 0, 0]} renk={tur === 'kalip' ? '#aab4b0' : '#d2dcd6'} cizgi={.2} golgeAt={false} />) : null}
		{lamel && tur !== 'kalip' ? Array.from({length: 10}, (_, i) => <Kutu key={'a' + i} b={[w - .14, .055, .105]} k={[0, .13 + i * (h - .26) / 9, -.12]} don={[-egim, 0, 0]} renk="#d2dcd6" cizgi={.2} golgeAt={false} />) : null}
	</group>;
};

/** Pencere + iki kanat. Kanatlar menteşe çevresinde gerçek 3D yay çizerek kapanır. */
export const KepenkliPencere3D: React.FC<{s: Sistem; sn: number; kapat?: number; guvenlik?: number; k?: V3; olcek?: number; w?: number; h?: number; pencere?: boolean; panelOlcek?: number}> = ({s, sn, kapat, guvenlik, k = [0, 0, 0], olcek = 1, w: ww = 2.25, h: wh = 3.05, pencere = true, panelOlcek = 1}) => {
	const oran = s.genislikOrani ?? .5;
	const bosluk = s.bosluk ?? (s.montaj === 'sabit' && oran < .4 ? .2 : .08);
	const hareketli = s.montaj !== 'sabit';
	// tam genişlikteki çalışan çift kapanınca ortada buluşur ve pervazın üstüne biner (bindirme)
	const lw = ww * oran + (hareketli && oran >= .49 ? bosluk + (s.bindirme ?? .07) : 0);
	const u = kapat === undefined || !hareketli ? 0 : yumusat(ara(sn, [kapat, kapat + 1.5], [0, 1]));
	const guvU = guvenlik === undefined ? 0 : yumusat(ara(sn, [guvenlik, guvenlik + .55], [0, 1]));
	// Kanat yayı cephenin DIŞINDA kalır. Sağ kanat ters yönde döner; iki kanat
	// de duvarın içinden geçmeden camın üstünde buluşur.
	// sabit (vidalı) kanat cepheye yaslanır; menteşeli kanat dönebilmek için duvardan açıkta durur
	const z = hareketli ? .30 : .07;
	return <group position={k} scale={olcek} userData={{denetim: {montaj: true, sinif: 'aciklik', icineGirebilir: ['cephe']}}}>
		{pencere ? <Pencere w={ww} h={wh} k={[0, 0, .02]} /> : null}
		{/* pervaz, pencere geometrisini duvardan ayırır */}
		{pencere ? <>
			<Kutu b={[ww + .28, .13, .12]} k={[0, -.13, .03]} renk="#f4f1e9" cizgi={.45} />
			<Kutu b={[ww + .28, .13, .12]} k={[0, wh, .03]} renk="#f4f1e9" cizgi={.45} />
			<Kutu b={[.13, wh - .12, .12]} k={[-ww / 2 - .14, .06, .03]} renk="#f4f1e9" cizgi={.45} />
			<Kutu b={[.13, wh - .12, .12]} k={[ww / 2 + .01, .06, .03]} renk="#f4f1e9" cizgi={.45} />
		</> : null}
		<group position={[-ww / 2 - bosluk, 0, z]} rotation={[0, Math.PI * u, 0]}>
			<group position={[-lw / 2, 0, 0]} scale={panelOlcek}><KepenkKanadi3D w={lw} h={wh} tur={s.panel} lamelYon={s.lamelYon} /></group>
			{hareketli ? [wh * .2, wh * .72].map((y) => <Kutu key={y} b={[.08, .16, .13]} k={[0, y, -.02]} renk="#4b4c49" cizgi={.25} />) : [wh * .15, wh * .85].map((y) => <Kutu key={y} b={[.035, .035, .02]} k={[-lw * .5, y, .075]} renk="#3a3a38" cizgi={0} golgeAt={false} />)}
		</group>
		<group position={[ww / 2 + bosluk, 0, z]} rotation={[0, -Math.PI * u, 0]}>
			<group position={[lw / 2, 0, 0]} scale={panelOlcek}><KepenkKanadi3D w={lw} h={wh} tur={s.panel} lamelYon={s.lamelYon} /></group>
			{hareketli ? [wh * .2, wh * .72].map((y) => <Kutu key={y} b={[.08, .16, .13]} k={[0, y, -.02]} renk="#4b4c49" cizgi={.25} />) : [wh * .15, wh * .85].map((y) => <Kutu key={y} b={[.035, .035, .02]} k={[lw * .5, y, .075]} renk="#3a3a38" cizgi={0} golgeAt={false} />)}
		</group>
		{/* İç tekstil hacim değil, cam arkasındaki ince yüzeydir; cephe bloğuyla sahte çarpışma üretmez. */}
		{/* stor: camın üst yarısını örten açık kahve perde, alt ucunda çubuk */}
		{pencere && s.icKapama === 'stor' ? <><Kutu b={[ww - .16, wh * .55, .012]} k={[0, wh * .45 - .08, .085]} renk="#c9b48f" cizgi={.25} golgeAt={false} /><Kutu b={[ww - .12, .05, .03]} k={[0, wh * .45 - .12, .095]} renk="#8a6d45" cizgi={.2} golgeAt={false} /></> : null}
		{/* perde: iki yanda kalın ağır kumaş ve üstte korniş */}
		{pencere && s.icKapama === 'perde' ? <>
			<Kutu b={[ww * .3, wh - .14, .012]} k={[-ww / 2 + ww * .15 + .06, .07, .085]} renk="#9c4f3d" cizgi={.25} golgeAt={false} />
			<Kutu b={[ww * .3, wh - .14, .012]} k={[ww / 2 - ww * .15 - .06, .07, .085]} renk="#9c4f3d" cizgi={.25} golgeAt={false} />
			<Kutu b={[ww - .04, .05, .03]} k={[0, wh - .1, .1]} renk="#6b4a2f" cizgi={.2} golgeAt={false} />
		</> : null}
		{guvU > .01 ? <group scale={[guvU, 1, 1]}><Kutu b={[ww - .18, .12, .12]} k={[0, wh / 2, .42]} renk="#9b6d31" cizgi={.4} /><Kutu b={[.3, .42, .14]} k={[0, wh / 2 - .15, .44]} renk="#b98235" cizgi={.4} /></group> : null}
		{(s.ekler ?? []).map((e, i) => {
			const eu = yumusat(ara(sn, [e.t, e.t + .55], [0, 1]));
			if (eu <= .01) return null;
			return e.tur === 'firtinaPenceresi' ? <group key={i} scale={eu}><Kutu b={[ww + .16, .07, .08]} k={[0, -.08, .48]} renk="#6e91a0" cizgi={.4} /><Kutu b={[ww + .16, .07, .08]} k={[0, wh, .48]} renk="#6e91a0" cizgi={.4} /><Kutu b={[.07, wh, .08]} k={[-ww / 2 - .08, 0, .48]} renk="#6e91a0" cizgi={.4} /><Kutu b={[.07, wh, .08]} k={[ww / 2 + .01, 0, .48]} renk="#6e91a0" cizgi={.4} /></group>
				: e.tur === 'radyator' ? <group key={i} position={[0, -.95, .5]} scale={eu} userData={{denetim: {montaj: true, sinif: 'radyator'}}}>
					<Kutu b={[ww * .8, .08, .2]} renk="#b9b3a7" cizgi={.35} />
					{Array.from({length: 9}, (_, j) => <Kutu key={j} b={[ww * .8 / 9 - .03, .62, .18]} k={[-ww * .4 + (j + .5) * ww * .8 / 9, .08, 0]} renk="#d7d1c4" cizgi={.35} />)}
					{Array.from({length: 4}, (_, j) => {
						const q = ((sn - e.t) * .45 + j / 4) % 1;
						return <mesh key={'h' + j} position={[-ww * .3 + j * ww * .2, .8 + q * 1.4, .05]} userData={{denetim: {disi: true}}}><sphereGeometry args={[.06, 10, 8]} /><meshStandardMaterial color="#d96b42" emissive="#d96b42" emissiveIntensity={.25} transparent opacity={1 - q} /></mesh>;
					})}
				</group>
				: e.tur === 'tente' ? <group key={i} position={[0, wh + .18, .35]} scale={eu} rotation={[-.38, 0, 0]}><Kutu b={[ww + .55, .12, 1.0]} renk="#bd765d" cizgi={.45} /></group>
				: <group key={i} position={[0, -.15, .48]} scale={eu}><Kutu b={[ww * .55, .62, .42]} renk="#e3dfd5" cizgi={.45} />{[-.18, 0, .18].map((y) => <Kutu key={y} b={[ww * .43, .025, .04]} k={[0, .18 + y, .24]} renk="#8e948f" cizgi={0} />)}</group>;
		})}
	</group>;
};

const OlayNoktalari3D: React.FC<{sn: number; t?: number; renk: string; ters?: boolean}> = ({sn, t, renk, ters}) => {
	if (t === undefined || sn < t) return null;
	return <group>{Array.from({length: 7}, (_, i) => {
		const q = ((sn - t) * .32 + i / 7) % 1;
		const x = (ters ? 1 - q : q) * 4.6 - 2.3;
		return <mesh key={i} position={[x, 1.65 + (i % 3) * .45, 1.0]}><sphereGeometry args={[.075, 10, 8]} /><meshStandardMaterial color={renk} emissive={renk} emissiveIntensity={.18} /></mesh>;
	})}</group>;
};

const CepheModulu: React.FC<{s: Sistem; sn: number; kapat?: number; guvenlik?: number; hava?: number; yagmur?: number; x: number}> = ({s, sn, kapat, guvenlik, hava, yagmur, x}) => <group position={[x, 0, 0]}>
	<Kutu b={[5.5, 5.3, .32]} renk="#d8d1c4" cizgi={.45} denetim={{sinif: 'cephe'}} />
	<KepenkliPencere3D s={s} sn={sn} kapat={kapat} guvenlik={guvenlik} k={[0, 1.15, .18]} />
	<OlayNoktalari3D sn={sn} t={hava} renk="#4b91b1" />
	{yagmur !== undefined && sn >= yagmur ? Array.from({length: 7}, (_, i) => <Kutu key={i} b={[.035, .75, .035]} k={[-2.1 + i * .7, 4.2 + (i % 2) * .45, 1.0]} don={[0, 0, -.35]} renk="#5d9db9" cizgi={0} golgeAt={false} denetim={{disi: true}} />) : null}
</group>;

const EvKepenkleri: React.FC<{b: Bina; sn: number}> = ({b, sn}) => {
	const op = b.kepenkEkle ? yumusat(ara(sn, [b.kepenkEkle.t, b.kepenkEkle.t + .7], [0, 1])) : 1;
	const z = 3.27;
	const ust: Sistem = {...(b.ust ?? {}), icKapama: b.icKapama, ekler: b.ekler};
	const alt: Sistem = {...(b.zemin ?? {}), icKapama: b.icKapama, ekler: b.ekler};
	return <group>
		{/* Tarihi çalışan kanatlar için pencereler arası gerçek kapanma payı bırakılır. */}
		<KepenkliPencere3D s={ust} sn={sn} k={[-1.9, 3.65, z]} w={1.4} h={1.15} panelOlcek={op} />
		<KepenkliPencere3D s={ust} sn={sn} k={[1.9, 3.65, z]} w={1.4} h={1.15} panelOlcek={op} />
		<KepenkliPencere3D s={alt} sn={sn} k={[1.55, .82, z]} w={1.55} h={1.55} panelOlcek={op} />
	</group>;
};

const Bina3D: React.FC<{b: Bina; sn: number; x: number}> = ({b, sn, x}) => <group position={[x, 0, 0]} userData={{denetim: {montaj: true, kapsayan: true, sinif: 'kepenkli-bina'}}}>
	<EskiEv k={[0, 0, 0]} w={6.6} d={6.2} tip={b.stil === 'victorian' ? 'beşik' : 'kirma'} tuglaTum={b.stil === 'victorian'} />
	{/* EskiEv'in genel cephesi üstünde döneme özel, ince bir cephe yüzü. Hacim değil kaplamadır. */}
	{/* kalın kaplama yüzü: EskiEv'in kendi pencere çerçevelerini örter (Viktorya tuğlasında turuncu hayalet çerçeveler kalıyordu) */}
		<Kutu b={[6.32, 5.22, .17]} k={[0, .42, 3.185]} renk={b.stil === 'victorian' ? '#b36a52' : '#eee2c4'} cizgi={.25} golgeAt={false} />
	<Kutu b={[1.0, 2.05, .05]} k={[-1.75, .42, 3.29]} renk="#84664f" cizgi={.5} golgeAt={false} />
	{/* kolonyal çatı pencereleri: ön çatı yüzünden dışarı taşan küçük beşik çatılı kutular (EskiEv: saçak 5,7 m, eğim 0,42) */}
	{b.stil === 'kolonyal' ? [-1.6, 1.6].map((dx) => <group key={dx} position={[dx, 5.82, 2.25]} userData={{denetim: {montaj: true, sinif: 'dormer', icineGirebilir: ['cati', 'kepenkli-bina']}}}>
		<Kutu b={[1.0, .95, .9]} renk="#f4efe2" cizgi={.45} />
		<Pencere w={.5} h={.5} k={[0, .22, .45]} />
		<Kutu b={[.62, .06, .9]} k={[-.27, .95, .02]} don={[0, 0, .62]} renk={P.cati} cizgi={.4} />
		<Kutu b={[.62, .06, .9]} k={[.27, .95, .02]} don={[0, 0, -.62]} renk={P.cati} cizgi={.4} />
	</group>) : null}
	{/* kolonyal ve Gürcü kapı: iki pilaster ve üstte alınlık (classical door surround) */}
	{b.stil === 'kolonyal' || b.stil === 'gurcu' ? <group userData={{denetim: {montaj: true, sinif: 'kapi-cevresi'}}}>
		<Kutu b={[.16, 2.15, .1]} k={[-2.36, .42, 3.31]} renk="#fbf8f0" cizgi={.4} golgeAt={false} />
		<Kutu b={[.16, 2.15, .1]} k={[-1.14, .42, 3.31]} renk="#fbf8f0" cizgi={.4} golgeAt={false} />
		<Kutu b={[1.5, .2, .14]} k={[-1.75, 2.57, 3.31]} renk="#fbf8f0" cizgi={.4} golgeAt={false} />
		{b.stil === 'kolonyal' ? <Kutu b={[1.1, .1, .12]} k={[-1.75, 2.83, 3.31]} renk="#fbf8f0" cizgi={.4} golgeAt={false} /> : null}
	</group> : null}
	<EvKepenkleri b={b} sn={sn} />
</group>;

const Kesit3D: React.FC<{s: Sistem; sn: number; kapat?: number; icNesne?: AciklikSistemiP['icNesne']}> = ({s, sn, kapat, icNesne}) => <group>
	{/* kesilmiş duvar ve döşeme, iç/dış ilişkisini mekânsal olarak gösterir */}
	<Kutu b={[7.8, .18, 5.8]} k={[0, 0, -.8]} renk={P.kilKoyu} cizgi={.4} />
	<Kutu b={[2.4, 5.5, .35]} k={[-2.75, .18, 0]} renk="#d8d1c4" cizgi={.5} />
	<Kutu b={[2.4, 5.5, .35]} k={[.35, .18, 0]} renk="#d8d1c4" cizgi={.5} />
	<KepenkliPencere3D s={s} sn={sn} kapat={kapat} k={[-1.2, 1.25, .2]} />
	<Kutu b={[.2, 5.4, 5.2]} k={[2.6, .18, -2.4]} renk="#e6e0d5" cizgi={.35} opak={.55} />
	{icNesne === 'koltuk' ? <group userData={{denetim: {montaj: true, sinif: 'mobilya'}}}><Kutu b={[2.2, .7, 1.0]} k={[.8, .18, -2.5]} renk="#807469" cizgi={.35} /><Kutu b={[2.2, .8, .25]} k={[.8, .78, -3.0]} renk="#807469" cizgi={.35} /></group> : icNesne === 'dolap' ? <Kutu b={[1.5, 2.4, .7]} k={[1.0, .18, -3.2]} renk="#807469" cizgi={.35} /> : null}
</group>;

/** Kalıp üretimi: çelik kalıbın iki yarısı (iç yüzlerinde lamel oyukları) kapalı başlar; t'de yanlara açılır ve
 *  ortada tek parça dökülmüş, lamelleri yalnız yüzeyde kabartma olan plastik kanat öne çıkar. */
const Uretim3D: React.FC<{sn: number; t?: number; enjeksiyon?: number; soguma?: number}> = ({sn, t, enjeksiyon, soguma}) => {
	const u = t === undefined ? 1 : yumusat(ara(sn, [t, t + 1.8], [0, 1]));
	// enjeksiyon: üstteki memeden sıcak (turuncu) plastik kapalı kalıbın boşluğuna akar, boşluk alttan dolar;
	// soğuma: dolu parça turuncudan kanadın gri-yeşiline döner. İkisi de kalıp açılmadan (kaliplama.t) önce.
	const enjU = enjeksiyon === undefined ? 1 : ara(sn, [enjeksiyon, enjeksiyon + 3], [0, 1]);
	const sogU = soguma === undefined ? (enjeksiyon === undefined ? 1 : 0) : ara(sn, [soguma, soguma + 2.2], [0, 1]);
	const dokum = enjeksiyon !== undefined && u < .05;
	const sicak = new THREE.Color('#e8732c').lerp(new THREE.Color('#7d8f86'), sogU);
	const ac = .95 + u * 2.2;
	const kalipYari = (yon: 1 | -1) => <group position={[yon * ac, .3, 0]}>
		<Kutu b={[1.0, 4.3, 2.6]} renk="#8b9397" cizgi={.55} />
		{Array.from({length: 9}, (_, i) => <Kutu key={i} b={[.05, .1, 1.5]} k={[-yon * .53, .45 + i * .38, 0]} renk="#5d666a" cizgi={0} golgeAt={false} />)}
	</group>;
	return <group>
		{/* pres tablası: kalıp ve kanat havada durmaz */}
		<Kutu b={[7.4, .3, 5.6]} k={[0, 0, .9]} renk="#b8b4ab" cizgi={.4} />
		<group userData={{denetim: {montaj: true, sinif: 'kalip'}}}>{kalipYari(-1)}{kalipYari(1)}</group>
		{/* enjeksiyon memesi ve kalıp boşluğundaki dolum */}
		{enjeksiyon !== undefined ? <group userData={{denetim: {montaj: true, sinif: 'enjeksiyon'}}}>
			<Kutu b={[.5, .8, .5]} k={[0, 4.7, 0]} renk="#5d666a" cizgi={.45} />
			<Kutu b={[.16, .35, .16]} k={[0, 4.35, 0]} renk="#3f4548" cizgi={.3} />
			{dokum && enjU > 0 && enjU < 1 ? <Kutu b={[.1, 4.05 - (.3 + 3.4 * enjU), .1]} k={[0, .3 + 3.4 * enjU, .02]} renk="#e8732c" cizgi={0} golgeAt={false} denetim={{disi: true}} /> : null}
			{dokum && enjU > .01 ? <mesh position={[0, .3 + 1.7 * enjU, 0]} userData={{denetim: {disi: true}}}>
				<boxGeometry args={[.82, 3.4 * enjU, .32]} />
				<meshStandardMaterial color={sicak} emissive={sicak} emissiveIntensity={.35 * (1 - sogU)} roughness={.6} />
			</mesh> : null}
		</group> : null}
		{!dokum ? <group position={[0, .3, .2 + u * 2.4]} scale={.4 + .6 * u} userData={{denetim: {montaj: true, sinif: 'kanat'}}}><KepenkKanadi3D w={1.25} h={3.4} tur="kalip" renk="#7d8f86" /></group> : null}
	</group>;
};

/** Etiket çapaları (dünya koordinatı). Cephe modülü: pencere 2,25 × 3,05, alt kenarı 1,15 m'de, modül x'te. */
const modulX = (mod: string, i: number, n: number) => (mod === 'kesit' ? -1.2 : n === 1 ? 0 : -3.4 + i * 6.8);
const acikCapa = (mod: string, s: Sistem | undefined, x: number, n: string): V3 => {
	const ww = 2.25, wh = 3.05, y0 = mod === 'kesit' ? 1.25 : 1.15;
	const bosluk = s?.bosluk ?? .08;
	const lw = ww * (s?.genislikOrani ?? .5);
	if (n === 'kepenk') return [x - ww / 2 - bosluk - lw / 2, y0 + wh * .62, .62];
	if (n === 'bosluk') return [x - ww / 2 - bosluk / 2, y0 + wh * .35, .3];
	if (n === 'mentese') return [x - ww / 2 - bosluk, y0 + wh * .72, .55];
	if (n === 'ek') return [x, y0 - .2, .95];
	if (n === 'duvar') return [x + ww / 2 + .7, y0 + wh + .3, .2];
	return [x, y0 + wh * .5, .3];
};
const binaCapa = (bx: number, n: string): V3 => {
	if (n === 'zemin-kepenk') return [bx + 1.55 - .78 - .25, 1.4, 3.6];
	if (n === 'ust-kepenk') return [bx - 1.9 - .7 - .25, 4.25, 3.6];
	if (n === 'cati-penceresi') return [bx - 1.6, 6.35, 2.8];
	if (n === 'klasik-kapi') return [bx - 1.75, 2.7, 3.5];
	return [bx, 4.9, 3.5];
};

export const AciklikSistemi3D: SahneBilesen<AciklikSistemiP> = ({sn, sure, p, kamera}) => {
	const yazi = useYazi();
	const mod = p.mod ?? 'cephe';
	const sistemler = p.sistemler.slice(0, 2);
	const kapat = p.kapat?.t;
	const sahneKamera = mod === 'bina' ? ((p.binalar ?? []).length > 1 ? kameraBina : kameraBinaTek) : mod === 'uretim' ? kameraUretim : mod === 'kesit' ? kameraKesit : kameraCephe;
	return <AbsoluteFill>
		<Sahne3D sn={sn} ust={(_an, izd) => {
			const op = (t: number, bitis?: number) => yumusat(ara(sn, [t, t + .45], [0, 1])) * (bitis === undefined ? 1 : ara(sn, [bitis, bitis + .4], [1, 0]));
			if (mod === 'bina') {
				const binalar = (p.binalar ?? []).slice(0, 2);
				const bx = (i: number) => (binalar.length === 1 ? 0 : BINA_X[i]);
				return <>
					{binalar.map((b, i) => {
						if (!b.etiket) return null;
						const n = izd([bx(i), 0, 4.6]);
						return <div key={'b' + i} style={{position: 'absolute', left: n.x - 260, width: 520, top: n.y + 14, textAlign: 'center', fontFamily: yazi, fontSize: 32, fontWeight: 800, color: PAFTA.grafit, letterSpacing: 1, opacity: ara(sn, [.4, .9], [0, 1])}}>{b.etiket}</div>;
					})}
					{(p.cepheEtiketleri ?? []).map((e, i) => {
						const n = izd(binaCapa(bx(Math.min(binalar.length - 1, e.bina ?? 0)), e.n));
						return <Etiket key={'c' + i} x={n.x} y={n.y} metin={e.metin} op={op(e.t)} yon={i % 2 ? 'sag' : 'sol'} uzak={110} boy={30} kutu />;
					})}
				</>;
			}
			const sis = p.sistemler.slice(0, 2);
			const ekCapa = (tur: string, x: number): V3 => {
				const y0 = mod === 'kesit' ? 1.25 : 1.15;
				if (tur === 'firtinaPenceresi') return [x + 1.2, y0 + 2.6, .55];
				if (tur === 'tente') return [x + 1.3, y0 + 3.3, .8];
				if (tur === 'klimaUnitesi') return [x + .62, y0 + .2, .9];
				return [x - .45, y0 - .55, .65];
			};
			return <>
				{mod !== 'kesit' ? sis.map((s0, k) => {
					if (!s0.etiket) return null;
					const n = izd([modulX(mod, k, sis.length), .35, .6]);
					return <div key={'s' + k} style={{position: 'absolute', left: n.x - 240, width: 480, top: n.y - 10, textAlign: 'center', fontFamily: yazi, fontSize: 30, fontWeight: 800, letterSpacing: 1, color: PAFTA.grafit, opacity: ara(sn, [.3, .8], [0, 1])}}><span style={{padding: '3px 12px', background: 'rgba(250,249,246,.9)'}}>{s0.etiket}</span></div>;
				}) : null}
				{sis.flatMap((s0, k) => (s0.ekler ?? []).filter((e) => e.etiket).map((e, j) => {
					const n = izd(ekCapa(e.tur, modulX(mod, k, sis.length)));
					return <Etiket key={'e' + k + j} x={n.x} y={n.y} metin={e.etiket!} op={op(e.t + .3)} yon={e.tur === 'radyator' ? 'sol' : 'sag'} uzak={70 + (j % 2) * 30} boy={26} kutu />;
				}))}
				{(p.etiketler ?? []).map((e, i) => {
				const k = Math.min(sis.length - 1, e.sistem ?? 0);
				const n = izd(acikCapa(mod, sis[k], modulX(mod, k, sis.length), e.n));
				return <Etiket key={i} x={n.x} y={n.y} metin={e.metin} op={op(e.t, e.bitis)} yon={e.yon ?? (sis.length > 1 ? (k === 0 ? 'sol' : 'sag') : e.n === 'kepenk' || e.n === 'bosluk' || e.n === 'mentese' ? 'sol' : 'sag')} uzak={120} boy={30} kutu />;
				})}
			</>;
		}} kamera={kamera ?? sahneKamera.map((k, i, a) => ({...k, t: i === a.length - 1 ? Math.max(sure, k.t) : k.t}))} golgeAlan={mod === 'bina' ? 20 : 12} zemin={mod !== 'cephe'}>
			{mod === 'bina' ? (p.binalar ?? []).slice(0, 2).map((b, i, a) => <Bina3D key={i} b={b} sn={sn} x={a.length === 1 ? 0 : BINA_X[i]} />) : null}
			{mod === 'cephe' || mod === 'etki' ? sistemler.map((s, i, a) => <CepheModulu key={i} s={s} sn={sn} kapat={p.kapat && (p.kapat.sistem === undefined || p.kapat.sistem === i) ? kapat : undefined} guvenlik={p.guvenlik?.t} hava={p.hava?.t} yagmur={p.yagmur?.t} x={a.length === 1 ? 0 : -3.4 + i * 6.8} />) : null}
			{mod === 'kesit' ? <Kesit3D s={sistemler[0]} sn={sn} kapat={kapat} icNesne={p.icNesne} /> : null}
			{mod === 'kesit' ? <><OlayNoktalari3D sn={sn} t={p.hava?.t} renk="#4b91b1" /> <OlayNoktalari3D sn={sn} t={p.isi?.t} renk="#d96b42" ters /></> : null}
			{mod === 'uretim' ? <Uretim3D sn={sn} t={p.kaliplama?.t} enjeksiyon={p.enjeksiyon?.t} soguma={p.soguma?.t} /> : null}
			{mod === 'etki' && p.darbe ? (() => {
				const n = sistemler.length;
				// hedef: kapanmayan açıklık (kapat başka sistemdeyse o değil)
				const hedef = p.kapat?.sistem === 0 && n > 1 ? 1 : 0;
				const hx = n === 1 ? 0 : -3.4 + hedef * 6.8;
				const du = ara(sn, [p.darbe.t, p.darbe.t + .7], [0, 1]);
				const vur = sn >= p.darbe.t + .7;
				const bx = hx - 4.5 + du * 4.5, by = 4.2 - du * 1.5, bz = 7 - du * 6.45;
				return <group>
					{sn >= p.darbe.t ? <mesh position={vur ? [hx + .3, .5 + Math.max(0, 1.2 - (sn - p.darbe.t - .7) * 3), 1.2] : [bx, by, bz]} castShadow><sphereGeometry args={[.22, 18, 12]} /><meshStandardMaterial color={HATA} /></mesh> : null}
					{vur ? <group position={[hx, 2.7, .56]} userData={{denetim: {disi: true}}}>
						{[0, .9, 1.7, 2.5, 3.4, 4.3, 5.2].map((a, i) => <Kutu key={i} b={[.85 + (i % 3) * .18, .028, .012]} k={[Math.cos(a) * .42, Math.sin(a) * .42 - .014, 0]} don={[0, 0, a]} renk="#2b2b2b" cizgi={0} golgeAt={false} />)}
					</group> : null}
				</group>;
			})() : null}
		</Sahne3D>
		<Baslik metin={p.baslik} />
	</AbsoluteFill>;
};
