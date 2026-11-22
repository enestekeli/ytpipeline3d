/**
 * 軒 kalibrasyonu — kesit ev (önü kesik 2 katlı ahşap ev), yağmur, ıslak duvar,
 * blueprint zemini. Birim metre; kesit yüzü z=0, ev z=-D..0 arası.
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {BUZ, KAR, Kenarli, Kutu, P, Sarkitlar, tekrarliDoku} from './parcalar';

type V3 = [number, number, number];

export const AHSAP = '#e6c38e';
const AHSAP_CIZGI = '#8b6a43';
const IC = '#d8d7d3';
const DIS = '#d6d5d1';
const DIS_KUTU = '#c3c2be';
const CATI = '#b9b6b1';

export const KESIT = {W: 7.2, D: 4.0, t: 0.18, ust: 6.15, egim: 0.4};

/** Önü kesik iki katlı ev. sacak: çatı taşma (m). hayalet: blueprint görünümü.
 *  kar: çatıda kar örtüsü (kesitte kalınlığı görünür); buz: saçak ucunda buz sırtı + oluktan sarkıtlar. */
export const KesitEv: React.FC<{k: V3; sacak?: number; opak?: number; hayalet?: boolean; kutuTip?: boolean; kar?: boolean; buz?: boolean; cerceve?: boolean; baca?: boolean; pvc?: boolean; metalBoru?: boolean; somine?: boolean; degisim?: number}> = ({
	k,
	sacak = 0.6,
	opak = 1,
	hayalet = false,
	kutuTip = false,
	kar = false,
	buz = false,
	cerceve = false,
	baca = false,
	pvc = false,
	metalBoru = false,
	somine = false,
	degisim,
}) => {
	const {W, D, t, ust, egim} = KESIT;
	const X = W / 2;
	const z0 = -D / 2; // kutu merkezleri için
	const o = (v: number) => (hayalet ? v * 0.22 : 1) * opak; // gövde saydamlığı
	const ow = hayalet ? 0.22 * opak : opak; // ahşap elemanlar
	const okat = hayalet ? 0.8 * opak : opak; // döşeme tahtaları
	const cz = hayalet ? 0.75 : 0.42; // çizgi
	const disRenk = kutuTip ? DIS_KUTU : DIS;
	const sid = tekrarliDoku('siding', D / 2.4, ust / 2.4);
	const K = (p: {b: V3; k: V3; renk: string; ahsap?: boolean; kat?: boolean; map?: THREE.Texture | null; c?: number; don?: V3}) => (
		<Kutu
			b={p.b}
			k={p.k}
			renk={p.renk}
			map={p.map ?? null}
			don={p.don}
			cizgi={(p.c ?? 1) * cz}
			cizgiRenk={p.ahsap ? AHSAP_CIZGI : P.cizgi}
			opak={p.kat ? okat : p.ahsap ? ow : o(1)}
			golgeAt={!hayalet}
		/>
	);

	// çatı çizgisi: y = ust + 0.05 + (X - |x|) * egim
	const uzX = X + sacak;
	const L = uzX / Math.cos(Math.atan(egim));
	const aci = Math.atan(egim);
	const sirt = ust + 0.05 + X * egim;
	const ortaY = ust + 0.05 + (X - uzX / 2) * egim;

	const parcalar: React.ReactNode[] = [];
	// --- temel ayakları (束) + taban
	for (let x = -X + 0.3; x <= X - 0.2; x += 0.9) {
		parcalar.push(<K key={`ay${x}`} b={[0.1, 0.42, 0.1]} k={[x, 0.08, -0.15]} renk={AHSAP} ahsap />);
		parcalar.push(<K key={`ta${x}`} b={[0.22, 0.08, 0.22]} k={[x, 0, -0.15]} renk="#cfcdc8" />);
	}
	// --- 1. kat döşeme: kirişler + tahta
	parcalar.push(<K key="d1k" b={[W - 2 * t, 0.12, D]} k={[0, 0.5, z0]} renk={AHSAP} ahsap c={0.6} />);
	parcalar.push(<K key="d1" b={[W - 2 * t, 0.05, D]} k={[0, 0.62, z0]} renk="#ecd2a6" ahsap kat />);
	// --- 2. kat: kuşak kirişi + döşeme kirişleri (uçları kesitte görünür) + tahta
	parcalar.push(<K key="d2b" b={[W - 2 * t, 0.26, 0.16]} k={[0, 3.04, -0.08]} renk={AHSAP} ahsap />);
	for (let x = -X + 0.45; x < X - 0.2; x += 0.45) {
		parcalar.push(<K key={`dk${x}`} b={[0.09, 0.2, D - 0.2]} k={[x, 3.06, z0 - 0.1]} renk={AHSAP} ahsap c={0.7} />);
	}
	parcalar.push(<K key="d2" b={[W - 2 * t, 0.06, D]} k={[0, 3.3, z0]} renk="#ecd2a6" ahsap kat />);
	// --- tavan kirişleri + büyük çatı kirişi (小屋梁)
	for (let x = -X + 0.3; x < X - 0.2; x += 0.42) {
		parcalar.push(<K key={`tk${x}`} b={[0.06, 0.06, D - 0.1]} k={[x, 5.78, z0 - 0.05]} renk={AHSAP} ahsap c={0.6} />);
	}
	parcalar.push(<K key="km" b={[W - 2 * t, 0.3, 0.2]} k={[0, 5.85, -0.1]} renk={AHSAP} ahsap />);
	// --- iç arka duvar
	if (cerceve) {
		// zemin katın arka duvarı: sol yarıda alçıpan yok, çerçeve görünür (dikmeler 16 in ≈ 0,41 m arayla, alt plaka, çift üst plaka)
		const x0 = -X + t;
		const x1 = -0.2;
		parcalar.push(<K key="ia1" b={[X - t - x1, 2.38, 0.08]} k={[(x1 + X - t) / 2, 0.67, -D + 0.04]} renk={IC} c={0.5} />);
		parcalar.push(<K key="cAlt" b={[x1 - x0, 0.04, 0.09]} k={[(x0 + x1) / 2, 0.67, -D + 0.045]} renk={AHSAP} ahsap />);
		parcalar.push(<K key="cUst1" b={[x1 - x0, 0.04, 0.09]} k={[(x0 + x1) / 2, 2.95, -D + 0.045]} renk={AHSAP} ahsap />);
		parcalar.push(<K key="cUst2" b={[x1 - x0, 0.04, 0.09]} k={[(x0 + x1) / 2, 2.99, -D + 0.045]} renk={AHSAP} ahsap />);
		for (let x = x0 + 0.03; x <= x1 - 0.03; x += 0.41) parcalar.push(<K key={`cd${x}`} b={[0.045, 2.24, 0.09]} k={[x, 0.71, -D + 0.045]} renk={AHSAP} ahsap />);
	} else parcalar.push(<K key="ia1" b={[W - 2 * t, 2.38, 0.08]} k={[0, 0.67, -D + 0.04]} renk={IC} c={0.5} />);
	parcalar.push(<K key="ia2" b={[W - 2 * t, 2.42, 0.08]} k={[0, 3.36, -D + 0.04]} renk={IC} c={0.5} />);
	// --- dış duvarlar: dış kaplama + ahşap çekirdek + iç levha
	for (const s of [-1, 1]) {
		const xd = s * (X - 0.025);
		const xc = s * (X - 0.05 - 0.045);
		const xi = s * (X - t + 0.02);
		parcalar.push(<K key={`dd${s}`} b={[0.05, ust - 0.5, D]} k={[xd, 0.5, z0]} renk={kutuTip ? disRenk : '#ffffff'} map={kutuTip ? null : sid} />);
		parcalar.push(<K key={`dc${s}`} b={[0.09, ust - 0.5, D]} k={[xc, 0.5, z0]} renk="#ddd2bf" ahsap c={0.5} />);
		parcalar.push(<K key={`di${s}`} b={[0.04, ust - 0.5, D]} k={[xi, 0.5, z0]} renk="#e4e3e0" c={0.5} />);
		// kat arası metal bant (dışta)
		parcalar.push(<K key={`bd${s}`} b={[0.07, 0.07, D + 0.02]} k={[s * (X + 0.01), 3.08, z0]} renk="#bdbcb8" />);
		parcalar.push(<K key={`bt${s}`} b={[0.07, 0.07, D + 0.02]} k={[s * (X + 0.01), 0.5, z0]} renk="#bdbcb8" />);
		// çatı: ahşap kaplama tahtası + gri örtü
		parcalar.push(
			<group key={`ca${s}`} position={[s * (X - uzX / 2 + sacak), ortaY, z0]} rotation={[0, 0, -s * aci]}>
				<K b={[L, 0.1, D + 0.02]} k={[0, 0, 0]} renk={AHSAP} ahsap />
				<K b={[L + 0.04, 0.08, D + 0.06]} k={[0, 0.1, 0]} renk={CATI} />
				{/* kar ve buz yan yana: kar mahyadan 0,15 m sonra başlar, buz varsa saçaktaki 0,55 m'lik şerit buzdur; kendi montajları (denetlenir) */}
				{kar ? (() => {
					const a = -L / 2 + 0.15;
					const b = L / 2 - 0.03 - (buz ? 0.55 : 0);
					return (
						<group userData={{denetim: {montaj: true, sinif: 'kar'}}}>
							<K b={[b - a, 0.14, D]} k={[(s * (a + b)) / 2, 0.181, 0]} renk={KAR} c={0.7} />
						</group>
					);
				})() : null}
				{buz ? (
					<group userData={{denetim: {montaj: true, sinif: 'kar'}}}>
						<K b={[0.55 - 0.004, 0.26, D]} k={[s * (L / 2 - 0.03 - 0.275), 0.181, 0]} renk={BUZ} c={0.8} />
					</group>
				) : null}
			</group>,
		);
		if (buz) {
			// sarkıtlar: oluk varsa oluğun altından, yoksa çatı tahtasının ucundan (kesitte önden arkaya sıra)
			const xu = s * uzX + (sacak > 0.15 ? s * 0.08 : 0);
			const yu = ust + 0.05 - sacak * egim - (sacak > 0.15 ? 0.1 : 0.02);
			parcalar.push(
				<group key={`sk${s}`} userData={{denetim: {montaj: true, sinif: 'kar'}}}>
					<Sarkitlar a={[xu, yu - 0.004, -D + 0.15]} b={[xu, yu - 0.004, -0.05]} tohum={s > 0 ? 5 : 11} />
				</group>,
			);
		}
		// saçak ucu: alın tahtası + yağmur oluğu
		if (sacak > 0.15) {
			const xu = s * uzX;
			const yu = ust + 0.05 - sacak * egim;
			parcalar.push(<K key={`al${s}`} b={[0.04, 0.2, D + 0.06]} k={[xu, yu - 0.12, z0]} renk={AHSAP} ahsap />);
			parcalar.push(<K key={`ol${s}`} b={[0.16, 0.1, D + 0.03]} k={[xu + s * 0.08, yu - 0.1, z0]} renk="#c6c4c0" />);
		}
		// çatı makası: dikmeler (束)
		parcalar.push(
			<K key={`mk${s}`} b={[0.1, (X - 1.8) * egim + 0.03, 0.1]} k={[s * 1.8, ust, -0.15]} renk={AHSAP} ahsap />,
		);
	}
	// orta dikme + payandalar
	parcalar.push(<K key="mo" b={[0.12, sirt - ust - 0.05, 0.12]} k={[0, ust, -0.15]} renk={AHSAP} ahsap />);
	for (const s of [-1, 1]) {
		const a = Math.atan2(0.75, 1.1);
		parcalar.push(
			<group key={`py${s}`} position={[s * 0.6, ust + 0.65, -0.15]} rotation={[0, 0, s * (Math.PI / 2 - a)]}>
				<K b={[0.08, 1.3, 0.08]} k={[0, -0.65, 0]} renk={AHSAP} ahsap />
			</group>,
		);
	}
	// mahya
	parcalar.push(<K key="mh" b={[0.18, 0.12, D + 0.06]} k={[0, sirt + 0.12, z0]} renk="#a9a6a1" />);

	// kazan (zemin kat, sağ arka) + baca kanalı ya da PVC çıkışı
	if (baca || pvc || metalBoru) {
		const bx = X - 1.0;
		const bz = -D * 0.62;
		// baca + pvc birlikte: fırın değişmiş; yeni (açık renk, alçak) fırın PVC ile çıkar, tuğla bacanın tabanı kapalı, bacada yalnız su ısıtıcı kalır.
		// degisim (0..1, baca ile): bu değişimin canlandırması — fırın alçalıp renk değiştirir, PVC borular duvara doğru uzar, baca tabanı kapanır.
		const yu = baca ? (degisim ?? (pvc ? 1 : 0)) : 0;
		const yetim = baca && yu > 0;
		parcalar.push(<K key="kz" b={[1.0, 1.35 - 0.3 * yu, 0.8]} k={[bx, 0.62, bz]} renk={baca && yu < 0.5 ? "#6f6a63" : "#c9ccd0"} />);
		if (baca) {
			// su ısıtıcı: kazanın solunda, bağlantı borusuyla aynı baca kanalına
			parcalar.push(<K key="si" b={[0.55, 1.25, 0.55]} k={[bx - 0.95, 0.62, bz]} renk="#d9d4c8" />);
			parcalar.push(<Kutu key="sib" b={[0.62, 0.09, 0.09]} k={[bx - 0.62, 1.9, bz]} renk="#8f9398" cizgi={0.5 * cz} opak={o(1)} denetim={{disi: true}} />);
			const ustY = sirt - bx * egim + 1.1;
			parcalar.push(<Kutu key="bc" b={[0.62, ustY - 1.97, 0.62]} k={[bx, 1.97, bz]} renk="#a4553d" cizgi={0.5 * cz} cizgiRenk="#6e3324" opak={o(1)} denetim={{disi: true}} />);
			parcalar.push(<Kutu key="bk" b={[0.78, 0.12, 0.78]} k={[bx, ustY, bz]} renk="#8a8178" cizgi={0.5 * cz} opak={o(1)} denetim={{disi: true}} />);
			if (yetim) parcalar.push(<Kutu key="bta" b={[0.7, 0.08, 0.7]} k={[bx, 1.93, bz]} renk="#5d5852" cizgi={0.5 * cz} opak={o(Math.min(1, yu * 1.5))} denetim={{disi: true}} />);
			if (somine) {
				// üst katta aynı bacaya bağlı şömine: tuğla çerçeve, koyu ocak ağzı, raf
				const sx = bx - 0.81;
				parcalar.push(<Kutu key="sm" b={[1.0, 0.95, 0.5]} k={[sx, 3.33, bz]} renk="#a4553d" cizgi={0.5 * cz} cizgiRenk="#6e3324" opak={o(1)} denetim={{disi: true}} />);
				parcalar.push(<Kutu key="smo" b={[0.56, 0.5, 0.06]} k={[sx, 3.4, bz + 0.25]} renk="#2e2a27" cizgi={0.4 * cz} opak={o(1)} denetim={{disi: true}} />);
				parcalar.push(<Kutu key="smr" b={[1.12, 0.06, 0.6]} k={[sx, 4.28, bz]} renk={AHSAP} cizgi={0.4 * cz} cizgiRenk={AHSAP_CIZGI} opak={o(1)} denetim={{disi: true}} />);
			}
		}
		if (metalBoru) {
			// yoğuşmasız kombi: kazandan çerçevenin içinden çatıya ince metal boru (tuğla yok)
			const ustY = sirt - bx * egim + 0.9;
			parcalar.push(<Kutu key="mb" b={[0.24, ustY - 1.97, 0.24]} k={[bx, 1.97, bz]} renk="#9a9ea4" cizgi={0.5 * cz} opak={o(1)} denetim={{disi: true}} />);
			parcalar.push(<Kutu key="mbk" b={[0.42, 0.12, 0.42]} k={[bx, ustY, bz]} renk="#6f7378" cizgi={0.5 * cz} opak={o(1)} denetim={{disi: true}} />);
		}
		if (pvc || yetim) {
			// iki beyaz PVC boru, kazandan sağ duvarın dışına; uzak plandan da seçilecek kalınlıkta (değişimde duvara doğru uzar)
			const x0 = bx + 0.5;
			const x1 = x0 + (X + 0.7 - x0) * (baca ? Math.max(0.02, yu) : 1);
			for (const [i, y] of [1.45, 1.85].entries()) parcalar.push(<Kutu key={`pv${i}`} b={[x1 - x0, 0.2, 0.2]} k={[(x0 + x1) / 2, y, bz]} renk="#ffffff" cizgi={0.6 * cz} opak={o(1)} denetim={{disi: true}} />);
		}
	}
	return <group position={k} userData={{denetim: {montaj: true}}}>{parcalar}</group>;
};

// ---------------------------------------------------------------- ıslak duvar
/** Duvar dış yüzüne (-x yönü) yapışan ıslaklık lekesi. kuru: üstten kuru kalan yükseklik (m). */
export const IslakDuvar: React.FC<{x: number; y0: number; y1: number; D: number; kuru: number; opak: number}> = ({x, y0, y1, D, kuru, opak}) => {
	const tex = useMemo(() => {
		const c = document.createElement('canvas');
		c.width = 256;
		c.height = 512;
		const g = c.getContext('2d')!;
		let tohum = 7;
		const r = () => ((tohum = (tohum * 16807) % 2147483647) / 2147483647);
		const H = 512;
		const kuruPx = (kuru / (y1 - y0)) * H;
		for (let i = 0; i < 700; i++) {
			const px = r() * 256;
			const py = kuruPx + r() * (H - kuruPx);
			const yak = Math.min(1, (py - kuruPx) / 60);
			const rr = 6 + r() * 22;
			const grd = g.createRadialGradient(px, py, 0, px, py, rr);
			grd.addColorStop(0, `rgba(78,98,140,${0.28 * yak})`);
			grd.addColorStop(1, 'rgba(78,98,140,0)');
			g.fillStyle = grd;
			g.fillRect(px - rr, py - rr, rr * 2, rr * 2);
		}
		// akıntı izleri
		g.strokeStyle = 'rgba(70,90,135,0.22)';
		g.lineWidth = 1.5;
		for (let i = 0; i < 26; i++) {
			const px = r() * 256;
			g.beginPath();
			let py = kuruPx + 40 + r() * 80;
			g.moveTo(px, py);
			let xx = px;
			while (py < H) {
				py += 8 + r() * 10;
				xx += (r() - 0.5) * 4;
				g.lineTo(xx, py);
			}
			g.stroke();
		}
		const t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		return t;
	}, [kuru, y0, y1]);
	return (
		<mesh position={[x, (y0 + y1) / 2, -D / 2]} rotation={[0, -Math.PI / 2, 0]}>
			<planeGeometry args={[D, y1 - y0]} />
			<meshBasicMaterial map={tex} transparent opacity={opak} depthWrite={false} toneMapped={false} />
		</mesh>
	);
};

// ---------------------------------------------------------------- yağmur
/** Deterministik yağmur: rüzgârla soldan sağa eğik çizgiler. */
export const Yagmur: React.FC<{sn: number; opak: number; alan: [number, number, number, number, number, number]; adet?: number; egim?: number}> = ({
	sn,
	opak,
	alan,
	adet = 2600,
	egim = 0.38, // rüzgâr: yatay/dikey
}) => {
	const [x0, x1, y0, y1, za, zb] = alan;
	const veri = useMemo(() => {
		let tohum = 11;
		const r = () => ((tohum = (tohum * 16807) % 2147483647) / 2147483647);
		return Array.from({length: adet}, () => ({x: r(), y: r(), z: r(), v: 0.8 + r() * 0.4, mavi: r(), boy: 0.45 + r() * 0.5}));
	}, [adet]);
	const ref = React.useRef<THREE.InstancedMesh>(null);
	const geo = useMemo(() => new THREE.PlaneGeometry(0.016, 1), []);
	React.useLayoutEffect(() => {
		const m = ref.current;
		if (!m) return;
		const o = new THREE.Object3D();
		const H = y1 - y0;
		const Wd = x1 - x0;
		const c = new THREE.Color();
		veri.forEach((d, i) => {
			const dus = (d.y * H + sn * 9 * d.v) % H;
			const y = y1 - dus;
			const x = x0 + ((d.x * Wd + sn * 9 * d.v * egim) % Wd);
			o.position.set(x, y, za + d.z * (zb - za));
			o.rotation.set(0, 0, Math.atan(egim));
			o.scale.set(1, d.boy, 1);
			o.updateMatrix();
			m.setMatrixAt(i, o.matrix);
			c.set(d.mavi > 0.55 ? '#5d82c9' : '#9aa6b8');
			m.setColorAt(i, c);
		});
		m.instanceMatrix.needsUpdate = true;
		if (m.instanceColor) m.instanceColor.needsUpdate = true;
	}, [sn, veri, x0, x1, y0, y1, za, zb]);
	return (
		<instancedMesh ref={ref} args={[geo, undefined, adet]} frustumCulled={false}>
			<meshBasicMaterial transparent opacity={0.45 * opak} depthWrite={false} toneMapped={false} />
		</instancedMesh>
	);
};

// ---------------------------------------------------------------- blueprint zemini
const taramaDoku = () => {
	const c = document.createElement('canvas');
	c.width = 256;
	c.height = 256;
	const g = c.getContext('2d')!;
	g.clearRect(0, 0, 256, 256);
	g.strokeStyle = 'rgba(55,55,65,0.55)';
	g.lineWidth = 1.2;
	for (let i = -256; i < 512; i += 9) {
		g.beginPath();
		g.moveTo(i, 256);
		g.lineTo(i + 256, 0);
		g.stroke();
	}
	const t = new THREE.CanvasTexture(c);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(5, 3);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
};

/** Toprak katmanı sınırı: blok ön yüzünde dalgalı ince çizgi. */
const Dalga: React.FC = () => {
	const geo = useMemo(() => {
		const pts: THREE.Vector3[] = [];
		for (let x = -8; x <= 8; x += 0.1) pts.push(new THREE.Vector3(x, -4.3 + 0.22 * Math.sin(x * 0.7) + 0.1 * Math.sin(x * 1.9), 0.52));
		return new THREE.BufferGeometry().setFromPoints(pts);
	}, []);
	return (
		<line>
			<primitive object={geo} attach="geometry" />
			<lineBasicMaterial color="#f2f2f5" transparent opacity={0.8} />
		</line>
	);
};

/** Kesit zemin bloğu (taralı) + kazıklar. */
export const ZeminKesit: React.FC<{opak: number}> = ({opak}) => {
	const t = useMemo(taramaDoku, []);
	const kazikGeo = useMemo(() => new THREE.CylinderGeometry(0.2, 0.2, 7, 18), []);
	return (
		<group>
			<Kenarli geo={useMemo(() => new THREE.BoxGeometry(16, 8, 5), [])} konum={[0, -4.03, -2]} renk="#ffffff" map={t} opak={0.75 * opak} cizgi={0.6} golgeAt={false} />
			<Dalga />
			{/* temel tablası */}
			<Kutu b={[8.4, 0.35, 4.6]} k={[0, -0.36, -2]} renk="#dcdad5" cizgi={0.6} opak={0.8 * opak} golgeAt={false} />
			{[-3, -1, 1, 3].map((x) => (
				<group key={x}>
					<Kenarli geo={kazikGeo} konum={[x, -3.85, -0.3]} renk="#d9d7d2" opak={0.85 * opak} cizgi={0.4} esik={30} golgeAt={false} />
					<Kutu b={[0.7, 0.25, 0.7]} k={[x, -0.62, -0.3]} renk="#d0cec9" cizgi={0.5} opak={0.85 * opak} golgeAt={false} />
				</group>
			))}
		</group>
	);
};
