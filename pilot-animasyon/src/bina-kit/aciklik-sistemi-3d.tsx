/**
 * Cephe açıklığı kiti — gerçek Three.js geometri.
 *
 * Plan sözleşmesi eski `aciklikSistemi` ile aynıdır. Böylece daha önce yazılmış
 * storyboard'lar değişmeden 3D ev, pencere, kepenk, kesit ve üretim sahnelerine
 * dönüşür. SVG sürümü yalnız arşiv/karşılaştırma için tutulur.
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {EskiEv, Kutu, P, Pencere} from '../noki/parcalar';
import type {SahneBilesen} from './sahneler-a';
import type {AciklikSistemiP} from './aciklik-sistemi';
import {PAFTA, RENK, Sahne3D, type V3, ara, useYazi, yumusat} from './temel';

type Sistem = AciklikSistemiP['sistemler'][number];
type Bina = NonNullable<AciklikSistemiP['binalar']>[number];
type PanelTur = NonNullable<Sistem['panel']>;

const PANEL = '#66766f';
const PANEL_ACIK = '#87958e';
const HATA = RENK.kirmizi;

const kameraCephe = [
	{t: 0, p: [9.8, 5.8, 15.5] as V3, h: [0, 2.7, 0] as V3, fov: 34},
	{t: 16, p: [8.7, 5.4, 14.2] as V3, h: [0, 2.7, 0] as V3, fov: 34},
];
const kameraBina = [
	{t: 0, p: [16.5, 9.2, 22] as V3, h: [0, 3.2, 0] as V3, fov: 36},
	{t: 18, p: [14.5, 8.5, 20] as V3, h: [0, 3.2, 0] as V3, fov: 36},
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
export const KepenkKanadi3D: React.FC<{w: number; h: number; tur?: PanelTur; renk?: string}> = ({w, h, tur = 'lamelli', renk = PANEL}) => {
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
		{lamel ? Array.from({length: 10}, (_, i) => <Kutu key={i} b={[w - .14, .055, .105]} k={[0, .13 + i * (h - .26) / 9, .055]} don={[-.18, 0, 0]} renk={tur === 'kalip' ? '#aab4b0' : '#d2dcd6'} cizgi={.2} golgeAt={false} />) : null}
	</group>;
};

/** Pencere + iki kanat. Kanatlar menteşe çevresinde gerçek 3D yay çizerek kapanır. */
export const KepenkliPencere3D: React.FC<{s: Sistem; sn: number; kapat?: number; guvenlik?: number; k?: V3; olcek?: number; w?: number; h?: number; pencere?: boolean; panelOlcek?: number}> = ({s, sn, kapat, guvenlik, k = [0, 0, 0], olcek = 1, w: ww = 2.25, h: wh = 3.05, pencere = true, panelOlcek = 1}) => {
	const oran = s.genislikOrani ?? .5;
	const lw = ww * oran;
	const bosluk = s.bosluk ?? .08;
	const hareketli = s.montaj !== 'sabit';
	const u = kapat === undefined || !hareketli ? 0 : yumusat(ara(sn, [kapat, kapat + 1.5], [0, 1]));
	const guvU = guvenlik === undefined ? 0 : yumusat(ara(sn, [guvenlik, guvenlik + .55], [0, 1]));
	// Kanat yayı cephenin DIŞINDA kalır. Sağ kanat ters yönde döner; iki kanat
	// de duvarın içinden geçmeden camın üstünde buluşur.
	const z = .30;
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
			<group position={[-lw / 2, 0, 0]} scale={panelOlcek}><KepenkKanadi3D w={lw} h={wh} tur={s.panel} /></group>
			{hareketli ? [wh * .2, wh * .72].map((y) => <Kutu key={y} b={[.08, .16, .13]} k={[0, y, -.02]} renk="#4b4c49" cizgi={.25} />) : null}
		</group>
		<group position={[ww / 2 + bosluk, 0, z]} rotation={[0, -Math.PI * u, 0]}>
			<group position={[lw / 2, 0, 0]} scale={panelOlcek}><KepenkKanadi3D w={lw} h={wh} tur={s.panel} /></group>
			{hareketli ? [wh * .2, wh * .72].map((y) => <Kutu key={y} b={[.08, .16, .13]} k={[0, y, -.02]} renk="#4b4c49" cizgi={.25} />) : null}
		</group>
		{/* İç tekstil hacim değil, cam arkasındaki ince yüzeydir; cephe bloğuyla sahte çarpışma üretmez. */}
		{pencere && s.icKapama === 'stor' ? <Kutu b={[ww - .16, wh * .67, .005]} k={[0, wh * .33, .19]} renk="#d9d0bf" cizgi={.2} golgeAt={false} /> : null}
		{pencere && s.icKapama === 'perde' ? <><Kutu b={[.35, wh - .18, .005]} k={[-ww / 2 + .08, .09, .19]} renk="#c5a98e" cizgi={.15} /><Kutu b={[.35, wh - .18, .005]} k={[ww / 2 - .43, .09, .19]} renk="#c5a98e" cizgi={.15} /></> : null}
		{guvU > .01 ? <group scale={[guvU, 1, 1]}><Kutu b={[ww - .18, .12, .12]} k={[0, wh / 2, .42]} renk="#9b6d31" cizgi={.4} /><Kutu b={[.3, .42, .14]} k={[0, wh / 2 - .15, .44]} renk="#b98235" cizgi={.4} /></group> : null}
		{(s.ekler ?? []).map((e, i) => {
			const eu = yumusat(ara(sn, [e.t, e.t + .55], [0, 1]));
			if (eu <= .01) return null;
			return e.tur === 'firtinaPenceresi' ? <group key={i} scale={eu}><Kutu b={[ww + .16, .07, .08]} k={[0, -.08, .48]} renk="#6e91a0" cizgi={.4} /><Kutu b={[ww + .16, .07, .08]} k={[0, wh, .48]} renk="#6e91a0" cizgi={.4} /><Kutu b={[.07, wh, .08]} k={[-ww / 2 - .08, 0, .48]} renk="#6e91a0" cizgi={.4} /><Kutu b={[.07, wh, .08]} k={[ww / 2 + .01, 0, .48]} renk="#6e91a0" cizgi={.4} /></group>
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
	<Kutu b={[6.32, 5.22, .005]} k={[0, .42, 3.25]} renk={b.stil === 'victorian' ? '#b36a52' : '#eee2c4'} cizgi={.25} golgeAt={false} />
	<Kutu b={[1.0, 2.05, .05]} k={[-1.75, .42, 3.29]} renk="#84664f" cizgi={.5} golgeAt={false} />
	{b.stil === 'kolonyal' ? [-1.7, 0, 1.7].map((dx) => <group key={dx} position={[dx, 5.45, 1.55]} userData={{denetim: {montaj: true}}}><Kutu b={[.9, .72, .55]} renk="#eee2c4" cizgi={.4} /><Pencere w={.42} h={.38} k={[0, .16, .3]} /><Kutu b={[1.05, .1, .72]} k={[0, .72, 0]} don={[0, 0, -.45]} renk={P.cati} cizgi={.4} /></group>) : null}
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

const Uretim3D: React.FC<{sn: number; t?: number}> = ({sn, t}) => {
	const u = t === undefined ? 0 : yumusat(ara(sn, [t, t + 1.8], [0, 1]));
	const ac = (1 - u) * 2.3;
	return <group userData={{denetim: {montaj: true, sinif: 'kalip'}}}>
		<group position={[-ac, 0, 0]}><Kutu b={[.65, 4.8, 4.6]} renk="#777f82" cizgi={.55} /><Kutu b={[.18, 3.5, 1.8]} k={[.34, .65, 0]} renk="#4d5559" cizgi={.35} /></group>
		<group position={[ac, 0, 0]}><Kutu b={[.65, 4.8, 4.6]} renk="#777f82" cizgi={.55} /><Kutu b={[.18, 3.5, 1.8]} k={[-.52, .65, 0]} renk="#4d5559" cizgi={.35} /></group>
		<group position={[0, .65, 0]} rotation={[0, Math.PI / 2, 0]} scale={[u, u, u]}><KepenkKanadi3D w={1.7} h={3.5} tur="kalip" renk={PANEL_ACIK} /></group>
	</group>;
};

export const AciklikSistemi3D: SahneBilesen<AciklikSistemiP> = ({sn, sure, p, kamera}) => {
	const mod = p.mod ?? 'cephe';
	const sistemler = p.sistemler.slice(0, 2);
	const kapat = p.kapat?.t;
	const sahneKamera = mod === 'bina' ? kameraBina : mod === 'kesit' || mod === 'uretim' ? kameraKesit : kameraCephe;
	return <AbsoluteFill>
		<Sahne3D sn={sn} kamera={kamera ?? sahneKamera.map((k, i, a) => ({...k, t: i === a.length - 1 ? Math.max(sure, k.t) : k.t}))} golgeAlan={mod === 'bina' ? 20 : 12} zemin={mod !== 'cephe'}>
			{mod === 'bina' ? (p.binalar ?? []).slice(0, 2).map((b, i, a) => <Bina3D key={i} b={b} sn={sn} x={a.length === 1 ? 0 : -5.2 + i * 10.4} />) : null}
			{mod === 'cephe' || mod === 'etki' ? sistemler.map((s, i, a) => <CepheModulu key={i} s={s} sn={sn} kapat={p.kapat && (p.kapat.sistem === undefined || p.kapat.sistem === i) ? kapat : undefined} guvenlik={p.guvenlik?.t} hava={p.hava?.t} yagmur={p.yagmur?.t} x={a.length === 1 ? 0 : -3.4 + i * 6.8} />) : null}
			{mod === 'kesit' ? <Kesit3D s={sistemler[0]} sn={sn} kapat={kapat} icNesne={p.icNesne} /> : null}
			{mod === 'kesit' ? <><OlayNoktalari3D sn={sn} t={p.hava?.t} renk="#4b91b1" /> <OlayNoktalari3D sn={sn} t={p.isi?.t} renk="#d96b42" ters /></> : null}
			{mod === 'uretim' ? <Uretim3D sn={sn} t={p.kaliplama?.t} /> : null}
			{mod === 'etki' && p.darbe ? <mesh position={[-6 + yumusat(ara(sn, [p.darbe.t, p.darbe.t + .7], [0, 1])) * 5.2, 2.7, 3.0]} castShadow><sphereGeometry args={[.22, 18, 12]} /><meshStandardMaterial color={HATA} /></mesh> : null}
		</Sahne3D>
		<Baslik metin={p.baslik} />
	</AbsoluteFill>;
};
