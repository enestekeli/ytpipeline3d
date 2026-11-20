/**
 * Röntgen üretime açık; patlatılmış duvar, rota ve deney düzeneği kalite kapısı tamamlanana kadar
 * registry'de yalnız doğrudan test için tutulur, şema/katalog üzerinden modele verilmez.
 */
import React from 'react';
import * as THREE from 'three';
import {EskiEv, Kutu, KutuEv} from '../noki/parcalar';
import type {SahneBilesen} from './sahneler-a';
import {type DisEtiketGirdi, KenarEtiketleri} from './sahneler-d';
import {Etiket, PAFTA, RENK, Sayi, Sahne3D, type V3, ara, useKavramRengi, yumusat} from './temel';

const varsayilanKamera = (sure: number, yakin = false) => [
	{t: 0, p: (yakin ? [15, 10, 18] : [19, 12, 23]) as V3, h: [0, 3, 0] as V3, fov: 31},
	{t: sure, p: (yakin ? [13.5, 9, 16] : [17, 11, 20]) as V3, h: [0, 3.1, 0] as V3, fov: 29},
];

const Boru: React.FC<{noktalar: V3[]; renk: string; cap?: number; opak?: number}> = ({noktalar, renk, cap = 0.11, opak = 1}) => {
	const egri = React.useMemo(() => new THREE.CatmullRomCurve3(noktalar.map((n) => new THREE.Vector3(...n)), false, 'catmullrom', 0.18), [noktalar]);
	return (
		<mesh>
			<tubeGeometry args={[egri, 72, cap, 10, false]} />
			<meshStandardMaterial color={renk} roughness={0.45} transparent={opak < 1} opacity={opak} />
		</mesh>
	);
};

// ---------------------------------------------------------------- röntgen dairesi
export type RontgenKatman = {ad?: string; renk: string};
export type RontgenDetayP = {
	icerik?: 'duvar' | 'boru' | 'yalitim' | 'catlak' | 'cerceve';
	t?: number;
	etiket: string;
	katmanlar?: RontgenKatman[];
	vurgu?: number;
	/** ev: 'kutu' (varsayılan, düz çatı) | 'besik' (İngiliz beşik çatılı ev). */
	ev?: 'kutu' | 'besik';
	/** hat: inceleme noktasından evin içinden aşağı, zemin kattaki sigorta kutusuna inen kesikli çizgi. */
	hat?: {t: number; etiket?: string};
};
export const RontgenDetay: SahneBilesen<RontgenDetayP> = ({sn, sure, p, kamera}) => {
	const t = p.t ?? 0.8;
	const u = yumusat(ara(sn, [t, t + 0.8], [0, 1]));
	const icerik = p.icerik ?? 'yalitim';
	const ad = p.etiket;
	const hataRenk = useKavramRengi('hata', RENK.kirmizi);
	const besik = p.ev === 'besik';
	const zOn = besik ? 3.31 : 3.41;
	const hatU = p.hat ? yumusat(ara(sn, [p.hat.t, p.hat.t + 2.2], [0, 1])) : 0;
	return (
		<Sahne3D sn={sn} kamera={kamera ?? varsayilanKamera(sure)} capalar={u > 0.5 ? {inceleme: [-2.65, 3.25, zOn]} : {}} ust={(_, izd, gorunurluk) => {
			const gor = gorunurluk.inceleme?.gorunur === false ? 0 : 1;
			const capa = izd([-2.65, 3.25, zOn]);
			// kesikli hat: tavan armatüründen duvar içinden aşağı, zemin katta kapı yanındaki sigorta kutusuna
			const hatNok = [izd([-2.65, 3.25, zOn]), izd([-2.65, 1.25, zOn]), izd([-5.2, 1.25, zOn])];
			const hatUz = hatNok.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - hatNok[i].x, q.y - hatNok[i].y), 0);
			const kutuNok = hatNok[2];
			const cx = capa.x < 960 ? Math.min(1600, capa.x + 520) : Math.max(320, capa.x - 520);
			const cy = Math.max(300, Math.min(690, capa.y));
			return <>
				<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
					{p.hat && hatU > 0.01 ? (
						<>
							<defs>
								<mask id="rontgen-hat-maske">
									<polyline points={hatNok.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="#fff" strokeWidth={14} strokeDasharray={`${hatUz * hatU} ${hatUz}`} />
								</mask>
							</defs>
							<polyline points={hatNok.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={hataRenk} strokeWidth={6} strokeDasharray="18 12" strokeLinecap="round" mask="url(#rontgen-hat-maske)" />
							<rect x={kutuNok.x - 34} y={kutuNok.y - 26} width={68} height={52} rx={4} fill="#f4f0e6" stroke={hataRenk} strokeWidth={5} opacity={ara(hatU, [0.85, 1], [0, 1])} />
						</>
					) : null}
					<line x1={capa.x} y1={capa.y} x2={cx + (capa.x < cx ? -250 : 250)} y2={cy} stroke={PAFTA.grafit} strokeWidth={2} opacity={u*gor} />
					<circle cx={capa.x} cy={capa.y} r={8} fill={hataRenk} opacity={u*gor} />
					<circle cx={cx} cy={cy} r={250 * u} fill="rgba(244,240,229,0.97)" stroke={hataRenk} strokeWidth={7} opacity={gor} />
					<circle cx={cx} cy={cy} r={225 * u} fill="none" stroke={PAFTA.grafitAcik} strokeWidth={2} strokeDasharray="8 10" opacity={gor} />
					{u > 0.1 && gor ? <g transform={`translate(${cx - 1390} ${cy - 490})`}><RontgenCizimi tur={icerik} u={u} katmanlar={p.katmanlar} vurgu={p.vurgu} /></g> : null}
				</svg>
				{p.hat?.etiket ? (() => {
					const k = hatNok[2];
					return <div style={{position: 'absolute', left: k.x - 200, width: 400, top: k.y + 38, textAlign: 'center', opacity: ara(hatU, [0.85, 1], [0, 1]), fontFamily: 'IBM Plex Sans Condensed, sans-serif', fontWeight: 600, fontSize: 30, color: PAFTA.grafit}}><span style={{background: 'rgba(250,249,246,.94)', padding: '3px 10px'}}>{p.hat.etiket}</span></div>;
				})() : null}
				<div style={{position:'absolute',left:cx-280,top:cy+258,width:560,textAlign:'center',opacity:u*gor,fontFamily:'IBM Plex Sans Condensed, sans-serif',fontWeight:600,fontSize:38,color:PAFTA.grafit}}><span style={{background:'rgba(250,249,246,.94)',padding:'4px 12px'}}>{ad}</span></div>
			</>
		}}>
			<group position={[-4.3, 0, 0]}>{besik ? <EskiEv k={[0, 0, 0]} w={6.6} d={6.2} tip="beşik" /> : <KutuEv k={[0, 0, 0]} />}</group>
			<Kutu b={[1.35, 1.8, 0.035]} k={[-2.65, 3.25, zOn - 0.04]} renk={hataRenk} opak={0.25 + 0.35 * u} cizgi={0.8} />
		</Sahne3D>
	);
};

const RontgenCizimi: React.FC<{tur: RontgenDetayP['icerik']; u: number; katmanlar?: RontgenKatman[]; vurgu?: number}> = ({tur, u, katmanlar, vurgu}) => {
	if (tur === 'boru') return <g opacity={u} fill="none" stroke={RENK.mavi} strokeWidth={28} strokeLinecap="round"><path d="M1270 375 V500 Q1270 620 1385 620 H1510" /><path d="M1415 350 V620" stroke={PAFTA.grafit} strokeWidth={7} /></g>;
	if (tur === 'catlak') return <g opacity={u} fill="none" stroke={RENK.kirmizi} strokeWidth={8}><path d="M1390 300 l-34 78 42 55-52 72 35 58-54 105" /><path d="M1396 433 l82-32 M1347 505 l-69 31" strokeWidth={4} /></g>;
	if (tur === 'cerceve')
		// duvar çerçevesi ve levha yığını: alt plaka, çift üst plaka, iki dikme, yan yatırılmış iki levha, altta boşluk
		return (
			<g opacity={u} stroke={PAFTA.grafit} strokeWidth={3}>
				<rect x={1290} y={316} width={200} height={14} fill="#e6c38e" />
				<rect x={1290} y={331} width={200} height={14} fill="#e6c38e" />
				<rect x={1290} y={638} width={200} height={16} fill="#e6c38e" />
				<rect x={1305} y={346} width={18} height={291} fill="#e6c38e" />
				<rect x={1365} y={346} width={18} height={291} fill="#e6c38e" />
				<rect x={1395} y={346} width={90} height={140} fill="#f3f0e8" />
				<rect x={1395} y={489} width={90} height={140} fill="#f3f0e8" />
				<path d="M1395 634 H1485" stroke={RENK.kirmizi} strokeWidth={5} strokeDasharray="10 7" />
			</g>
		);
	const katman = katmanlar?.length ? katmanlar : (tur === 'yalitim' ? ['#ddd7c9', '#e5a94f', '#f3cf73', '#c9c3b6'] : ['#d8c9b2', '#b86745', '#d9d3c5', '#f0ede5']).map((renk) => ({renk}));
	const w = Math.min(64, 250 / katman.length);
	const x0 = 1390 - (katman.length * w) / 2;
	return <g opacity={u}>{katman.map((q, i) => <rect key={`${q.renk}-${i}`} x={x0 + i * w} y={315} width={w - 10} height={350} rx={4} fill={q.renk} stroke={vurgu === i ? RENK.kirmizi : PAFTA.grafit} strokeWidth={vurgu === i ? 8 : 2} />)}{tur === 'yalitim' && vurgu === undefined ? <path d="M1395 330 V650" stroke={RENK.kirmizi} strokeWidth={13} strokeDasharray="16 12" /> : null}</g>;
};

// ---------------------------------------------------------------- patlatılmış duvar
export type DuvarKatmani = {ad: string; renk: string; kalinlik?: number};
export type PatlatilmisDuvarP = {katmanlar: DuvarKatmani[]; t?: number};
export const PatlatilmisDuvar: SahneBilesen<PatlatilmisDuvarP> = ({sn, sure, p, kamera}) => {
	const u = yumusat(ara(sn, [p.t ?? 0.6, (p.t ?? 0.6) + 1.4], [0, 1]));
	const tabaka = p.katmanlar.map((x, i) => ({...x, k: (i - (p.katmanlar.length - 1) / 2) * 2}));
	const katmanCapalari: Record<string,V3> = Object.fromEntries(tabaka.map((x,i)=>[`katman-${i}`,[3.95,3.5,x.k*u+(x.kalinlik??0.28)/2+0.03] as V3]));
	return <Sahne3D sn={sn} kamera={kamera ?? varsayilanKamera(sure, true)} zemin={false} capalar={u>0.5?katmanCapalari:{}} ust={(_, izd, gorunurluk) => {
		const koseler = [[-4.1, 0, -4], [4.1, 7, 4]].map((q) => izd(q as V3));
		const kutu = {x0: Math.min(...koseler.map((q) => q.x)), x1: Math.max(...koseler.map((q) => q.x)), y0: Math.min(...koseler.map((q) => q.y)), y1: Math.max(...koseler.map((q) => q.y))};
		const etiketler: DisEtiketGirdi[] = tabaka.map((x, i) => {const id=`katman-${i}`; const q = izd(katmanCapalari[id]); return {ax:q.x, ay:q.y, metin:x.ad, renk:x.renk, yon:'sag', op:ara(u,[0.3+i*0.08,0.72+i*0.04],[0,1]), sira:i, sabitY:(i+0.5)/tabaka.length, capaId:id, capaGorunur:gorunurluk[id]?.gorunur};});
		return <KenarEtiketleri etiketler={etiketler} kutu={kutu} />;
	}}>
		{tabaka.map((x) => <group key={x.ad} position={[0, 0, x.k * u]}><Kutu b={[8.2, 7, x.kalinlik ?? 0.28]} renk={x.renk} cizgi={0.55} /></group>)}
	</Sahne3D>;
};

// ---------------------------------------------------------------- yangın / su / ses rotası
export type TehlikeRotasiP = {tur: 'yangin' | 'su' | 'ses'; t?: number; etiket: string; renk?: string; noktalar: V3[]; adimlar?: string[]};
export const TehlikeRotasi: SahneBilesen<TehlikeRotasiP> = ({sn, sure, p, kamera}) => {
	const tur = p.tur;
	const t = p.t ?? 0.5;
	const u = ara(sn, [t, t + 3.4], [0, 1]);
	const renk = p.renk ?? (tur === 'yangin' ? '#e65238' : tur === 'su' ? '#3f83c5' : '#8d62b4');
	// Yol kesit yüzünün hemen önünde akar: döşeme/duvarın içinde değil, izleyiciye açık teknik overlay.
	const yol = p.noktalar.map(([x,y,z]) => [x,y,z+1.7] as V3);
	const egri = new THREE.CatmullRomCurve3(yol.map((n) => new THREE.Vector3(...n)));
	const top = egri.getPointAt(u);
	const rotaCapa = [top.x, top.y, top.z + 0.38] as V3;
	return <Sahne3D sn={sn} kamera={kamera ?? varsayilanKamera(sure, true)} zemin={false} capalar={u>0.15?{rota:rotaCapa}:{}} ust={(_, izd, gorunurluk) => {const q = izd(rotaCapa); const girdiler: DisEtiketGirdi[] = [{ax:q.x,ay:q.y,metin:p.etiket,op:ara(sn,[t+0.4,t+0.9],[0,1]),renk,capaId:'rota',capaGorunur:gorunurluk.rota?.gorunur}]; const kutu={x0:520,x1:1400,y0:180,y1:820}; return <KenarEtiketleri etiketler={girdiler} kutu={kutu} />;}}>
		<group userData={{denetim:{montaj:true}}}>{/* Kesit silueti: doğrulanmış montaj; yalnız kendi birleşimleri izinli. */}
		<Kutu b={[3.3, 0.25, 4]} k={[-2.35, 0, -0.5]} renk="#ddd8ce" cizgi={0.6} /><Kutu b={[3.3, 0.25, 4]} k={[2.35, 0, -0.5]} renk="#ddd8ce" cizgi={0.6} /><Kutu b={[3.3, 0.22, 4]} k={[-2.35, 3.1, -0.5]} renk="#ddd8ce" cizgi={0.6} /><Kutu b={[3.3, 0.22, 4]} k={[2.35, 3.1, -0.5]} renk="#ddd8ce" cizgi={0.6} />
		{/* arka kesit duvarları + kapı boşluğu; kameraya yakın yan duvar özellikle yok */}
		<Kutu b={[3.1, 3, 0.18]} k={[-2.45, 1.5, -2.45]} renk="#eeeae0" cizgi={0.6} /><Kutu b={[3.1, 3, 0.18]} k={[2.45, 1.5, -2.45]} renk="#eeeae0" cizgi={0.6} /><Kutu b={[8, 2.8, 0.18]} k={[0, 4.6, -2.45]} renk="#eeeae0" cizgi={0.6} />
		{Array.from({length:5},(_,i)=><Kutu key={`m${i}`} b={[1.5,0.16,0.8]} k={[-0.05,i*0.58,-1.8+i*0.38]} renk="#c9c2b5" cizgi={0.5}/>)}</group>
		<group userData={{denetim:{montaj:true}}}><Boru noktalar={yol} renk={renk} cap={tur === 'ses' ? 0.07 : 0.14} opak={0.32} />
		<mesh position={top}><sphereGeometry args={[0.3, 20, 14]} /><meshStandardMaterial color={renk} emissive={renk} emissiveIntensity={0.5} /></mesh>
		{[0, 0.12, 0.24].map((d) => {const q = egri.getPointAt(Math.max(0, u - d)); return <mesh key={d} position={q}><sphereGeometry args={[0.13, 14, 10]} /><meshStandardMaterial color={renk} /></mesh>;})}</group>
	</Sahne3D>;
};

// ---------------------------------------------------------------- deney düzeneği
export type DeneyDuzengiP = {tur: 'yuk' | 'su' | 'isi' | 'ses'; t?: number; deger: number; birim: string; etiket: string; renk?: string};
export const DeneyDuzengi: SahneBilesen<DeneyDuzengiP> = ({sn, sure, p, kamera}) => {
	const tur = p.tur;
	const t = p.t ?? 0.7;
	const u = yumusat(ara(sn, [t, t + 2.2], [0, 1]));
	const renk = p.renk ?? (tur === 'su' ? RENK.mavi : tur === 'isi' ? '#e66b3d' : tur === 'ses' ? '#8d62b4' : RENK.kirmizi);
	const deger = Math.round(p.deger * u);
	const yukH = 1.2;
	const numuneY = 0.45;
	const numuneUst = numuneY + 3.6;
	// Kutu'nun k.y değeri alt yüzdür: yükün altı numunenin üstüne tam oturur, içine girmez.
	const yukY = numuneUst + (1-u) * 1.4;
	return <Sahne3D sn={sn} kamera={kamera ?? varsayilanKamera(sure, true)} zemin={false} capalar={u>0.15?{numune:[0,2.1,1.75],gosterge:[2.75,4.9,0.9]}:{}} ust={(_,izd,gorunurluk) => {const g=izd([2.75,4.9,0.9]); const c=izd([0,2.1,1.75]); return <><Etiket x={c.x} y={c.y} metin={p.etiket} op={ara(sn,[t,t+0.4],[0,1])} yon="sol" boy={35} kutu capaId="numune" capaGorunur={gorunurluk.numune?.gorunur}/><Sayi x={g.x+220} y={g.y+120} deger={String(deger)} birim={p.birim} op={ara(sn,[t,t+0.4],[0,1])*(gorunurluk.gosterge?.gorunur===false?0:1)} renk={renk} boy={60} kutu /></>;}}>
		{/* Çelik test çerçevesi ve numune. */}
		<group userData={{denetim:{montaj:true}}}><Kutu b={[0.35, 7, 0.5]} k={[-4, 0, 0]} renk="#59616a" /><Kutu b={[0.35, 7, 0.5]} k={[4, 0, 0]} renk="#59616a" /><Kutu b={[8.35, 0.35, 0.5]} k={[0, 6.8, 0]} renk="#59616a" /></group>
		<Kutu b={[5.2, 0.45, 3.4]} k={[0, 0, 0]} renk="#8b8174" /><Kutu b={[5, 3.6, 0.55]} k={[0, numuneY, 0]} renk="#dfd8c8" cizgi={0.7} />
		<Kutu b={[1.1, yukH, 1.1]} k={[0, yukY, 0]} renk={renk} cizgi={0.6} />
		{tur === 'su' ? Array.from({length: 9},(_,i)=><mesh key={i} position={[-2+i*0.5, 3.8-(i%3)*0.35-u*1.6, 0.5]}><sphereGeometry args={[0.11,12,8]}/><meshStandardMaterial color={renk}/></mesh>) : null}
		{/* Analog gösterge. */}
		<group userData={{denetim:{montaj:true}}}><Kutu b={[0.2,2.5,0.2]} k={[2.75,3.4,0]} renk="#59616a" /><Kutu b={[1.4,0.2,0.2]} k={[3.0,4.65,0]} renk="#59616a" />
		<mesh position={[2.75,4.9,0.65]} rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[0.78,0.78,0.16,40]} /><meshStandardMaterial color="#f5f1e7" /></mesh>
		<mesh position={[2.75,4.9,0.86]} rotation={[0,0,-1.9+u*2.5]}><boxGeometry args={[0.07,0.62,0.05]} /><meshStandardMaterial color={renk} /></mesh></group>
	</Sahne3D>;
};
