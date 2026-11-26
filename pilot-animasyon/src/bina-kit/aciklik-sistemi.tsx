/**
 * Genel cephe açıklığı sahnesi: pencere/kapı çevresindeki hareketli veya sabit
 * panelleri tek bir çizim dilinde anlatır. Kepenk, panjur, fırtına kapağı,
 * güneş kırıcı ve iç kapama konuları aynı mekanizmayı paylaşır.
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {SahneBilesen} from './sahneler-a';
import {Kimlik, MONO, PAFTA, RENK, ara, useYazi, yumusat} from './temel';

type PanelTur = 'lamelli' | 'tahta' | 'tahtaKusak' | 'cerceveli' | 'kalip';
type Montaj = 'menteseli' | 'sabit';
type LamelYon = 'dogru' | 'ters';
type IcKapama = 'yok' | 'perde' | 'stor' | 'kepenk';
type CepheStil = 'gurcu' | 'kolonyal' | 'garnizon' | 'victorian';
type AciklikEki = {tur: 'firtinaPenceresi' | 'tente' | 'klimaUnitesi' | 'radyator'; t: number; etiket?: string};

export type AciklikSistemiP = {
	baslik?: string;
	mod?: 'cephe' | 'bina' | 'kesit' | 'uretim' | 'etki';
	sistemler: {
		etiket?: string;
		panel?: PanelTur;
		montaj?: Montaj;
		/** Bir yaprağın pencere genişliğine oranı. Çalışan çift için 0,5. */
		genislikOrani?: number;
		lamelYon?: LamelYon;
		bolme?: number;
		icKapama?: IcKapama;
		/** Panel ile pencere kasası arasındaki çıplak cephe şeridi (m). */
		bosluk?: number;
		/** Kapalı yaprağın pencere kasası üstüne bindirmesi (m). */
		bindirme?: number;
		menteseHatti?: boolean;
		ekler?: AciklikEki[];
		koruma?: boolean;
	}[];
	binalar?: {
		etiket?: string;
		stil: CepheStil;
		zemin?: {panel?: PanelTur; montaj?: Montaj; genislikOrani?: number};
		ust?: {panel?: PanelTur; montaj?: Montaj; genislikOrani?: number};
		icKapama?: 'yok' | 'perde' | 'stor';
		ekler?: AciklikEki[];
		kepenkEkle?: {t: number};
	}[];
	cepheEtiketleri?: {t: number; bina?: number; n: 'zemin-kepenk' | 'ust-kepenk' | 'cati-penceresi' | 'klasik-kapi' | 'cikma'; metin: string}[];
	kapat?: {t: number; sistem?: number};
	hava?: {t: number};
	yagmur?: {t: number};
	gunes?: {t: number};
	isi?: {t: number};
	icNesne?: 'koltuk' | 'dolap';
	mahremiyet?: {t: number};
	guvenlik?: {t: number};
	darbe?: {t: number};
	kaliplama?: {t: number};
	/** cephe / etki / kesit: zamanlı etiketler; `sistem` = hangi açıklık (0/1), `n` = çapa. */
	etiketler?: {t: number; sistem?: number; n: 'kepenk' | 'pencere' | 'bosluk' | 'mentese' | 'ek' | 'duvar'; metin: string; bitis?: number; yon?: 'sol' | 'sag'}[];
	/** uretim: sıcak plastiğin kapalı kalıba basılması (kaliplama'dan önce). */
	enjeksiyon?: {t: number};
	/** uretim: dolu parçanın soğuyup tek parça katılaşması (enjeksiyondan sonra, kaliplama'dan önce). */
	soguma?: {t: number};
};

const KAGIT = '#eeeade';
const CIZGI = PAFTA.grafit;
const CAM = '#b9d5df';
const PANEL = '#6e7d75';
const HATA = RENK.kirmizi;

const Ok: React.FC<{x1: number; y1: number; x2: number; y2: number; renk?: string; op?: number}> = ({x1, y1, x2, y2, renk = PAFTA.mavi, op = 1}) => {
	const a = Math.atan2(y2 - y1, x2 - x1);
	const ux = Math.cos(a);
	const uy = Math.sin(a);
	return <g opacity={op} stroke={renk} fill="none" strokeWidth={5} strokeLinecap="round"><line x1={x1} y1={y1} x2={x2} y2={y2} /><path d={`M ${x2 - ux * 24 - uy * 11} ${y2 - uy * 24 + ux * 11} L ${x2} ${y2} L ${x2 - ux * 24 + uy * 11} ${y2 - uy * 24 - ux * 11}`} /></g>;
};

const PanelYuz: React.FC<{x: number; y: number; w: number; h: number; tur: PanelTur; yon: LamelYon; op?: number; ayna?: boolean}> = ({x, y, w, h, tur, yon, op = 1, ayna}) => {
	const slat = Math.max(5, Math.floor(h / 24));
	return <g opacity={op} transform={ayna ? `translate(${2 * x + w} 0) scale(-1 1)` : undefined}>
		<rect x={x} y={y} width={w} height={h} rx={5} fill={tur === 'kalip' ? '#77858d' : PANEL} stroke={CIZGI} strokeWidth={4} />
		{tur === 'tahta' || tur === 'tahtaKusak' ? <>{Array.from({length: 3}, (_, i) => <line key={i} x1={x + ((i + 1) * w) / 4} y1={y + 8} x2={x + ((i + 1) * w) / 4} y2={y + h - 8} stroke="#d6ddd7" strokeWidth={3} />)}{tur === 'tahtaKusak' ? <><rect x={x + 5} y={y + h * 0.22} width={w - 10} height={Math.max(10, h * 0.08)} fill="#53625b" stroke={CIZGI} strokeWidth={2} /><rect x={x + 5} y={y + h * 0.7} width={w - 10} height={Math.max(10, h * 0.08)} fill="#53625b" stroke={CIZGI} strokeWidth={2} /></> : null}</> : null}
		{tur === 'cerceveli' ? <><rect x={x + 13} y={y + 15} width={w - 26} height={(h - 44) / 2} fill="none" stroke="#d6ddd7" strokeWidth={5} /><rect x={x + 13} y={y + 29 + (h - 44) / 2} width={w - 26} height={(h - 44) / 2} fill="none" stroke="#d6ddd7" strokeWidth={5} /></> : null}
		{tur === 'lamelli' || tur === 'kalip' ? Array.from({length: slat}, (_, i) => {
			const yy = y + 14 + (i * (h - 28)) / Math.max(1, slat - 1);
			const d = yon === 'dogru' ? 5 : -5;
			return <line key={i} x1={x + 11} y1={yy - d} x2={x + w - 11} y2={yy + d} stroke="#d5ddd7" strokeWidth={tur === 'kalip' ? 6 : 4} />;
		}) : null}
		{tur === 'kalip' ? <rect x={x + 8} y={y + 8} width={w - 16} height={h - 16} fill="none" stroke="#4e5c63" strokeWidth={3} /> : null}
	</g>;
};

const Aciklik: React.FC<{cx: number; s: AciklikSistemiP['sistemler'][number]; sn: number; kapat?: AciklikSistemiP['kapat']; index: number; hava?: number; yagmur?: number; darbe?: number; guvenlik?: number}> = ({cx, s, sn, kapat, index, hava, yagmur, darbe, guvenlik}) => {
	const winW = 300;
	const winH = 410;
	const x = cx - winW / 2;
	const y = 235;
	const oran = s.genislikOrani ?? 0.34;
	const leafW = winW * oran;
	const bindPx = (s.bindirme ?? 0) * 110;
	const kapanir = kapat && (kapat.sistem === undefined || kapat.sistem === index);
	const u = kapanir ? yumusat(ara(sn, [kapat.t, kapat.t + 1.5], [0, 1])) : 0;
	const hareket = s.montaj === 'sabit' ? 0 : u;
	const gorW = Math.max(10, leafW * (1 - hareket));
	const boslukPx = (s.bosluk ?? 0.08) * 110;
	const solX = x - 17 - boslukPx - leafW + hareket * (leafW + boslukPx + winW / 2 - leafW);
	const sagX = x + winW + 17 + boslukPx - hareket * (boslukPx + winW / 2);
	const kapaliW = oran >= 0.48 ? winW / 2 + bindPx : leafW;
	const kapananSol = oran >= 0.48 ? x - bindPx : x + winW / 2 - leafW;
	const kapananSag = x + winW / 2;
	const px1 = hareket > 0.02 ? kapananSol : solX;
	const px2 = hareket > 0.02 ? kapananSag : sagX;
	const pw = hareket > 0.02 ? kapaliW : gorW;
	const bosluk = Math.max(0, winW - leafW * 2);
	const tur = s.panel ?? 'lamelli';
	const yon = s.lamelYon ?? 'dogru';
	const yagOp = yagmur === undefined ? 0 : yumusat(ara(sn, [yagmur, yagmur + 0.6], [0, 1]));
	const havaOp = hava === undefined ? 0 : yumusat(ara(sn, [hava, hava + 0.6], [0, 1]));
	const darbeU = darbe === undefined ? 0 : yumusat(ara(sn, [darbe, darbe + 0.55], [0, 1]));
	const korundu = Boolean(s.koruma && kapanir && kapat && darbe !== undefined && kapat.t < darbe && u > 0.8 && oran >= 0.48);
	const guvOp = guvenlik === undefined ? 0 : yumusat(ara(sn, [guvenlik, guvenlik + 0.5], [0, 1]));
	const ek = (tur: AciklikEki['tur']) => s.ekler?.find((e) => e.tur === tur);
	const ekOp = (e?: AciklikEki) => e ? yumusat(ara(sn, [e.t, e.t + 0.55], [0, 1])) : 0;
	const firtina = ek('firtinaPenceresi');
	const tente = ek('tente');
	const klima = ek('klimaUnitesi');
	return <g>
		<rect x={cx - 290} y={155} width={580} height={610} rx={8} fill="#d8d1c4" stroke={CIZGI} strokeWidth={4} />
		<path d={`M ${cx - 290} 190 H ${cx + 290}`} stroke="#bcb3a5" strokeWidth={3} />
		<rect x={x - 17} y={y - 17} width={winW + 34} height={winH + 34} fill="#f8f6ef" stroke={CIZGI} strokeWidth={5} />
		<rect x={x} y={y} width={winW} height={winH} fill={CAM} stroke={CIZGI} strokeWidth={4} />
		{Array.from({length: Math.max(1, s.bolme ?? 2) - 1}, (_, i) => <line key={i} x1={x + ((i + 1) * winW) / (s.bolme ?? 2)} y1={y} x2={x + ((i + 1) * winW) / (s.bolme ?? 2)} y2={y + winH} stroke="#f8f6ef" strokeWidth={8} />)}
		<line x1={x} y1={y + winH / 2} x2={x + winW} y2={y + winH / 2} stroke="#f8f6ef" strokeWidth={8} />
		{s.icKapama === 'perde' ? <><path d={`M ${x + 8} ${y + 5} Q ${x + 54} ${y + 100} ${x + 22} ${y + winH}`} fill="#d9c8a8" opacity={0.8} /><path d={`M ${x + winW - 8} ${y + 5} Q ${x + winW - 54} ${y + 100} ${x + winW - 22} ${y + winH}`} fill="#d9c8a8" opacity={0.8} /></> : null}
		{s.icKapama === 'stor' ? <rect x={x + 10} y={y + 10} width={winW - 20} height={winH * 0.7} fill="#e1d9c8" opacity={0.88} /> : null}
		<PanelYuz x={px1} y={y} w={pw} h={winH} tur={tur} yon={yon} />
		<PanelYuz x={px2} y={y} w={pw} h={winH} tur={tur} yon={yon} ayna />
		{s.montaj === 'sabit' && u > 0.02 ? <g opacity={0.75 * u} stroke={HATA} strokeWidth={5} strokeDasharray="14 10" fill="none"><rect x={kapananSol} y={y} width={kapaliW} height={winH} /><rect x={kapananSag} y={y} width={kapaliW} height={winH} /><path d={`M ${x - 17} ${y + winH / 2} Q ${x + winW * 0.05} ${y + winH / 2 - 90} ${kapananSol + kapaliW} ${y + winH / 2}`} /><path d={`M ${x + winW + 17} ${y + winH / 2} Q ${x + winW * 0.95} ${y + winH / 2 - 90} ${kapananSag} ${y + winH / 2}`} /></g> : null}
		{s.menteseHatti ? <><line x1={x - 17} y1={y - 15} x2={x - 17} y2={y + winH + 15} stroke={HATA} strokeWidth={4} strokeDasharray="12 9" /><line x1={x + winW + 17} y1={y - 15} x2={x + winW + 17} y2={y + winH + 15} stroke={HATA} strokeWidth={4} strokeDasharray="12 9" /></> : null}
		{boslukPx > 2 && !(u > 0.7 && bindPx > 0) ? <><rect x={x - 17 - boslukPx} y={y} width={boslukPx} height={winH} fill="#e8b45d" opacity={0.45} /><rect x={x + winW + 17} y={y} width={boslukPx} height={winH} fill="#e8b45d" opacity={0.45} /></> : null}
		{u > 0.7 && bosluk > 2 ? <rect x={cx - bosluk / 2} y={y} width={bosluk} height={winH} fill={HATA} opacity={0.28} stroke={HATA} strokeWidth={4} strokeDasharray="13 9" /> : null}
		{u > 0.7 && bosluk > 2 ? <text x={cx} y={y + winH / 2} textAnchor="middle" fill={HATA} fontFamily={MONO} fontSize={24} fontWeight={700}>EXPOSED GLASS</text> : null}
		{s.montaj === 'sabit' ? <><circle cx={solX + 12} cy={y + 18} r={5} fill={HATA} /><circle cx={sagX + leafW - 12} cy={y + 18} r={5} fill={HATA} /></> : <><line x1={x - 19} y1={y + 25} x2={x - 19} y2={y + winH - 25} stroke={CIZGI} strokeWidth={7} /><line x1={x + winW + 19} y1={y + 25} x2={x + winW + 19} y2={y + winH - 25} stroke={CIZGI} strokeWidth={7} /></>}
		{s.icKapama === 'kepenk' ? <><rect x={x + 18} y={y + 18} width={winW - 36} height={winH - 36} fill="#e4d5b7" opacity={0.83} stroke={CIZGI} strokeWidth={4} /><line x1={cx} y1={y + 18} x2={cx} y2={y + winH - 18} stroke={CIZGI} strokeWidth={5} /><text x={cx} y={y + winH / 2} textAnchor="middle" fill={CIZGI} fontFamily={MONO} fontSize={22}>INTERIOR SHUTTERS</text><text x={x - 70} y={y - 38} textAnchor="middle" fill={CIZGI} fontFamily={MONO} fontSize={18}>STREET</text><text x={x + winW + 75} y={y - 38} textAnchor="middle" fill={CIZGI} fontFamily={MONO} fontSize={18}>ROOM</text></> : null}
		{firtina ? <g opacity={ekOp(firtina)}><rect x={x - 7} y={y - 7} width={winW + 14} height={winH + 14} fill={CAM} fillOpacity={0.18} stroke={PAFTA.mavi} strokeWidth={7} /><text x={x + 14} y={y + 92} fill={PAFTA.mavi} fontFamily={MONO} fontSize={16} transform={`rotate(-90 ${x + 14} ${y + 92})`}>{firtina.etiket ?? 'STORM SASH'}</text></g> : null}
		{tente ? <g opacity={ekOp(tente)}><path d={`M ${x - 35} ${y - 30} L ${x + winW + 35} ${y - 30} L ${x + winW - 5} ${y + 48} L ${x + 5} ${y + 48} Z`} fill="#bd765d" stroke={CIZGI} strokeWidth={5} /><path d={`M ${x + 5} ${y + 48} L ${x + winW - 5} ${y + 48} L ${x + winW - 35} ${y + 165} L ${x + 35} ${y + 165} Z`} fill="#3e4a50" opacity={0.18} /><text x={cx} y={y + 16} textAnchor="middle" fill="#fffaf2" fontFamily={MONO} fontSize={18} fontWeight={700}>{tente.etiket ?? 'AWNING'}</text></g> : null}
		{klima ? <g opacity={ekOp(klima)}><rect x={cx - 58} y={y + winH - 68} width={116} height={82} fill="#e3dfd5" stroke={CIZGI} strokeWidth={5} /><g stroke="#8e948f" strokeWidth={3}>{Array.from({length: 4}, (_, i) => <line key={i} x1={cx - 42} y1={y + winH - 51 + i * 11} x2={cx + 42} y2={y + winH - 51 + i * 11} />)}</g><text x={cx} y={y + winH + 5} textAnchor="middle" fill={CIZGI} fontFamily={MONO} fontSize={14} fontWeight={700}>{klima.etiket ?? 'WINDOW AC'}</text></g> : null}
		{havaOp > 0 && tur === 'lamelli' ? <><Ok x1={cx - 90} y1={y + winH + 74} x2={cx - 30} y2={y + winH - 25} op={havaOp} /><Ok x1={cx + 20} y1={y + winH - 25} x2={cx + 90} y2={y + winH + 74} op={havaOp} /></> : null}
		{yagOp > 0 ? Array.from({length: 6}, (_, i) => <Ok key={i} x1={cx - 180 + i * 70} y1={y - 90} x2={cx - 140 + i * 70} y2={y - 20} renk={PAFTA.mavi} op={yagOp} />) : null}
		{darbeU > 0 ? <><line x1={cx - 360 + 235 * darbeU} y1={y + 185} x2={cx - 300 + 235 * darbeU} y2={y + 185} stroke={HATA} strokeWidth={13} strokeLinecap="round" /><path d={`M ${cx - 300 + 235 * darbeU} ${y + 185} l -24 -15 v 30 z`} fill={HATA} />{!korundu && darbeU > 0.9 ? <><path d={`M ${cx} ${y + 170} l -42 -34 m 42 34 l 48 -38 m -48 38 l -18 55 m 18 -55 l 50 34 m -50 -34 l 7 -68`} stroke={HATA} strokeWidth={5} /><text x={cx} y={y + 285} textAnchor="middle" fill={HATA} fontFamily={MONO} fontSize={22} fontWeight={700}>GLASS BROKEN</text></> : darbeU > 0.9 ? <text x={cx} y={y + 285} textAnchor="middle" fill="#2f705e" fontFamily={MONO} fontSize={22} fontWeight={700}>PANEL HIT — GLASS INTACT</text> : null}</> : null}
		{guvOp > 0 ? <g opacity={guvOp}><rect x={cx - 92} y={y + winH / 2 - 12} width={184} height={24} rx={8} fill="#a87832" stroke={CIZGI} strokeWidth={4} /><rect x={cx - 18} y={y + winH / 2 - 42} width={36} height={55} rx={10} fill="#c7923d" stroke={CIZGI} strokeWidth={4} /><path d={`M ${cx - 10} ${y + winH / 2 - 42} v -20 q 10 -18 20 0 v 20`} fill="none" stroke={CIZGI} strokeWidth={6} /><text x={cx} y={y + winH / 2 + 54} textAnchor="middle" fill="#2f705e" fontFamily={MONO} fontSize={20} fontWeight={700}>BARRED FROM INSIDE</text></g> : null}
		<text x={cx} y={715} textAnchor="middle" fill={CIZGI} fontSize={31} fontWeight={700}>{s.etiket ?? (s.montaj === 'sabit' ? 'FIXED' : 'WORKING')}</text>
		<text x={cx} y={750} textAnchor="middle" fill={oran < 0.48 ? HATA : CIZGI} fontFamily={MONO} fontSize={22}>{Math.round(oran * 100)}% EACH LEAF</text>
	</g>;
};

const Kesit: React.FC<{s: AciklikSistemiP['sistemler'][number]; sn: number; hava?: number; yagmur?: number; gunes?: number; isi?: number; kapat?: number; icNesne?: AciklikSistemiP['icNesne']; mahremiyet?: number}> = ({s, sn, hava, yagmur, gunes, isi, kapat, icNesne, mahremiyet}) => {
	const yon = s.lamelYon ?? 'dogru';
	const kati = s.panel !== 'lamelli';
	const closeU = kapat === undefined ? 1 : yumusat(ara(sn, [kapat, kapat + 1.2], [0, 1]));
	const opH = hava === undefined ? 0 : yumusat(ara(sn, [hava, hava + 0.5], [0, 1]));
	const opY = yagmur === undefined ? 0 : yumusat(ara(sn, [yagmur, yagmur + 0.5], [0, 1]));
	const opG = gunes === undefined ? 0 : yumusat(ara(sn, [gunes, gunes + 0.5], [0, 1]));
	const opI = isi === undefined ? 0 : yumusat(ara(sn, [isi, isi + 0.5], [0, 1]));
	const opM = mahremiyet === undefined ? 0 : yumusat(ara(sn, [mahremiyet, mahremiyet + 0.5], [0, 1]));
	return <g>
		<rect x={470} y={190} width={980} height={580} fill="#d8d1c4" stroke={CIZGI} strokeWidth={5} />
		<rect x={860} y={190} width={200} height={580} fill={CAM} opacity={0.65} stroke={CIZGI} strokeWidth={4} />
		{kati ? <g><rect x={760 + (1 - closeU) * 470} y={220} width={400} height={520} rx={8} fill="#78858b" stroke={CIZGI} strokeWidth={6} />{s.panel === 'kalip' ? Array.from({length: 8}, (_, i) => <line key={i} x1={800 + (1 - closeU) * 470} y1={275 + i * 58} x2={1120 + (1 - closeU) * 470} y2={285 + i * 58} stroke="#aeb8b5" strokeWidth={10} />) : null}</g> : Array.from({length: 8}, (_, i) => {
			const y = 250 + i * 62;
			const d = yon === 'dogru' ? 38 : -38;
			return <line key={i} x1={760} y1={y - d / 2} x2={1160} y2={y + d / 2} stroke={PANEL} strokeWidth={20} strokeLinecap="round" />;
		})}
		{opH > 0 ? Array.from({length: 4}, (_, i) => <Ok key={i} x1={650} y1={300 + i * 95} x2={kati && closeU > 0.7 ? 748 : 1260} y2={kati ? 300 + i * 95 : 340 + i * 95} renk={kati && closeU > 0.7 ? HATA : PAFTA.mavi} op={opH} />) : null}
		{opY > 0 ? Array.from({length: 5}, (_, i) => <Ok key={i} x1={660 + i * 130} y1={130} x2={720 + i * 130} y2={225} op={opY} />) : null}
		{icNesne ? <g fill="#786e62" opacity={0.9}>{icNesne === 'koltuk' ? <><rect x={1260} y={600} width={250} height={105} rx={25} /><rect x={1290} y={550} width={190} height={95} rx={30} /></> : <rect x={1280} y={420} width={210} height={285} rx={8} />}</g> : null}
		{opG > 0 ? <><circle cx={540} cy={270} r={58} fill="#e8b45d" opacity={0.9 * opG} /><line x1={585} y1={305} x2={kati && closeU > 0.7 ? 748 : 1370} y2={470} stroke="#e8b45d" strokeWidth={12} opacity={opG} /><line x1={kati && closeU > 0.7 ? 748 : 1370} y1={470} x2={kati && closeU > 0.7 ? 748 : 1420} y2={470} stroke={kati && closeU > 0.7 ? HATA : '#e8b45d'} strokeWidth={6} opacity={opG} /></> : null}
		{opI > 0 ? Array.from({length: closeU > 0.7 ? 3 : 9}, (_, i) => <circle key={i} cx={650 + (i % 5) * 120} cy={560 + Math.floor(i / 5) * 55} r={10} fill="#d96b42" opacity={opI * (closeU > 0.7 ? 0.45 : 0.9)} />) : null}
		{opM > 0 ? <g opacity={opM}><path d="M 520 520 q 34 -28 68 0 q -34 28 -68 0 Z" fill="none" stroke={HATA} strokeWidth={5} /><circle cx={554} cy={520} r={10} fill={HATA} /><line x1={590} y1={520} x2={748} y2={520} stroke={HATA} strokeWidth={5} strokeDasharray="14 9" /><line x1={748} y1={498} x2={748} y2={542} stroke={HATA} strokeWidth={8} /><text x={610} y={565} fill={HATA} fontFamily={MONO} fontSize={18}>SIGHT LINE BLOCKED</text></g> : null}
		<text x={1390} y={750} textAnchor="middle" fill={CIZGI} fontFamily={MONO} fontSize={20}>ROOM</text>
		<text x={960} y={830} textAnchor="middle" fontFamily={MONO} fontSize={28} fill={kati || yon === 'ters' ? HATA : CIZGI}>{kati ? 'SOLID FACE — AIR AND LIGHT STOP' : yon === 'ters' ? 'LOUVERS REVERSED' : 'AIR PASSES — DIRECT SUN STOPS'}</text>
	</g>;
};

const Uretim: React.FC<{sn: number; t?: number}> = ({sn, t}) => {
	const u = t === undefined ? 0 : yumusat(ara(sn, [t, t + 1.8], [0, 1]));
	return <g>
		<rect x={290} y={220} width={520} height={500} rx={20} fill="#7d8588" stroke={CIZGI} strokeWidth={6} />
		<rect x={1110} y={220} width={520} height={500} rx={20} fill="#7d8588" stroke={CIZGI} strokeWidth={6} />
		<path d="M810 340 H1110 M810 600 H1110" stroke={CIZGI} strokeWidth={8} />
		<rect x={520} y={300} width={880 * u} height={340} fill="#788b83" opacity={0.9} />
		<PanelYuz x={805} y={300} w={310} h={340} tur="kalip" yon="dogru" op={u} />
		<text x={550} y={780} textAnchor="middle" fontFamily={MONO} fontSize={28} fill={CIZGI}>STEEL MOLD</text>
		<text x={1370} y={780} textAnchor="middle" fontFamily={MONO} fontSize={28} fill={CIZGI}>ONE MOLDED PIECE</text>
		<Ok x1={820} y1={470} x2={1090} y2={470} renk={HATA} op={u} />
	</g>;
};

const KucukKepenk: React.FC<{x: number; y: number; w: number; h: number; ayar?: {panel?: PanelTur; montaj?: Montaj; genislikOrani?: number}; op: number}> = ({x, y, w, h, ayar, op}) => {
	if (!ayar || op <= 0) return null;
	const oran = ayar.genislikOrani ?? 0.5;
	const pw = w * oran;
	const renk = ayar.montaj === 'sabit' ? '#78868b' : PANEL;
	const slat = ayar.panel === 'lamelli';
	const kanat = (px: number) => <g><rect x={px} y={y} width={pw} height={h} fill={renk} stroke={CIZGI} strokeWidth={3} />{slat ? Array.from({length: 5}, (_, i) => <line key={i} x1={px + 5} y1={y + 10 + i * (h - 20) / 4} x2={px + pw - 5} y2={y + 14 + i * (h - 20) / 4} stroke="#d5ddd7" strokeWidth={2} />) : <rect x={px + 6} y={y + 8} width={pw - 12} height={h - 16} fill="none" stroke="#d5ddd7" strokeWidth={2} />}</g>;
	return <g opacity={op}>{kanat(x - pw - 8)}{kanat(x + w + 8)}</g>;
};

const BinaCephe: React.FC<{cx: number; b: NonNullable<AciklikSistemiP['binalar']>[number]; sn: number; index: number; etiketler?: AciklikSistemiP['cepheEtiketleri']}> = ({cx, b, sn, index, etiketler = []}) => {
	const bw = 590;
	const bh = 500;
	const x = cx - bw / 2;
	const y = 245;
	const op = b.kepenkEkle ? yumusat(ara(sn, [b.kepenkEkle.t, b.kepenkEkle.t + 0.8], [0, 1])) : 1;
	const cikma = b.stil === 'garnizon' ? 32 : 0;
	const kapiX = cx - 42;
	const altY = y + 286;
	const ustY = y + 90;
	const pencW = 90;
	const pencH = 130;
	const xs = [x + 105, x + bw - 105 - pencW];
	const hedef: Record<string, [number, number]> = {
		'zemin-kepenk': [xs[0] - 24, altY + pencH / 2],
		'ust-kepenk': [xs[1] + pencW + 24, ustY + pencH / 2],
		'cati-penceresi': [cx, y - 46],
		'klasik-kapi': [cx, altY + 92],
		'cikma': [x - cikma, y + 250],
	};
	const ek = (tur: AciklikEki['tur']) => b.ekler?.find((e) => e.tur === tur);
	const ekOp = (e?: AciklikEki) => e ? yumusat(ara(sn, [e.t, e.t + 0.55], [0, 1])) : 0;
	const ex = xs[0];
	return <g>
		<rect x={x} y={y + 250} width={bw} height={250} fill="#d6cec0" stroke={CIZGI} strokeWidth={5} />
		<rect x={x - cikma} y={y} width={bw + cikma * 2} height={260} fill="#ddd5c7" stroke={CIZGI} strokeWidth={5} />
		<path d={`M ${x - 40} ${y} L ${cx} ${y - (b.stil === 'victorian' ? 215 : 155)} L ${x + bw + 40} ${y} Z`} fill="#77756f" stroke={CIZGI} strokeWidth={5} />
		{b.stil === 'victorian' ? <path d={`M ${x + 25} ${y + 20} H ${x + bw - 25}`} stroke="#b35f4d" strokeWidth={14} strokeDasharray="22 10" /> : null}
		{b.stil === 'kolonyal' ? [-150, 0, 150].map((dx) => <g key={dx}><path d={`M ${cx + dx - 47} ${y - 35} L ${cx + dx} ${y - 100} L ${cx + dx + 47} ${y - 35} Z`} fill="#d6cec0" stroke={CIZGI} strokeWidth={4} /><rect x={cx + dx - 25} y={y - 61} width={50} height={45} fill={CAM} stroke={CIZGI} strokeWidth={3} /></g>) : null}
		{[ustY, altY].flatMap((wy, kat) => xs.map((wx, i) => <g key={`${kat}-${i}`}><rect x={wx} y={wy} width={pencW} height={pencH} fill={CAM} stroke={CIZGI} strokeWidth={4} />{b.icKapama === 'perde' ? <><path d={`M ${wx + 5} ${wy + 4} Q ${wx + 34} ${wy + 45} ${wx + 16} ${wy + pencH - 5}`} fill="#b38d72" opacity={0.9} /><path d={`M ${wx + pencW - 5} ${wy + 4} Q ${wx + pencW - 34} ${wy + 45} ${wx + pencW - 16} ${wy + pencH - 5}`} fill="#b38d72" opacity={0.9} /></> : b.icKapama === 'stor' ? <rect x={wx + 5} y={wy + 5} width={pencW - 10} height={pencH * 0.68} fill="#d8cfbd" opacity={0.92} /> : null}<line x1={wx + pencW / 2} y1={wy} x2={wx + pencW / 2} y2={wy + pencH} stroke="#faf8f2" strokeWidth={5} /><line x1={wx} y1={wy + pencH / 2} x2={wx + pencW} y2={wy + pencH / 2} stroke="#faf8f2" strokeWidth={5} /><KucukKepenk x={wx} y={wy} w={pencW} h={pencH} ayar={kat === 0 ? b.ust : b.zemin} op={op} /></g>))}
		{ek('firtinaPenceresi') ? <g opacity={ekOp(ek('firtinaPenceresi'))}><rect x={ex - 5} y={altY - 5} width={pencW + 10} height={pencH + 10} fill={CAM} fillOpacity={0.16} stroke={PAFTA.mavi} strokeWidth={5} /><text x={ex + pencW / 2} y={altY - 13} textAnchor="middle" fill={PAFTA.mavi} fontFamily={MONO} fontSize={15}>STORM SASH</text></g> : null}
		{ek('tente') ? <g opacity={ekOp(ek('tente'))}><path d={`M ${ex - 28} ${altY - 18} H ${ex + pencW + 28} L ${ex + pencW + 8} ${altY + 30} H ${ex - 8} Z`} fill="#bd765d" stroke={CIZGI} strokeWidth={4} /><path d={`M ${ex - 8} ${altY + 30} H ${ex + pencW + 8} L ${ex + pencW - 5} ${altY + 88} H ${ex + 5} Z`} fill="#3e4a50" opacity={0.2} /></g> : null}
		{ek('klimaUnitesi') ? <g opacity={ekOp(ek('klimaUnitesi'))}><rect x={ex + 8} y={altY + pencH - 42} width={pencW - 16} height={52} fill="#e3dfd5" stroke={CIZGI} strokeWidth={4} /><path d={`M ${ex + 18} ${altY + pencH - 28} H ${ex + pencW - 18} M ${ex + 18} ${altY + pencH - 15} H ${ex + pencW - 18}`} stroke="#8e948f" strokeWidth={3} /><text x={ex + pencW / 2} y={altY + pencH + 28} textAnchor="middle" fill={CIZGI} fontFamily={MONO} fontSize={14}>AC UNIT</text></g> : null}
		<rect x={kapiX} y={altY + 15} width={84} height={205} fill="#8b6b51" stroke={CIZGI} strokeWidth={5} />
		<path d={`M ${kapiX - 22} ${altY + 18} Q ${cx} ${altY - 42} ${kapiX + 106} ${altY + 18}`} fill="none" stroke="#f5f0e6" strokeWidth={12} />
		<text x={cx} y={805} textAnchor="middle" fill={CIZGI} fontSize={30} fontWeight={700}>{b.etiket ?? b.stil.toUpperCase()}</text>
		{etiketler.filter((e) => (e.bina ?? 0) === index).map((e, i) => {
			const [tx, ty] = hedef[e.n];
			const eu = yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1]));
			return <g key={i} opacity={eu}><circle cx={tx} cy={ty} r={30} fill="none" stroke={HATA} strokeWidth={5} /><line x1={tx + 28} y1={ty - 12} x2={tx + 90} y2={ty - 55} stroke={HATA} strokeWidth={4} /><text x={tx + 98} y={ty - 58} fill={HATA} fontSize={23} fontWeight={700}>{e.metin}</text></g>;
		})}
	</g>;
};

export const AciklikSistemi: SahneBilesen<AciklikSistemiP> = ({sn, p}) => {
	const yazi = useYazi();
	const pafta = React.useContext(Kimlik) === 'pafta';
	const sistemler = p.sistemler.slice(0, 2);
	const mod = p.mod ?? 'cephe';
	return <AbsoluteFill style={{background: pafta ? PAFTA.kagit : KAGIT}}>
		{p.baslik ? <div style={{position: 'absolute', zIndex: 2, left: 170, top: 70, fontFamily: yazi, fontWeight: 800, fontSize: 42, color: CIZGI, letterSpacing: 0.4}}>{p.baslik}</div> : null}
		<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
			{mod === 'bina' ? (p.binalar ?? []).slice(0, 2).map((b, i, a) => <BinaCephe key={i} cx={a.length === 1 ? 960 : 560 + i * 800} b={b} sn={sn} index={i} etiketler={p.cepheEtiketleri} />) : mod === 'kesit' ? <Kesit s={sistemler[0]} sn={sn} hava={p.hava?.t} yagmur={p.yagmur?.t} gunes={p.gunes?.t} isi={p.isi?.t} kapat={p.kapat?.t} icNesne={p.icNesne} mahremiyet={p.mahremiyet?.t} /> : mod === 'uretim' ? <Uretim sn={sn} t={p.kaliplama?.t} /> : sistemler.map((s, i) => <Aciklik key={i} cx={sistemler.length === 1 ? 960 : 560 + i * 800} s={s} sn={sn} kapat={p.kapat} index={i} hava={p.hava?.t} yagmur={p.yagmur?.t} darbe={mod === 'etki' ? p.darbe?.t : undefined} guvenlik={p.guvenlik?.t} />)}
		</svg>
	</AbsoluteFill>;
};
