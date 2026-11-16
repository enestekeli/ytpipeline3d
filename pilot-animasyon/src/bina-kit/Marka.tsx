/**
 * Kanal markası (The Drawing Set): blueprint logo ve banner. Videolar krem paftada kalır; logo ve banner
 * setin "basılmış kopyası" — lacivert zemin, beyaz çizgi, tek turuncu vurgu (videodaki dikiş rengi).
 * Logo 800×800 (YouTube daireye kırpar: çizim yarıçapın %78'i içinde). Banner 2560×1440 (telefon güvenli alanı
 * ortadaki 1546×423: yazı ve ev orada).
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {MONO, TEKNIK} from './temel';

const MAVI = '#1d4f8f';
const IZGARA = 'rgba(255,255,255,0.09)';
const IZGARA_KALIN = 'rgba(255,255,255,0.16)';
const BEYAZ = '#f4f7fb';
const TURUNCU = '#f5a43a';

const Izgara: React.FC<{w: number; h: number; adim: number; soluk?: number}> = ({w, h, adim, soluk = 1}) => {
	const cizgi: React.ReactNode[] = [];
	for (let x = 0, i = 0; x <= w; x += adim, i++) cizgi.push(<line key={`x${i}`} x1={x} y1={0} x2={x} y2={h} stroke={i % 5 === 0 ? IZGARA_KALIN : IZGARA} strokeWidth={i % 5 === 0 ? 2 : 1} />);
	for (let y = 0, i = 0; y <= h; y += adim, i++) cizgi.push(<line key={`y${i}`} x1={0} y1={y} x2={w} y2={y} stroke={i % 5 === 0 ? IZGARA_KALIN : IZGARA} strokeWidth={i % 5 === 0 ? 2 : 1} />);
	return <g opacity={soluk}>{cizgi}</g>;
};

/** Kesit ev çizimi: 600×520 kutuda (0,0 sol üst). k = çizgi kalınlığı ölçeği. */
const KesitEv: React.FC<{k?: number}> = ({k = 1}) => {
	const zemin = 300; // zemin çizgisi
	const x0 = 150;
	const x1 = 450;
	const catiUst = 300 - 205;
	const duvarUst = 300 - 120;
	const bodrumAlt = 440;
	const ana = 7 * k;
	const ince = 3.2 * k;
	// toprak taraması (bodrumun iki yanında, zemin altında)
	const tarama: React.ReactNode[] = [];
	for (let i = -14; i < 30; i++) {
		const a = i * 22;
		tarama.push(<line key={i} x1={a} y1={zemin + 14} x2={a + 130} y2={zemin + 144} stroke={BEYAZ} strokeOpacity={0.28} strokeWidth={2 * k} />);
	}
	// merdiven (bodrumda, solda)
	const basamak: string[] = [];
	const n = 6;
	const sx = x0 + 22;
	const sy = bodrumAlt - 8;
	for (let i = 0; i < n; i++) {
		const bx = sx + i * 22;
		const by = sy - (i + 1) * ((sy - zemin - 4) / n);
		basamak.push(`${i === 0 ? 'M' : 'L'} ${bx} ${sy - i * ((sy - zemin - 4) / n)} L ${bx} ${by} L ${bx + 22} ${by}`);
	}
	return (
		<g fill="none" strokeLinecap="round" strokeLinejoin="round">
			<defs>
				<clipPath id="toprakKirp">
					<path d={`M 0 ${zemin + 6} L 600 ${zemin + 6} L 600 ${bodrumAlt + 40} L 0 ${bodrumAlt + 40} Z M ${x0 + 10} ${zemin} L ${x0 + 10} ${bodrumAlt + 4} L ${x1 - 10} ${bodrumAlt + 4} L ${x1 - 10} ${zemin} Z`} clipRule="evenodd" />
				</clipPath>
			</defs>
			<g clipPath="url(#toprakKirp)">{tarama}</g>
			{/* zemin çizgisi */}
			<line x1={20} y1={zemin} x2={580} y2={zemin} stroke={BEYAZ} strokeWidth={ana} />
			{/* çatı + üst kat duvarları */}
			<path d={`M ${x0 - 32} ${duvarUst + 14} L 300 ${catiUst} L ${x1 + 32} ${duvarUst + 14}`} stroke={BEYAZ} strokeWidth={ana} />
			<path d={`M ${x0} ${duvarUst + 2} L ${x0} ${zemin} M ${x1} ${duvarUst + 2} L ${x1} ${zemin}`} stroke={BEYAZ} strokeWidth={ana} />
			{/* kat döşemesi + pencere */}
			<line x1={x0} y1={duvarUst + 62} x2={x1} y2={duvarUst + 62} stroke={BEYAZ} strokeWidth={ince} />
			<rect x={x0 + 40} y={duvarUst + 14} width={70} height={36} stroke={BEYAZ} strokeWidth={ince} />
			<rect x={x1 - 110} y={duvarUst + 14} width={70} height={36} stroke={BEYAZ} strokeWidth={ince} />
			<rect x={285} y={zemin - 56} width={34} height={56} stroke={BEYAZ} strokeWidth={ince} />
			{/* bodrum duvarları + temel ayakları */}
			<path d={`M ${x0} ${zemin} L ${x0} ${bodrumAlt} M ${x1} ${zemin} L ${x1} ${bodrumAlt}`} stroke={BEYAZ} strokeWidth={ana} />
			<rect x={x0 - 26} y={bodrumAlt} width={52} height={20} stroke={BEYAZ} strokeWidth={ince} />
			<rect x={x1 - 26} y={bodrumAlt} width={52} height={20} stroke={BEYAZ} strokeWidth={ince} />
			<path d={basamak.join(' ')} stroke={BEYAZ} strokeWidth={ince} />
			{/* dikiş: bodrum döşemesinin duvara değdiği çizgi */}
			<line x1={x0 + 6} y1={bodrumAlt - 6} x2={x1 - 6} y2={bodrumAlt - 6} stroke={TURUNCU} strokeWidth={ana * 1.1} />
		</g>
	);
};

export const KanalLogo: React.FC = () => (
	<AbsoluteFill style={{background: MAVI}}>
		<svg width={800} height={800} viewBox="0 0 800 800">
			{/* küçük avatarda (98 px) okunsun: ızgara soluk, ev büyük, çizgi kalın */}
			<Izgara w={800} h={800} adim={50} soluk={0.55} />
			<g transform="translate(400 405) scale(1.12) translate(-300 -270)">
				<KesitEv k={1.7} />
			</g>
		</svg>
	</AbsoluteFill>
);

export const KanalBanner: React.FC = () => {
	const W = 2560;
	const H = 1440;
	return (
		<AbsoluteFill style={{background: MAVI}}>
			<svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{position: 'absolute', inset: 0}}>
				<Izgara w={W} h={H} adim={48} />
				{/* süs ölçü çizgileri (güvenli alanın dışında) */}
				<g stroke={BEYAZ} strokeOpacity={0.35} strokeWidth={2}>
					<line x1={120} y1={420} x2={2440} y2={420} />
					<line x1={120} y1={1020} x2={2440} y2={1020} />
					<line x1={120} y1={404} x2={120} y2={436} />
					<line x1={2440} y1={404} x2={2440} y2={436} />
					<line x1={120} y1={1004} x2={120} y2={1036} />
					<line x1={2440} y1={1004} x2={2440} y2={1036} />
				</g>
				{/* ev: güvenli alanın solunda */}
				<g transform="translate(560 500) scale(0.8)">
					<KesitEv k={1.15} />
				</g>
			</svg>
			{/* yazı tek satır, telefon güvenli alanının içinde (x 507–2053, y 508–931) */}
			<div style={{position: 'absolute', left: 1130, top: 600, whiteSpace: 'nowrap'}}>
				<div style={{fontFamily: TEKNIK, fontWeight: 600, fontSize: 86, letterSpacing: 8, color: BEYAZ, lineHeight: 1}}>THE DRAWING SET</div>
				<div style={{fontFamily: TEKNIK, fontWeight: 500, fontSize: 36, color: BEYAZ, opacity: 0.88, marginTop: 26}}>One house question, answered from the drawings.</div>
				<div style={{display: 'flex', marginTop: 30, border: `2px solid rgba(244,247,251,0.6)`, width: 'fit-content', fontFamily: MONO, fontSize: 22, color: BEYAZ}}>
					<span style={{padding: '8px 18px', borderRight: '2px solid rgba(244,247,251,0.6)'}}>SHEET 00</span>
					<span style={{padding: '8px 18px', borderRight: '2px solid rgba(244,247,251,0.6)'}}>COVER</span>
					<span style={{padding: '8px 18px', color: TURUNCU}}>AMERICAN & BRITISH HOUSES</span>
				</div>
			</div>
		</AbsoluteFill>
	);
};
