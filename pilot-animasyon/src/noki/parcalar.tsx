/**
 * 軒 kalibrasyonu — 3D yapı taşları (kil maket dili).
 * Birim metre; zemin y=0; +z yola (kameraya) bakar.
 */
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import React, {useContext, useMemo} from 'react';
import * as THREE from 'three';

// ---------------------------------------------------------------- palet
export const P = {
	zemin: '#e8e5df',
	gok: '#f1efea',
	yol: '#dddad4',
	kil: '#ecebe7',
	kilKoyu: '#d9d7d2',
	cizgi: '#4f4b46',
	eskiDuvar: '#eee2c4',
	turuncu: '#d27f2c',
	cati: '#b3aea7',
	gunes: '#4c525b',
	govde: '#f3f2ef',
	cam: '#a9afb5',
	teker: '#2e2e30',
	agac: '#efedea',
	govdeAgac: '#c0803e',
	blok: '#e6e3dd',
};

// ---------------------------------------------------------------- dokular
const tuval = (w: number, h: number, ciz: (g: CanvasRenderingContext2D) => void, tekrar = true) => {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	ciz(c.getContext('2d')!);
	const t = new THREE.CanvasTexture(c);
	if (tekrar) t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.anisotropy = 8;
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
};

const dokuOnbellek = new Map<string, THREE.Texture>();
export const doku = (ad: 'siding' | 'eskiSiding' | 'izgara' | 'blok' | 'kiremit' | 'gunes' | 'tugla') => {
	const var_ = dokuOnbellek.get(ad);
	if (var_) return var_;
	let t: THREE.Texture;
	if (ad === 'siding' || ad === 'eskiSiding') {
		const zemin = ad === 'siding' ? P.kil : P.eskiDuvar;
		t = tuval(256, 256, (g) => {
			g.fillStyle = zemin;
			g.fillRect(0, 0, 256, 256);
			g.strokeStyle = 'rgba(60,50,40,0.10)';
			g.lineWidth = 2;
			for (let y = 0; y <= 256; y += 32) {
				g.beginPath();
				g.moveTo(0, y);
				g.lineTo(256, y);
				g.stroke();
			}
			g.strokeStyle = 'rgba(60,50,40,0.05)';
			g.beginPath();
			g.moveTo(128, 0);
			g.lineTo(128, 128);
			g.stroke();
		});
	} else if (ad === 'izgara') {
		t = tuval(256, 256, (g) => {
			g.fillStyle = P.zemin;
			g.fillRect(0, 0, 256, 256);
			g.strokeStyle = 'rgba(70,60,50,0.07)';
			g.lineWidth = 2;
			for (let i = 0; i <= 256; i += 64) {
				g.beginPath();
				g.moveTo(i, 0);
				g.lineTo(i, 256);
				g.moveTo(0, i);
				g.lineTo(256, i);
				g.stroke();
			}
		});
	} else if (ad === 'blok') {
		t = tuval(256, 128, (g) => {
			g.fillStyle = P.blok;
			g.fillRect(0, 0, 256, 128);
			g.strokeStyle = 'rgba(60,50,40,0.14)';
			g.lineWidth = 2;
			for (let y = 0; y <= 128; y += 32) {
				g.beginPath();
				g.moveTo(0, y);
				g.lineTo(256, y);
				g.stroke();
				const k = (y / 32) % 2 ? 32 : 0;
				for (let x = k; x <= 256; x += 64) {
					g.beginPath();
					g.moveTo(x, y);
					g.lineTo(x, y + 32);
					g.stroke();
				}
			}
		});
	} else if (ad === 'tugla') {
		// kırmızı tuğla, şaşırtmalı örgü: doku 0,8 m × 0,54 m (4 tuğla × 8 sıra; tuğla 0,2 m × 0,0675 m harçla)
		t = tuval(256, 256, (g) => {
			g.fillStyle = '#d9d2c4';
			g.fillRect(0, 0, 256, 256);
			const renkler = ['#a4553d', '#9a4c36', '#ad5e44', '#93503a', '#a85a40'];
			for (let r = 0; r < 8; r++) {
				const k = r % 2 ? 32 : 0;
				for (let c = -1; c < 4; c++) {
					g.fillStyle = renkler[(r * 3 + c + 5) % renkler.length];
					g.fillRect(c * 64 + k + 3, r * 32 + 3, 58, 26);
				}
			}
		});
	} else if (ad === 'kiremit') {
		t = tuval(256, 256, (g) => {
			g.fillStyle = P.cati;
			g.fillRect(0, 0, 256, 256);
			g.strokeStyle = 'rgba(50,45,40,0.16)';
			g.lineWidth = 2;
			for (let y = 0; y <= 256; y += 21) {
				g.beginPath();
				g.moveTo(0, y);
				g.lineTo(256, y);
				g.stroke();
			}
		});
	} else {
		t = tuval(256, 256, (g) => {
			g.fillStyle = P.gunes;
			g.fillRect(0, 0, 256, 256);
			g.strokeStyle = 'rgba(200,205,215,0.35)';
			g.lineWidth = 3;
			for (let i = 0; i <= 256; i += 64) {
				g.beginPath();
				g.moveTo(i, 0);
				g.lineTo(i, 256);
				g.stroke();
			}
			for (let i = 0; i <= 256; i += 128) {
				g.beginPath();
				g.moveTo(0, i);
				g.lineTo(256, i);
				g.stroke();
			}
		}, false);
	}
	dokuOnbellek.set(ad, t);
	return t;
};

/** Belirli tekrar oranlı doku kopyası (aynı görüntü, farklı repeat). */
export const tekrarliDoku = (ad: Parameters<typeof doku>[0], rx: number, ry: number) => {
	const anahtar = `${ad}:${rx.toFixed(2)}:${ry.toFixed(2)}`;
	const var_ = dokuOnbellek.get(anahtar);
	if (var_) return var_;
	const t = doku(ad).clone();
	t.repeat.set(rx, ry);
	t.needsUpdate = true;
	dokuOnbellek.set(anahtar, t);
	return t;
};

// ---------------------------------------------------------------- temel: kenarlı mesh
type V3 = [number, number, number];

/** Çizim ilerlemesi (0 = yalnız çizgi: yüzeyler kâğıt renginde, gizli çizgiler gizli; 1 = tam renk). Varsayılan 1. */
export const CizimIlerleme = React.createContext(1);
export const KAGIT = '#f2eee3';
/** Işık ortamı: gün | akşam (gün batımı) | gece (pencereler yanar). */
export type OrtamTip = 'gun' | 'aksam' | 'gece';
export const OrtamCtx = React.createContext<OrtamTip>('gun');
const kagitRenk = new THREE.Color(KAGIT);

export const Kenarli: React.FC<{
	geo: THREE.BufferGeometry;
	renk?: string;
	map?: THREE.Texture | null;
	konum?: V3;
	don?: V3;
	cizgi?: number;
	cizgiRenk?: string;
	golgeAt?: boolean;
	golgeAl?: boolean;
	duz?: boolean;
	esik?: number;
	opak?: number;
	/** Kapalı geometri: yalnız dış yüz çizilir (kutularda varsayılan). */
	tekYuz?: boolean;
	/** Kendi ışığı (gece pencere camı vb.). */
	parla?: string;
}> = ({geo, renk = P.kil, map = null, konum, don, cizgi = 0.38, cizgiRenk = P.cizgi, golgeAt = true, golgeAl = true, duz = false, esik = 20, opak = 1, tekYuz = false, parla}) => {
	const kenar = useMemo(() => new THREE.EdgesGeometry(geo, esik), [geo, esik]);
	const cz = useContext(CizimIlerleme);
	// çizim evresi: yüzey opak kâğıt rengi (arkadaki çizgileri örter), renk ve doku sonradan gelir
	const yuzRenk = cz >= 1 ? renk : `#${kagitRenk.clone().lerp(new THREE.Color(renk), cz).getHexString()}`;
	const dokuVar = cz >= 0.55 ? map : null;
	const cizgiOp = cz >= 1 ? cizgi : cizgi + (Math.max(cizgi, 0.85) - cizgi) * (1 - cz);
	return (
		<group position={konum} rotation={don}>
			<mesh geometry={geo} castShadow={golgeAt} receiveShadow={golgeAl}>
				<meshStandardMaterial key={dokuVar ? 'dokulu' : 'duz'} color={yuzRenk} map={dokuVar} roughness={0.95} metalness={0} flatShading={duz} transparent={opak < 1} opacity={opak} depthWrite={opak >= 1} side={tekYuz ? THREE.FrontSide : THREE.DoubleSide} shadowSide={THREE.FrontSide} emissive={parla ?? '#000000'} emissiveIntensity={parla && cz >= 1 ? 1 : 0} />
			</mesh>
			{cizgi > 0 || cz < 1 ? (
				<lineSegments geometry={kenar}>
					<lineBasicMaterial color={cz < 1 ? P.cizgi : cizgiRenk} transparent opacity={cizgiOp * opak} />
				</lineSegments>
			) : null}
		</group>
	);
};

const kutuOnbellek = new Map<string, THREE.BoxGeometry>();
const kutuGeo = (w: number, h: number, d: number) => {
	const k = `${w}|${h}|${d}`;
	let g = kutuOnbellek.get(k);
	if (!g) {
		g = new THREE.BoxGeometry(w, h, d);
		kutuOnbellek.set(k, g);
	}
	return g;
};

/** Taban merkezli kutu: konum = alt yüzün ortası. */
export const Kutu: React.FC<{
	b: V3;
	k?: V3;
	renk?: string;
	map?: THREE.Texture | null;
	cizgi?: number;
	cizgiRenk?: string;
	don?: V3;
	golgeAt?: boolean;
	opak?: number;
	parla?: string;
	denetim?: import('../bina-kit/denetim').DenetimVeri;
}> = ({b, k = [0, 0, 0], renk, map, cizgi, cizgiRenk, don, golgeAt, opak, parla, denetim}) => (
	<group position={k} rotation={don} userData={denetim ? {denetim} : undefined}>
		<Kenarli geo={kutuGeo(b[0], b[1], b[2])} konum={[0, b[1] / 2, 0]} renk={renk} map={map} cizgi={cizgi} cizgiRenk={cizgiRenk} golgeAt={golgeAt} opak={opak} parla={parla} tekYuz />
	</group>
);

// ---------------------------------------------------------------- zemin + yol
export const Zemin: React.FC = () => {
	const t = useMemo(() => {
		const x = doku('izgara').clone();
		x.repeat.set(150, 150);
		x.needsUpdate = true;
		return x;
	}, []);
	return (
		<mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
			<planeGeometry args={[600, 600]} />
			<meshStandardMaterial color="#ffffff" map={t} roughness={1} />
		</mesh>
	);
};

/** Düz şerit (yol/kaldırım): x0..x1, z0..z1. */
export const Serit: React.FC<{x0: number; x1: number; z0: number; z1: number; y?: number; renk?: string; cizgi?: number}> = ({
	x0,
	x1,
	z0,
	z1,
	y = 0.02,
	renk = P.yol,
	cizgi = 0.25,
}) => <Kutu b={[x1 - x0, y, z1 - z0]} k={[(x0 + x1) / 2, 0, (z0 + z1) / 2]} renk={renk} cizgi={cizgi} golgeAt={false} />;

// ---------------------------------------------------------------- pencere/kapı
/** Ön yüze (+z) yapışık pencere. Diğer yüzler için grubu döndür. */
/** camDuvar: geniş cam yüzey; mavimsi cam ve dikey kayıtlar (eski pencerelerin bej camından ayrılır). */
export const Pencere: React.FC<{w: number; h: number; k: V3; eski?: boolean; don?: V3; camDuvar?: boolean}> = ({w, h, k, eski, don, camDuvar}) => {
	const c = 0.08;
	const cerceve = eski ? P.turuncu : '#e2e1dd';
	const cizgiRenk = eski ? '#7a4a1c' : P.cizgi;
	const ortam = useContext(OrtamCtx);
	const cam = ortam === 'gece' ? '#f3c26c' : ortam === 'aksam' ? '#f0d3a2' : camDuvar ? '#a8c3cf' : eski ? '#e9dcbd' : '#e4e3df';
	const kayit = camDuvar ? Math.max(1, Math.round(w / 1.1)) : 0;
	const parla = ortam === 'gece' ? '#c98a2e' : ortam === 'aksam' ? '#5a3c18' : undefined;
	return (
		<group position={k} rotation={don}>
			<Kutu b={[w, h, 0.03]} k={[0, 0, 0.015]} renk={cam} parla={parla} cizgi={0.5} cizgiRenk={cizgiRenk} golgeAt={false} />
			<Kutu b={[w, c, 0.07]} k={[0, h - c, 0.035]} renk={cerceve} cizgi={0.4} cizgiRenk={cizgiRenk} golgeAt={false} />
			<Kutu b={[w, c, 0.07]} k={[0, 0, 0.035]} renk={cerceve} cizgi={0.4} cizgiRenk={cizgiRenk} golgeAt={false} />
			<Kutu b={[c, h - 2 * c, 0.07]} k={[-w / 2 + c / 2, c, 0.035]} renk={cerceve} cizgi={0.4} cizgiRenk={cizgiRenk} golgeAt={false} />
			<Kutu b={[c, h - 2 * c, 0.07]} k={[w / 2 - c / 2, c, 0.035]} renk={cerceve} cizgi={0.4} cizgiRenk={cizgiRenk} golgeAt={false} />
			{Array.from({length: kayit - 1}, (_, i) => <Kutu key={i} b={[c * 0.7, h - 2 * c, 0.06]} k={[-w / 2 + (w * (i + 1)) / kayit, c, 0.03]} renk={cerceve} cizgi={0.4} cizgiRenk={cizgiRenk} golgeAt={false} />)}
		</group>
	);
};

// ---------------------------------------------------------------- kış: kar örtüsü, buz sırtı, sarkıtlar (2026-11-17)
export const KAR = '#fbfbf8';
export const BUZ = '#cfe6f2';
/** Saçak altından sarkan buz sarkıtları: üst uçları a→b doğrusu boyunca, sivri uç aşağı. Tohumlu: her karede aynı. */
export const Sarkitlar: React.FC<{a: V3; b: V3; aralik?: number; boy?: number; tohum?: number}> = ({a, b, aralik = 0.3, boy = 0.55, tohum = 3}) => {
	const geo = useMemo(() => new THREE.ConeGeometry(0.045, 1, 7), []);
	const uz = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
	const n = Math.max(2, Math.floor(uz / aralik));
	let s = tohum * 9301 + 49297;
	const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
	return (
		<group>
			{Array.from({length: n}, (_, i) => {
				const u = (i + 0.5) / n;
				const h = boy * (0.35 + 0.65 * r());
				const p: V3 = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
				return (
					<mesh key={i} geometry={geo} position={[p[0], p[1] - h / 2, p[2]]} rotation={[Math.PI, 0, 0]} scale={[1, h, 1]}>
						<meshStandardMaterial color={BUZ} roughness={0.25} />
					</mesh>
				);
			})}
		</group>
	);
};

// ---------------------------------------------------------------- yeni kutu ev
export const KutuEv: React.FC<{k: V3; w?: number; h?: number; d?: number; don?: number}> = ({k, w = 6.2, h = 6.0, d = 6.4, don = 0}) => {
	const duvar = tekrarliDoku('siding', w / 2.4, h / 2.4);
	const on = d / 2;
	return (
		<group position={k} rotation={[0, don, 0]} userData={{denetim: {montaj: true}}}>
			<Kutu b={[w, h, d]} renk="#ffffff" map={duvar} cizgi={0.45} />
			{/* kat çizgisi */}
			<Kutu b={[w + 0.04, 0.06, d + 0.04]} k={[0, 2.95, 0]} renk={P.kilKoyu} cizgi={0.25} golgeAt={false} />
			{/* parapet: duvardan neredeyse hiç taşmayan çatı başlığı */}
			<Kutu b={[w + 0.14, 0.22, d + 0.14]} k={[0, h, 0]} renk={P.kil} cizgi={0.5} />
			<Kutu b={[w - 0.24, 0.03, d - 0.24]} k={[0, h + 0.22, 0]} renk="#dcd9d4" cizgi={0.25} golgeAt={false} />
			{/* ön yüz */}
			<Pencere w={1.5} h={0.95} k={[-1.5, 4.0, on]} />
			<Pencere w={1.5} h={0.95} k={[1.5, 4.0, on]} />
			<Pencere w={2.5} h={1.9} k={[0.9, 0.35, on]} />
			<Kutu b={[0.95, 2.1, 0.06]} k={[-2.0, 0.3, on + 0.03]} renk="#d4d2cd" cizgi={0.55} golgeAt={false} />
			<Kutu b={[1.4, 0.15, 0.7]} k={[-2.0, 0, on + 0.35]} renk={P.kil} cizgi={0.4} />
			<Kutu b={[1.1, 0.15, 0.45]} k={[-2.0, 0.15, on + 0.23]} renk={P.kil} cizgi={0.4} />
			{/* yan yüz (+x) */}
			<Pencere w={0.7} h={1.0} k={[w / 2, 4.0, -1.2]} don={[0, Math.PI / 2, 0]} />
			<Pencere w={0.7} h={1.0} k={[w / 2, 1.2, 1.0]} don={[0, Math.PI / 2, 0]} />
			{/* dış ünite + yağmur borusu */}
			<Kutu b={[0.5, 0.6, 0.8]} k={[w / 2 + 0.28, 0, -0.6]} renk={P.kilKoyu} cizgi={0.45} />
			<Kutu b={[0.1, h, 0.1]} k={[w / 2 + 0.06, 0, on - 0.3]} renk={P.kilKoyu} cizgi={0.3} />
			{/* temel havalandırma */}
			<Kutu b={[0.4, 0.1, 0.04]} k={[1.8, 0.08, on + 0.02]} renk="#c9c6c0" cizgi={0.4} golgeAt={false} />
		</group>
	);
};

/** Tek eğimli (sol yüksek) + güneş panelli kutu ev. */
export const GunesEv: React.FC<{k: V3; w?: number; hAlt?: number; hUst?: number; d?: number}> = ({k, w = 6.2, hAlt = 5.6, hUst = 7.6, d = 6.4}) => {
	const geo = useMemo(() => {
		const s = new THREE.Shape();
		s.moveTo(-w / 2, 0);
		s.lineTo(w / 2, 0);
		s.lineTo(w / 2, hAlt);
		s.lineTo(-w / 2, hUst);
		s.closePath();
		const g = new THREE.ExtrudeGeometry(s, {depth: d, bevelEnabled: false});
		g.translate(0, 0, -d / 2);
		// UV'yi metreye göre ayarla (siding çizgileri yatay kalsın)
		const uv = g.attributes.uv as THREE.BufferAttribute;
		const pos = g.attributes.position as THREE.BufferAttribute;
		const nor = (g.computeVertexNormals(), g.attributes.normal as THREE.BufferAttribute);
		for (let i = 0; i < uv.count; i++) {
			const x = pos.getX(i);
			const y = pos.getY(i);
			const z = pos.getZ(i);
			const yanal = Math.abs(nor.getX(i)) > 0.5 ? z : x;
			uv.setXY(i, yanal / 2.4, y / 2.4);
		}
		return g;
	}, [w, hAlt, hUst, d]);
	const egim = Math.atan2(hUst - hAlt, w);
	const uz = Math.hypot(w, hUst - hAlt) + 0.4;
	return (
		<group position={k} userData={{denetim: {montaj: true}}}>
			<Kenarli geo={geo} renk="#ffffff" map={doku('siding')} cizgi={0.45} esik={30} />
			<Kutu b={[w + 0.04, 0.06, d + 0.04]} k={[0, 2.95, 0]} renk={P.kilKoyu} cizgi={0.25} golgeAt={false} />
			{/* çatı plakası */}
			<group position={[0, (hAlt + hUst) / 2, 0]} rotation={[0, 0, -egim]}>
				<Kutu b={[uz, 0.22, d + 0.4]} k={[0, 0, 0]} renk={P.kil} cizgi={0.5} />
				{/* güneş paneli */}
				<group position={[0, 0.24, 0]}>
					<mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
						<planeGeometry args={[uz - 0.9, d - 0.6]} />
						<meshStandardMaterial color="#ffffff" map={doku('gunes')} roughness={0.6} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
					</mesh>
				</group>
			</group>
			<Pencere w={1.5} h={0.95} k={[-1.5, 4.0, d / 2]} />
			<Pencere w={1.5} h={0.95} k={[1.5, 3.8, d / 2]} />
			<Pencere w={2.5} h={1.9} k={[0.9, 0.35, d / 2]} />
			<Kutu b={[0.95, 2.1, 0.06]} k={[-2.0, 0.3, d / 2 + 0.03]} renk="#d4d2cd" cizgi={0.55} golgeAt={false} />
			<Kutu b={[1.4, 0.15, 0.7]} k={[-2.0, 0, d / 2 + 0.35]} renk={P.kil} cizgi={0.4} />
			<Pencere w={0.7} h={1.0} k={[w / 2, 3.6, -1.2]} don={[0, Math.PI / 2, 0]} />
			<Pencere w={0.7} h={1.0} k={[w / 2, 1.2, 1.0]} don={[0, Math.PI / 2, 0]} />
		</group>
	);
};

// ---------------------------------------------------------------- eski ev (turuncu hatlı, derin saçaklı)
const kirmaCatiGeo = (W: number, D: number, o: number, egim: number) => {
	const x0 = W / 2 + o;
	const z0 = D / 2 + o;
	const yuk = z0 * Math.tan(egim);
	const r = Math.max(0, x0 - z0);
	const A = [-x0, 0, z0];
	const B = [x0, 0, z0];
	const C = [x0, 0, -z0];
	const Dd = [-x0, 0, -z0];
	const R1 = [-r, yuk, 0];
	const R2 = [r, yuk, 0];
	const tri = [A, B, R2, A, R2, R1, C, Dd, R1, C, R1, R2, B, C, R2, Dd, A, R1].flat();
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
	// kiremit çizgileri saçağa paralel: ön/arka için x,yükseklik; yanlar için z,yükseklik
	const uv: number[] = [];
	for (let i = 0; i < tri.length; i += 9) {
		const yanYuz = i >= 36;
		for (let j = 0; j < 3; j++) {
			const x = tri[i + j * 3];
			const y = tri[i + j * 3 + 1];
			const z = tri[i + j * 3 + 2];
			uv.push((yanYuz ? z : x) / 3, y / Math.sin(egim) / 3);
		}
	}
	g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
	g.computeVertexNormals();
	return {g, yuk, x0, z0};
};

/** kar: çatıda kar örtüsü; buz: saçak kenarında buz sırtı + sarkıtlar (yalnız beşik çatı; kırma çatıda yok sayılır). */
/** Bir duvarın pencere düzeni: normal (evin olağan pencereleri), az (iki dar uzun pencere), yok (çıplak duvar),
 *  camDuvar (zemin katta duvar boyu cam, üstte iki geniş pencere), cok (her katta iki-dört pencere). */
export type PencereDuzeni = 'normal' | 'az' | 'yok' | 'camDuvar' | 'cok' | 'ceyrek' | 'ikiDar';
export type EvPencereleri = {on?: PencereDuzeni; sag?: PencereDuzeni; sol?: PencereDuzeni; arka?: PencereDuzeni};

/** Bir yüzün pencereleri, yüzün kendi ekseninde: u = yüz boyunca (m, merkez 0), uzunluk L; y yukarı. */
/** Duvar yüksekliği (EskiEv H): pencere payı hesabı için. */
export const ESKI_EV_H = 5.7;
/** ceyrek: dört pencere, toplam alanı duvarın (L × 5,7) tam dörtte biri. */
export const yuzPencereleri = (duzen: PencereDuzeni, L: number, onYuz: boolean): {u: number; y: number; w: number; h: number}[] => {
	if (duzen === 'yok') return [];
	if (duzen === 'ikiDar') {
		// iki dar, iki kat boyu yarık pencere: toplam cam = duvarın tam dörtte biri (h = 0,25·H/0,3 ≈ 4,75 m)
		const w = L * 0.15;
		const h = (L * ESKI_EV_H * 0.25) / 2 / w;
		// ön yüzde kapı solda (x ≈ -2,3): yarıklar sağa kayar
		return onYuz ? [{u: -L * 0.04, y: 0.48, w, h}, {u: L * 0.3, y: 0.48, w, h}] : [{u: -L * 0.2, y: 0.48, w, h}, {u: L * 0.2, y: 0.48, w, h}];
	}
	if (duzen === 'ceyrek') {
		const w = Math.min(L * 0.3, 1.9);
		const h = (L * ESKI_EV_H * 0.25) / 4 / w;
		// ön yüzde kapı solda: zemin kattaki iki pencere yerine aynı alanda tek geniş pencere, kapının sağında
		if (onYuz) return [{u: L * 0.17, y: 0.7, w: 2 * w, h}, {u: -L * 0.22, y: 3.35, w, h}, {u: L * 0.22, y: 3.35, w, h}];
		return [[-0.22, 0.7], [0.22, 0.7], [-0.22, 3.35], [0.22, 3.35]].map(([f, y]) => ({u: f * L, y, w, h}));
	}
	if (duzen === 'az') return [{u: -L * 0.16, y: 3.25, w: 0.42, h: 1.55}, {u: L * 0.16, y: 3.25, w: 0.42, h: 1.55}];
	if (duzen === 'camDuvar') return [{u: onYuz ? 0.55 : 0, y: 0.55, w: onYuz ? L - 2.6 : L - 1.0, h: 2.35}, {u: -L * 0.24, y: 3.6, w: L * 0.3, h: 1.25}, {u: L * 0.24, y: 3.6, w: L * 0.3, h: 1.25}];
	if (duzen === 'cok') return [-0.33, -0.11, 0.11, 0.33].map((f) => ({u: f * L, y: 3.7, w: Math.min(1.2, L * 0.16), h: 1.0})).concat([{u: (onYuz ? 0.05 : -0.22) * L, y: 0.85, w: L * 0.2, h: 1.3}, {u: 0.3 * L, y: 0.85, w: L * 0.18, h: 1.3}]);
	return [{u: -L * 0.2, y: 3.7, w: Math.min(1.7, L * 0.24), h: 1.0}, {u: L * 0.2, y: 3.7, w: Math.min(1.7, L * 0.24), h: 1.0}, {u: onYuz ? L * 0.13 : 0, y: 0.75, w: Math.min(2.4, L * 0.32), h: 1.8}];
};

export const EskiEv: React.FC<{k: V3; w?: number; d?: number; tip?: 'kirma' | 'beşik'; don?: number; saydam?: number; kar?: boolean; buz?: boolean; o?: number; yan?: number; leke?: number; baca?: boolean; pvc?: boolean; metalBoru?: boolean; kutuBaca?: boolean; tuglaOn?: boolean; tuglaTum?: boolean; pencereler?: EvPencereleri}> = ({
	k,
	w = 7.6,
	d = 6.8,
	tip = 'kirma',
	don = 0,
	kar = false,
	buz = false,
	o = 0.9,
	yan = 0.4,
	leke = 0,
	baca = false,
	pvc = false,
	metalBoru = false,
	kutuBaca = false,
	tuglaOn = false,
	tuglaTum = false,
	pencereler,
}) => {
	// tuğla kaplamanın kalınlığı: ön duvar öğeleri (pencere, kapı) bunun önüne çıkar
	const tk = tuglaOn || tuglaTum ? 0.1 : 0;
	const H = 5.7;
	const egim = 0.42;
	const duvar = tekrarliDoku('eskiSiding', w / 2.4, H / 2.4);
	const kirma = useMemo(() => kirmaCatiGeo(w, d, o, egim), [w, d]);
	const besik = useMemo(() => {
		const z0 = d / 2 + o;
		const yuk = (d / 2) * Math.tan(egim);
		const s = new THREE.Shape();
		s.moveTo(-d / 2, 0);
		s.lineTo(d / 2, 0);
		s.lineTo(0, yuk);
		s.closePath();
		const g = new THREE.ExtrudeGeometry(s, {depth: w, bevelEnabled: false});
		g.translate(0, 0, -w / 2);
		g.rotateY(Math.PI / 2);
		return {g, yuk, z0};
	}, [w, d]);
	const on = d / 2;
	const T = P.turuncu;
	const tc = '#8a521f';
	return (
		<group position={k} rotation={[0, don, 0]} userData={{denetim: {montaj: true}}}>
			{/* temel */}
			<Kutu b={[w + 0.06, 0.4, d + 0.06]} renk="#d8d5cf" cizgi={0.4} />
			<Kutu b={[w, H - 0.4, d]} k={[0, 0.4, 0]} renk="#ffffff" map={duvar} cizgi={0.4} />
			{/* turuncu köşe dikmeleri + kat kuşağı */}
			{[
				[-w / 2, on],
				[w / 2, on],
				[-w / 2, -on],
				[w / 2, -on],
			].map(([x, z], i) => (
				<Kutu key={i} b={[0.14, H - 0.4, 0.14]} k={[x, 0.4, z]} renk={T} cizgi={0.4} cizgiRenk={tc} />
			))}
			<Kutu b={[w + 0.1, 0.12, d + 0.1]} k={[0, 3.05, 0]} renk={T} cizgi={0.4} cizgiRenk={tc} golgeAt={false} />
			{/* saçak altı + turuncu alın tahtası */}
			{tip === 'kirma' ? (
				<group position={[0, H, 0]}>
					<Kenarli geo={kirma.g} renk="#ffffff" map={doku('kiremit')} cizgi={0.45} esik={10} />
					<Kutu b={[kirma.x0 * 2 - 0.1, 0.05, kirma.z0 * 2 - 0.1]} k={[0, -0.07, 0]} renk="#e7e2d8" cizgi={0.3} golgeAt={false} />
					<Kutu b={[kirma.x0 * 2 + 0.04, 0.2, 0.06]} k={[0, -0.16, kirma.z0]} renk={T} cizgi={0.45} cizgiRenk={tc} />
					<Kutu b={[kirma.x0 * 2 + 0.04, 0.2, 0.06]} k={[0, -0.16, -kirma.z0]} renk={T} cizgi={0.45} cizgiRenk={tc} />
					<Kutu b={[0.06, 0.19, kirma.z0 * 2 - 0.06]} k={[kirma.x0, -0.165, 0]} renk={T} cizgi={0.45} cizgiRenk={tc} />
					<Kutu b={[0.06, 0.19, kirma.z0 * 2 - 0.06]} k={[-kirma.x0, -0.165, 0]} renk={T} cizgi={0.45} cizgiRenk={tc} />
				</group>
			) : (
				<group position={[0, H, 0]}>
					<Kenarli geo={besik.g} renk="#ffffff" map={duvar} cizgi={0.4} esik={30} />
					{[1, -1].map((s) => {
						const yarim = d / 2 + o;
						const uz = yarim / Math.cos(egim);
						return (
							<group key={s} position={[0, besik.yuk - (yarim / 2) * Math.tan(egim) + 0.1, (s * yarim) / 2]} rotation={[s * egim, 0, 0]}>
								<Kutu b={[w + 2 * yan, 0.16, uz]} k={[0, -0.08, 0]} renk="#ffffff" map={tekrarliDoku('kiremit', (w + 0.8) / 3, uz / 3)} cizgi={0.45} />
								<Kutu b={[w + 2 * yan - 0.04, 0.22, 0.07]} k={[0, -0.2, (s * uz) / 2]} renk={T} cizgi={0.45} cizgiRenk={tc} />
								{/* kar örtüsü: kiremidin üstünde; buz sırtı: saçak kenarında, karın içinden kalın çıkar */}
								{/* kar ve buz yan yana, iç içe değil: kar mahyadan 0,15 m sonra başlar (iki yamacın karı mahyada kesişmez),
								    buz varsa saçaktaki 0,46 m'lik şerit buzundur. Kendi montajları: geometri denetimi bu parçaları da tarar. */}
								{kar ? (() => {
									const a = -uz / 2 + 0.15;
									const b = uz / 2 - 0.04 - (buz ? 0.46 : 0);
									return <Kutu b={[w + 2 * yan - 0.08, 0.13, b - a]} k={[0, 0.081, (s * (a + b)) / 2]} renk={KAR} cizgi={0.3} denetim={{montaj: true, sinif: 'kar'}} />;
								})() : null}
								{buz ? <Kutu b={[w + 2 * yan - 0.14, 0.24, 0.46 - 0.004]} k={[0, 0.081, s * (uz / 2 - 0.04 - 0.23)]} renk={BUZ} cizgi={0.35} denetim={{montaj: true, sinif: 'kar'}} /> : null}
							</group>
						);
					})}
					{buz
						? [1, -1].map((s) => {
								const yarim = d / 2 + o;
								const uz = yarim / Math.cos(egim);
								const yc = besik.yuk - (yarim / 2) * Math.tan(egim) + 0.1;
								// alın tahtasının DIŞ alt köşesi (panel çerçevesinden döndürülmüş; tahtanın en alçak noktası):
								// sarkıtlar buradan sarkar. Tahtanın ortası alınırsa eğimden ötürü sarkıt ucu tahtanın içine girer.
								const L = uz / 2 + 0.035;
								const y = yc - 0.2 * Math.cos(egim) - L * Math.sin(egim);
								const z = s * (yarim + 0.035 * Math.cos(egim) - 0.2 * Math.sin(egim));
								return (
									<group key={`s${s}`} userData={{denetim: {montaj: true, sinif: 'kar'}}}>
										<Sarkitlar a={[-(w + 2 * yan - 0.2) / 2, y - 0.008, z]} b={[(w + 2 * yan - 0.2) / 2, y - 0.008, z]} tohum={s > 0 ? 3 : 7} />
									</group>
								);
							})
						: null}
				</group>
			)}
			{/* tuğla ön cephe (yeni evin "tuğla yüzü"): yalnız ön duvarda tek sıra tuğla kaplama, köşeden 0,6 m yanlara döner; yanlar ve arka siding kalır */}
			{tuglaOn || tuglaTum ? (
				<group userData={{denetim: {disi: true}}}>
					<Kutu b={[w + 0.12, H - 0.4, 0.1]} k={[0, 0.4, on + 0.05]} renk="#ffffff" map={tekrarliDoku('tugla', (w + 0.12) / 0.8, (H - 0.4) / 0.54)} cizgi={0.4} cizgiRenk="#6e3324" denetim={{disi: true}} />
					{/* ağlama delikleri (weep holes): alt sırada ~0,8 m arayla (kapının önü hariç) ve büyük pencerenin üstünde; koyu küçük boşluklar */}
					{[-1.25, -0.45, 0.35, 1.15, 1.95, 2.75].filter((x) => x < w / 2 - 0.2).concat([0.4, 1.0, 1.6]).map((x, i) => (
						<Kutu key={'ag' + i} b={[0.07, 0.065, 0.02]} k={[x, i < 6 ? 0.43 : 2.62, on + 0.105]} renk="#2b2622" cizgi={0} golgeAt={false} denetim={{disi: true}} />
					))}
					{/* tuğla yalnız öndeyse: tuğlanın siding'e döndüğü yerde beyaz köşe pervazı */}
					{!tuglaTum ? [1, -1].map((sx) => <Kutu key={'pv' + sx} b={[0.16, H - 0.4, 0.24]} k={[sx * (w / 2 + 0.09), 0.4, on - 0.7]} renk="#ffffff" cizgi={0.5} cizgiRenk="#8c867c" golgeAt={false} denetim={{disi: true}} />) : null}
					{tuglaTum ? <Kutu b={[w + 0.12, H - 0.4, 0.1]} k={[0, 0.4, -on - 0.05]} renk="#ffffff" map={tekrarliDoku('tugla', (w + 0.12) / 0.8, (H - 0.4) / 0.54)} cizgi={0.4} cizgiRenk="#6e3324" denetim={{disi: true}} /> : null}
					{[1, -1].map((sx) => (
						<Kutu key={sx} b={[0.1, H - 0.4, tuglaTum ? d : 0.6]} k={[sx * (w / 2 + 0.05), 0.4, tuglaTum ? 0 : on - 0.3]} renk="#ffffff" map={tekrarliDoku('tugla', (tuglaTum ? d : 0.6) / 0.8, (H - 0.4) / 0.54)} cizgi={0.4} cizgiRenk="#6e3324" denetim={{disi: true}} />
					))}
				</group>
			) : null}
			{/* pencereler (turuncu çerçeve); tuğla cephede tuğlanın önüne çıkar; pencereler verilmişse o yüz düzene göre */}
			{pencereler?.on ? yuzPencereleri(pencereler.on, w, true).map((p, i) => <Pencere key={'on' + i} eski camDuvar={pencereler.on === 'camDuvar' && i === 0} w={p.w} h={p.h} k={[p.u, p.y, on + tk]} />) : <>
				<Pencere eski w={1.7} h={1.0} k={[-1.6, 3.7, on + tk]} />
				<Pencere eski w={1.7} h={1.0} k={[1.6, 3.7, on + tk]} />
				<Pencere eski w={2.4} h={1.8} k={[1.0, 0.75, on + tk]} />
			</>}
			{pencereler?.sag ? yuzPencereleri(pencereler.sag, d, false).map((p, i) => <Pencere key={'sg' + i} eski camDuvar={pencereler.sag === 'camDuvar' && i === 0} w={p.w} h={p.h} k={[w / 2 + (tuglaTum ? 0.1 : 0), p.y, -p.u]} don={[0, Math.PI / 2, 0]} />) : <Pencere eski w={0.8} h={1.0} k={[w / 2 + (tuglaTum ? 0.1 : 0), 3.8, -1.4]} don={[0, Math.PI / 2, 0]} />}
			{pencereler?.sol ? yuzPencereleri(pencereler.sol, d, false).map((p, i) => <Pencere key={'sl' + i} eski camDuvar={pencereler.sol === 'camDuvar' && i === 0} w={p.w} h={p.h} k={[-w / 2 - (tuglaTum ? 0.1 : 0), p.y, p.u]} don={[0, -Math.PI / 2, 0]} />) : null}
			{pencereler?.arka ? yuzPencereleri(pencereler.arka, w, false).map((p, i) => <Pencere key={'ar' + i} eski camDuvar={pencereler.arka === 'camDuvar' && i === 0} w={p.w} h={p.h} k={[-p.u, p.y, -on - tk]} don={[0, Math.PI, 0]} />) : null}
			{/* üst yan pencerenin arka üst köşesinden aşağı inen koyu yağmur izi (kalkan duvarında) */}
			{leke > 0 ? <Kutu b={[0.024, 2.0 * leke, 0.13]} k={[w / 2 + 0.012, 4.32 - 2.0 * leke, -1.9]} renk="#6b5d4c" cizgi={0} golgeAt={false} denetim={{disi: true}} /> : null}
			{pencereler?.sag ? null : <Pencere eski w={0.8} h={1.0} k={[w / 2 + (tuglaTum ? 0.1 : 0), 1.4, 1.2]} don={[0, Math.PI / 2, 0]} />}
			{pencereler?.sol ? null : <Pencere eski w={0.8} h={1.0} k={[-w / 2 - (tuglaTum ? 0.1 : 0), 3.8, 1.2]} don={[0, -Math.PI / 2, 0]} />}
			{/* tuğla baca: arka yamaçtan, mahyanın 1 m üstüne çıkar (çatıyı deler: denetim dışı) */}
			{baca ? (
				<group userData={{denetim: {disi: true}}}>
					<Kutu b={[0.85, H + 2.0 - (H - 0.6), 0.75]} k={[-w / 4, H - 0.6, -0.75]} renk="#a4553d" cizgi={0.5} cizgiRenk="#6e3324" denetim={{disi: true}} />
					<Kutu b={[1.0, 0.14, 0.9]} k={[-w / 4, H + 2.0, -0.75]} renk="#8a8178" cizgi={0.5} denetim={{disi: true}} />
				</group>
			) : null}
			{/* çatıdan çıkan ince metal baca borusu (yoğuşmasız kombi: çift cidarlı boru) */}
			{metalBoru ? (
				<group userData={{denetim: {disi: true}}}>
					<Kutu b={[0.2, 1.9, 0.2]} k={[w / 4, H, -0.8]} renk="#9a9ea4" cizgi={0.5} denetim={{disi: true}} />
					<Kutu b={[0.36, 0.12, 0.36]} k={[w / 4, H + 1.9, -0.8]} renk="#6f7378" cizgi={0.5} denetim={{disi: true}} />
				</group>
			) : null}
			{/* hazır şöminenin sidingli kutusu: sağ kalkan duvarı boyunca (kameraya dönük, pencereden uzak) çatı hizasının üstüne çıkar, metal başlıklı */}
			{kutuBaca ? (
				<group userData={{denetim: {disi: true}}}>
					<Kutu b={[0.9, H + 1.5, 0.9]} k={[w / 2 + 0.47, 0, -2.55]} renk="#ffffff" map={duvar} cizgi={0.45} denetim={{disi: true}} />
					<Kutu b={[1.05, 0.14, 1.05]} k={[w / 2 + 0.47, H + 1.5, -2.55]} renk="#7d8186" cizgi={0.5} denetim={{disi: true}} />
				</group>
			) : null}
			{/* yoğuşmalı kombinin iki beyaz PVC borusu: yan duvardan dışarı (emiş + egzoz) */}
			{pvc ? (
				<group userData={{denetim: {disi: true}}}>
					{/* yuvarlak borular: duvardan yatay çıkar, dirsekle egzoz yukarı, emiş aşağı döner (uzaktan tahta parçası gibi okunuyordu) */}
					{([[2.25, -1], [2.8, 1]] as const).map(([z, yon]) => (
						<group key={z}>
							<Kenarli geo={pvcYatayGeo} konum={[w / 2 + 0.25, 1.15, z]} don={[0, 0, Math.PI / 2]} renk={PVC_RENK} cizgi={0.75} esik={30} />
							<Kenarli geo={pvcDirsekGeo} konum={[w / 2 + 0.5, 1.15, z]} renk={PVC_RENK} cizgi={0} />
							<Kenarli geo={pvcDikGeo} konum={[w / 2 + 0.5, 1.15 + yon * 0.21, z]} renk={PVC_RENK} cizgi={0.75} esik={30} />
						</group>
					))}
				</group>
			) : null}
			{/* kapı + kapı saçağı + basamak */}
			<Kutu b={[0.95, 2.1, 0.06]} k={[-2.3, 0.4, on + tk + 0.03]} renk="#d2cdc4" cizgi={0.55} golgeAt={false} />
			<Kutu b={[1.5, 0.08, 0.7]} k={[-2.3, 2.7, on + tk + 0.35]} renk="#e4dfd6" cizgi={0.5} />
			<Kutu b={[1.4, 0.2, 0.6]} k={[-2.3, 0, on + tk + 0.3]} renk={P.kil} cizgi={0.4} />
		</group>
	);
};

// yoğuşmalı kombinin PVC boruları (EskiEv pvc): Ø ~28 cm, beyaz
const PVC_RENK = '#f6f8fa';
const pvcYatayGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.5, 20);
const pvcDikGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.42, 20);
const pvcDirsekGeo = new THREE.SphereGeometry(0.145, 18, 12);

// ---------------------------------------------------------------- çevre
const agacGeo = new THREE.IcosahedronGeometry(1, 1);
const tasGeo = new THREE.IcosahedronGeometry(1, 0);

export const Agac: React.FC<{k: V3; o?: number}> = ({k, o = 1}) => (
	<group position={k} scale={o} userData={{denetim: {montaj: true}}}>
		<mesh castShadow position={[0, 1.0, 0]}>
			<cylinderGeometry args={[0.07, 0.09, 2.0, 8]} />
			<meshStandardMaterial color={P.govdeAgac} roughness={0.9} />
		</mesh>
		<Kenarli geo={agacGeo} konum={[0, 2.6, 0]} renk={P.agac} duz cizgi={0.22} esik={1} />
	</group>
);

export const Tas: React.FC<{k: V3; o?: number}> = ({k, o = 0.32}) => (
	<group position={[k[0], k[1] + o * 0.7, k[2]]} scale={[o, o * 0.75, o]}>
		<Kenarli geo={tasGeo} renk="#e9e7e3" duz cizgi={0.3} esik={1} />
	</group>
);

const govdeGeo = new RoundedBoxGeometry(1.75, 0.7, 4.0, 4, 0.22);
const kabinGeo = new RoundedBoxGeometry(1.55, 0.62, 2.1, 4, 0.2);
const camGeo = new RoundedBoxGeometry(1.58, 0.36, 2.0, 2, 0.12);
export const Araba: React.FC<{k: V3; don?: number}> = ({k, don = 0}) => (
	<group position={k} rotation={[0, don, 0]} scale={0.82} userData={{denetim: {montaj: true, sinif: 'arac'}}}>
		<Kenarli geo={govdeGeo} konum={[0, 0.62, 0]} renk={P.govde} cizgi={0.25} esik={40} />
		<Kenarli geo={kabinGeo} konum={[0, 1.2, -0.25]} renk={P.govde} cizgi={0.25} esik={40} />
		<Kenarli geo={camGeo} konum={[0, 1.22, -0.25]} renk={P.cam} cizgi={0.3} esik={40} golgeAt={false} />
		{[
			[-0.8, 1.25],
			[0.8, 1.25],
			[-0.8, -1.25],
			[0.8, -1.25],
		].map(([x, z], i) => (
			<mesh key={i} position={[x, 0.33, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
				<cylinderGeometry args={[0.33, 0.33, 0.22, 18]} />
				<meshStandardMaterial color={P.teker} roughness={0.8} />
			</mesh>
		))}
	</group>
);

/** Blok duvar: (x0,z0)→(x1,z1) doğrusu boyunca. */
export const BlokDuvar: React.FC<{a: [number, number]; b: [number, number]; h?: number}> = ({a, b, h = 1.1}) => {
	const dx = b[0] - a[0];
	const dz = b[1] - a[1];
	const L = Math.hypot(dx, dz);
	const aci = Math.atan2(-dz, dx);
	return (
		<group position={[(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]} rotation={[0, aci, 0]}>
			<Kutu b={[L, h, 0.16]} renk="#ffffff" map={tekrarliDoku('blok', L / 1.6, h / 0.8)} cizgi={0.4} />
			<Kutu b={[L + 0.04, 0.06, 0.2]} k={[0, h, 0]} renk="#dedbd5" cizgi={0.35} />
		</group>
	);
};

export const Dikme: React.FC<{k: V3}> = ({k}) => (
	<group position={k}>
		<Kutu b={[0.32, 1.35, 0.32]} renk={P.blok} cizgi={0.45} />
	</group>
);

/** Elektrik direği; tel uçları için tepe noktası döner. */
export const DIREK_H = 10.5;
export const Direk: React.FC<{k: V3}> = ({k}) => (
	// Direk, kolları ve trafo tek montaj: kollar ve trafo direğe kasıtlı olarak oturur.
	<group position={k} userData={{denetim: {montaj: true, sinif: 'yapi'}}}>
		<mesh castShadow position={[0, DIREK_H / 2, 0]}>
			<cylinderGeometry args={[0.13, 0.18, DIREK_H, 14]} />
			<meshStandardMaterial color="#dedcd8" roughness={0.9} />
		</mesh>
		<Kutu b={[1.1, 0.1, 0.1]} k={[0, DIREK_H - 0.6, 0]} renk="#d6d4cf" cizgi={0.4} />
		<Kutu b={[0.8, 0.1, 0.1]} k={[0, DIREK_H - 1.3, 0]} renk="#d6d4cf" cizgi={0.4} />
		<mesh castShadow position={[0, 4.2, 0.2]}>
			<cylinderGeometry args={[0.22, 0.22, 0.6, 14]} />
			<meshStandardMaterial color="#dcdad5" roughness={0.9} />
		</mesh>
	</group>
);

/** Direkler arası sarkık teller. */
export const Teller: React.FC<{direkler: V3[]}> = ({direkler}) => {
	const geo = useMemo(() => {
		const pts: number[] = [];
		const ofs = [
			[-0.5, DIREK_H - 0.6],
			[0.5, DIREK_H - 0.6],
			[-0.35, DIREK_H - 1.3],
			[0.35, DIREK_H - 1.3],
		];
		for (let i = 0; i + 1 < direkler.length; i++) {
			const a = direkler[i];
			const b = direkler[i + 1];
			for (const [oz, y] of ofs) {
				const N = 24;
				for (let j = 0; j < N; j++) {
					for (const u of [j / N, (j + 1) / N]) {
						const sark = Math.sin(Math.PI * u) * 0.6;
						pts.push(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + y - sark, a[2] + oz + (b[2] - a[2]) * u);
					}
				}
			}
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
		return g;
	}, [direkler]);
	return (
		<lineSegments geometry={geo}>
			<lineBasicMaterial color="#5a5650" transparent opacity={0.45} />
		</lineSegments>
	);
};

// ---------------------------------------------------------------- manken figür + mobilya (iç mekân seti)
const kapsul = (r: number, uz: number) => new THREE.CapsuleGeometry(r, uz, 4, 10);
const mGovde = kapsul(0.17, 0.42);
const mBas = new THREE.SphereGeometry(0.13, 16, 12);
const mBacak = kapsul(0.07, 0.82); // ayakta: 0–0,96 m, gövdeyle birleşir
const mUyluk = kapsul(0.07, 0.5);
const mBaldir = kapsul(0.07, 0.36); // oturan: ayak 0 → diz 0,5
const mKol = kapsul(0.055, 0.5);
/** Beyaz manken (insan figürü). poz: ayakta | oturan. Yükseklik ~1,7 m; k = ayak tabanı ortası. */
export const Manken: React.FC<{k: V3; don?: number; poz?: 'ayakta' | 'oturan'; renk?: string}> = ({k, don = 0, poz = 'ayakta', renk = '#f5f3ef'}) => {
	const otur = poz === 'oturan';
	const kalca = otur ? 0.5 : 0.9;
	const parca = (geo: THREE.BufferGeometry, p: V3, d: V3 = [0, 0, 0]) => <Kenarli geo={geo} konum={p} don={d} renk={renk} cizgi={0.18} esik={70} />;
	return (
		<group position={k} rotation={[0, don, 0]} userData={{denetim: {montaj: true}}}>
			{parca(mGovde, [0, kalca + 0.4, 0])}
			{parca(mBas, [0, kalca + 0.9, 0])}
			{otur ? (
				<>
					{parca(mUyluk, [-0.1, kalca, 0.32], [Math.PI / 2, 0, 0])}
					{parca(mUyluk, [0.1, kalca, 0.32], [Math.PI / 2, 0, 0])}
					{parca(mBaldir, [-0.1, 0.25, 0.64], [0, 0, 0])}
					{parca(mBaldir, [0.1, 0.25, 0.64], [0, 0, 0])}
				</>
			) : (
				<>
					{parca(mBacak, [-0.1, 0.48, 0])}
					{parca(mBacak, [0.1, 0.48, 0])}
				</>
			)}
			{/* kollar omuza bitişik (0,25'te omuzda boşluk görünüyordu) */}
			{parca(mKol, [-0.215, kalca + 0.38, 0.04], [0.1, 0, 0.08])}
			{parca(mKol, [0.215, kalca + 0.38, 0.04], [0.1, 0, -0.08])}
		</group>
	);
};

/** Basit mobilya parçaları (taban merkezli, +z öne bakar). */
export const Mobilya: React.FC<{tip: 'kanepe' | 'masa' | 'tv' | 'lamba' | 'yatak' | 'hali' | 'dolap'; k: V3; don?: number; renk?: string}> = ({tip, k, don = 0, renk}) => {
	const r = renk ?? (tip === 'hali' ? '#d9cdb8' : tip === 'tv' ? '#3a3a3c' : '#e9e4da');
	const a = '#c9a477';
	return (
		<group position={k} rotation={[0, don, 0]} userData={{denetim: {montaj: true}}}>
			{tip === 'kanepe' ? (
				<>
					<Kutu b={[2.0, 0.42, 0.85]} renk={r} cizgi={0.35} />
					<Kutu b={[2.0, 0.45, 0.22]} k={[0, 0.42, -0.32]} renk={r} cizgi={0.35} />
					{/* kolçaklar sırtlığın önünde biter (sırtlığın içinden geçiyordu) */}
					<Kutu b={[0.2, 0.25, 0.63]} k={[-0.9, 0.42, 0.112]} renk={r} cizgi={0.35} />
					<Kutu b={[0.2, 0.25, 0.63]} k={[0.9, 0.42, 0.112]} renk={r} cizgi={0.35} />
				</>
			) : tip === 'masa' ? (
				<>
					<Kutu b={[1.2, 0.05, 0.7]} k={[0, 0.7, 0]} renk={a} cizgi={0.35} />
					{[-0.52, 0.52].flatMap((x) => [-0.28, 0.28].map((z) => <Kutu key={`${x}${z}`} b={[0.06, 0.7, 0.06]} k={[x, 0, z]} renk={a} cizgi={0.3} />))}
				</>
			) : tip === 'tv' ? (
				<>
					<Kutu b={[1.6, 0.5, 0.45]} renk="#d8d1c4" cizgi={0.35} />
					<Kutu b={[1.3, 0.75, 0.06]} k={[0, 0.58, 0]} renk={r} cizgi={0.35} />
					<Kutu b={[0.2, 0.08, 0.06]} k={[0, 0.5, 0]} renk={r} cizgi={0.3} />
				</>
			) : tip === 'lamba' ? (
				<>
					<Kutu b={[0.3, 0.03, 0.3]} renk="#bfb8ab" cizgi={0.3} />
					<Kutu b={[0.04, 1.3, 0.04]} k={[0, 0.03, 0]} renk="#bfb8ab" cizgi={0.3} />
					<Kutu b={[0.4, 0.32, 0.4]} k={[0, 1.33, 0]} renk="#f3e6c8" cizgi={0.3} />
				</>
			) : tip === 'yatak' ? (
				<>
					<Kutu b={[1.6, 0.45, 2.0]} renk={r} cizgi={0.35} />
					<Kutu b={[1.6, 0.6, 0.1]} k={[0, 0.45, -0.95]} renk={a} cizgi={0.35} />
					<Kutu b={[1.3, 0.12, 0.4]} k={[0, 0.45, -0.6]} renk="#f7f5f1" cizgi={0.3} />
				</>
			) : tip === 'dolap' ? (
				<Kutu b={[1.0, 2.0, 0.55]} renk={r} cizgi={0.4} />
			) : (
				<Kutu b={[2.6, 0.015, 1.8]} k={[0, 0.006, 0]} renk={r} cizgi={0.25} golgeAt={false} />
			)}
		</group>
	);
};

/** Savaş sonrası Amerikan "ranch" evi: tek katlı, uzun, alçak eğimli kırma çatı (eski evin enine uzatılıp boyu
 *  kısaltılmış hali; İngiliz sıra evi gibi ölçekle kurulur). Sınır: ≈ 10,3 × 4,5 × 8,4 m (saçak dahil). */
export const RanchEv: React.FC<{k: V3}> = ({k}) => (
	<group position={k} scale={[1.22, 0.58, 1.05]} userData={{denetim: {montaj: true, kapsayan: true}}}>
		<EskiEv k={[0, 0, 0]} w={6.6} d={6.2} />
	</group>
);
