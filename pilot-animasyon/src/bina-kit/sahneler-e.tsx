/**
 * Bina kiti — sahne tipleri E: TESİSAT (2026-11-15, banyo ıslak duvarı videosu).
 *
 * tesisatKesit: önü kesik iki katlı ev; üst katta (istenirse alt katta da) banyo. Lavabo, klozet, duş,
 *   sifon (U dirsek + içindeki su), dallar (eğimli), ana boru (stack) ve çatıdan çıkan havalandırma ucu.
 *   Boru içeride (ABD / yeni) ya da dış duvarda (eski İngiliz evi); eski Londra iki boru düzeninde lavabo
 *   atığı dışarıda ızgaralı gideğe (gully) boşalır. Su ve hava parçacıkları boruda akar.
 * sifonDetay: krem paftada 2B detay çizimi. 'sifon' modu: sifon, su contası, savak, sifon kolu, eğim,
 *   havalandırma; eğim artınca kol düşüşü çapı geçer ve havalandırma ağzı savağın altına iner. 'dallar'
 *   modu: ana boruya bağlı dallar ölçekli uzunluklarıyla (lavabo kısa, klozet uzun "tasma").
 *
 * Binme kuralı: hiçbir yüzey komşusuyla aynı düzlemde değil (en az 1 cm); borular duvar yüzünün 2 cm önünde.
 * Kesit yüzü z = 0, ev z = -L..0, zemin yüzü y = 0 (toprak bloğu; Sahne3D ızgara zemini kapalı).
 */
import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import * as THREE from 'three';
import {CizimIlerleme, Kenarli, Kutu, tekrarliDoku} from '../noki/parcalar';
import {Delta, RevizyonBulutu} from './pafta';
import type {SahneBilesen} from './sahneler-a';
import {type DisEtiketGirdi, ETIKET_BOY, KenarEtiketleri} from './sahneler-d';
import {kameraBeklet, kameraOrnekle} from './sahne-cekirdegi';
import {MONO, PAFTA, RENK, Sahne3D, TEKNIK, type V3, ara, useKavramRengi, useYazi, yumusat} from './temel';

// ================================================================ ortak ölçüler
const W = 7.0; // ev genişliği
const L = 3.6; // kesit derinliği
const T = 0.24; // dış duvar
const ZEMIN_UST = 0.3; // zemin kat döşemesinin üstü
const KAT1_ALT = 2.9; // üst kat döşemesinin altı
const KAT1_UST = 3.18; // üst kat döşemesinin üstü
const TAVAN = 5.7; // tavan
const EGIM = 0.62;
const SACAK = 0.45;
const TOPRAK_ALT = -1.5;
const BORU = '#8f969d';
const BORU_KOYU = '#6f767d';
const SU = '#4f86c6';
const SERAMIK = '#f7f6f3';

export type TesisatYerlesim = 'tek-duvar' | 'daginik';
export type TesisatKolon = {
	yerlesim?: TesisatYerlesim;
	/** Ana boru: 'ic' (duvarın içinde, çatıdan çıkar) | 'dis' (dış duvarda, saçağın üstüne çıkar). */
	kolon?: 'ic' | 'dis';
	/** Alt katta da aynı düzende banyo (üst üste banyolar). */
	altBanyo?: boolean;
	/** Duş (false: yalnız lavabo + klozet, eski ev). */
	dus?: boolean;
	/** Eski Londra iki boru düzeni: lavabo atığı ayrı boruyla dışarıdaki ızgaralı gideğe boşalır. */
	gully?: boolean;
	tugla?: boolean;
	baslik?: string;
	t?: number;
};
export type TesisatCapa = 'lavabo' | 'sifon' | 'klozet' | 'dus' | 'kolon' | 'cati-boru' | 'dal' | 'gully' | 'banyo' | 'zemin' | 'alt-banyo' | 'kanal';
export const TESISAT_CAPALARI: TesisatCapa[] = ['lavabo', 'sifon', 'klozet', 'dus', 'kolon', 'cati-boru', 'dal', 'gully', 'banyo', 'zemin', 'alt-banyo', 'kanal'];
export type TesisatKesitP = {
	kolonlar: TesisatKolon[];
	/** Su akışı: hangi armatürden, ne zaman. */
	su?: {t: number; kaynak?: 'lavabo' | 'klozet' | 'dus' | 'hepsi'}[];
	/** Havanın ana borudan yukarı çıkıp çatıdan çıkması. */
	hava?: {t: number};
	/** Boş ev: sifonlardaki su `sure` sn içinde buharlaşıp dibe iner (conta kopar). */
	kuru?: {t: number; sure?: number};
	/** Kopmuş contadan kanalizasyon gazı ana borudan lavabo sifonuna, oradan banyoya yükselir (kuru ile). */
	gaz?: {t: number};
	/** Islak duvar vurgusu (banyonun arka duvarı turuncuya döner). */
	duvarVurgu?: {t: number; kolon?: number};
	etiketler?: {t: number; kolon?: number; n: TesisatCapa; metin: string; isaret?: boolean; bitis?: number}[];
	/** 'banyo' (tek evde varsayılan): banyo + ana boru + çatı ucu; 'ev': bütün ev ve toprak. */
	kadraj?: 'banyo' | 'ev';
	yakin?: {t: number; kolon?: number; n?: TesisatCapa | 'genel'; olcek?: number}[];
};

type Duzen = {
	cx: number;
	bx0: number; // banyo iç sol (bölme duvarın sağ yüzü)
	bx1: number; // banyo iç sağ (dış duvarın iç yüzü)
	kolonX: number;
	kolonZ: number;
	dis: boolean;
	lavaboX: number;
	klozetX: number;
	dusX: number;
	lavaboZ: number; // lavabo dalının z'si (arka duvar önü)
	klozetZ: number;
	dusZ: number;
	klozetYan: boolean; // dağınık: klozet bölme duvarında
};

const ARKA = -L + T; // arka duvarın iç yüzü
const GULLY_X = (d: {cx: number}) => d.cx + W / 2 + 0.45;
const GULLY_Z = -1.0;
const duzenKur = (k: TesisatKolon, cx: number): Duzen => {
	const bx0 = cx + 0.46;
	const bx1 = cx + W / 2 - T;
	const dis = k.kolon === 'dis';
	const kolonX = dis ? cx + W / 2 + 0.15 : bx1 - 0.22;
	const kolonZ = dis ? -0.6 : ARKA + 0.2; // dış boru yan duvarın ön tarafında (kesitten görünsün)
	const daginik = k.yerlesim === 'daginik';
	const dusVar = k.dus !== false;
	if (daginik) {
		return {cx, bx0, bx1, kolonX, kolonZ, dis, klozetX: bx0 + 0.03, klozetZ: -1.65, klozetYan: true, lavaboX: bx0 + 1.3, lavaboZ: ARKA + 0.06, dusX: bx1 - 0.5, dusZ: -1.37};
	}
	return dusVar
		? {cx, bx0, bx1, kolonX, kolonZ, dis, dusX: bx0 + 0.5, dusZ: ARKA + 0.06, lavaboX: bx0 + 1.32, lavaboZ: ARKA + 0.06, klozetX: bx0 + 2.08, klozetZ: ARKA + 0.06, klozetYan: false}
		: {cx, bx0, bx1, kolonX, kolonZ, dis, dusX: bx0 + 0.5, dusZ: ARKA + 0.06, lavaboX: bx0 + 0.75, lavaboZ: ARKA + 0.06, klozetX: bx0 + 1.75, klozetZ: ARKA + 0.06, klozetYan: false};
};

/** Kat tabanı (döşeme üstü) ve armatür yükseklikleri. */
const katTaban = (alt: boolean) => (alt ? ZEMIN_UST : KAT1_UST);
const LAVABO_Y = 0.86;
const SIFON_Y = 0.5;

// ---------------------------------------------------------------- yollar (su akışı + borular)
type Yol = V3[];
const yollar = (d: Duzen, alt: boolean, k: TesisatKolon) => {
	const f = katTaban(alt);
	const pz = ARKA + 0.12; // borular arka duvar yüzünün 12 cm önünde (en kalın dal r 0,075)
	// dal yüksekliği: armatürden ana boruya doğru düşer (görünür eğim)
	const dalY = (x: number) => f + 0.16 + 0.05 * Math.abs(x - d.kolonX);
	const kolonGiris = (y: number): V3 => [d.kolonX, y, d.kolonZ];
	const dalSonY = f + 0.12;
	// dış boruya: arka duvar boyunca sağ köşeye, yan duvar boyunca öne, duvardan dışarı
	const disGecis = (y: number): V3[] => (d.dis ? [[d.bx1 - 0.12, y, pz], [d.bx1 - 0.12, y - 0.01, d.kolonZ], [d.cx + W / 2 + 0.02, y - 0.02, d.kolonZ], [d.kolonX, y - 0.03, d.kolonZ]] : [kolonGiris(y)]);
	const lavabo: Yol = k.gully
		? [[d.lavaboX, f + LAVABO_Y - 0.05, d.lavaboZ + 0.2], [d.lavaboX, f + SIFON_Y, d.lavaboZ + 0.2], [d.lavaboX + 0.06, f + SIFON_Y + 0.08, d.lavaboZ + 0.14], [d.lavaboX + 0.14, f + SIFON_Y + 0.05, pz], [d.bx1 - 0.1, f + SIFON_Y, pz], [d.bx1 - 0.1, f + SIFON_Y - 0.01, GULLY_Z], [d.cx + W / 2 + 0.05, f + SIFON_Y - 0.03, GULLY_Z], [GULLY_X(d), f + SIFON_Y - 0.05, GULLY_Z], [GULLY_X(d), 0.25, GULLY_Z]]
		: [[d.lavaboX, f + LAVABO_Y - 0.05, d.lavaboZ + 0.2], [d.lavaboX, f + SIFON_Y, d.lavaboZ + 0.2], [d.lavaboX + 0.06, f + SIFON_Y + 0.08, d.lavaboZ + 0.14], [d.lavaboX + 0.14, f + SIFON_Y + 0.05, pz], [d.lavaboX + 0.2, dalY(d.lavaboX + 0.2), pz], ...disGecis(dalSonY)];
	const klozet: Yol = d.klozetYan
		? [[d.klozetX + 0.42, f + 0.2, d.klozetZ], [d.klozetX + 0.42, f + 0.14, d.klozetZ], [d.klozetX + 0.42, f + 0.14 + 0.03 * Math.abs(d.klozetX - d.kolonX), pz], [d.kolonX - 0.1, dalSonY, pz], ...disGecis(dalSonY)]
		: [[d.klozetX, f + 0.22, d.klozetZ + 0.32], [d.klozetX, f + 0.2, pz], ...disGecis(dalSonY)];
	const dus: Yol = d.klozetYan
		? [[d.dusX, f + 0.08, d.dusZ + 0.42], [d.dusX, f + 0.05, d.dusZ + 0.42], [d.dusX, f + 0.05, pz], [d.kolonX - 0.1, dalSonY - 0.02, pz], ...disGecis(dalSonY - 0.02)]
		: [[d.dusX, f + 0.08, d.dusZ + 0.4], [d.dusX, f + 0.05, pz], [d.dusX + 0.25, dalY(d.dusX + 0.25), pz], ...disGecis(dalSonY)];
	return {lavabo, klozet, dus};
};

/** Ana borunun alt ucundan toprak altındaki kanala. */
const kanalYolu = (d: Duzen): Yol => [
	[d.kolonX, -0.55, d.kolonZ],
	[d.kolonX + 0.3, -0.7, d.kolonZ + 0.3],
	[d.cx + W / 2 + 3.2, -0.85, -0.6],
];

// ---------------------------------------------------------------- 3B parçalar
export const kutuA = (a: [number, number, number, number, number, number], renk: string, ek: {map?: THREE.Texture | null; cizgi?: number; opak?: number; golge?: boolean; denetim?: import('./denetim').DenetimVeri} = {}) => {
	const [x0, x1, y0, y1, z0, z1] = a;
	if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return null;
	return <Kutu b={[x1 - x0, y1 - y0, z1 - z0]} k={[(x0 + x1) / 2, y0, (z0 + z1) / 2]} renk={renk} map={ek.map ?? null} cizgi={ek.cizgi ?? 0.45} opak={ek.opak} golgeAt={ek.golge ?? true} denetim={ek.denetim} />;
};

/** Boru: noktalar arasında düz parçalar (köşeler küçük kürelerle). */
const BoruHatti: React.FC<{yol: Yol; r: number; renk?: string; op?: number}> = ({yol, r, renk = BORU, op: op0 = 1}) => {
	const cz = React.useContext(CizimIlerleme);
	const op = op0 * ara(cz, [0.35, 0.7], [0, 1]);
	const geo = useMemo(() => new THREE.CylinderGeometry(r, r, 1, 14, 1, false), [r]);
	const kure = useMemo(() => new THREE.SphereGeometry(r * 1.02, 12, 10), [r]);
	if (op <= 0.001) return null;
	const parca: React.ReactNode[] = [];
	for (let i = 0; i < yol.length - 1; i++) {
		const a = new THREE.Vector3(...yol[i]);
		const b = new THREE.Vector3(...yol[i + 1]);
		const boy = a.distanceTo(b);
		if (boy < 0.01) continue;
		const orta = a.clone().add(b).multiplyScalar(0.5);
		const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
		const e = new THREE.Euler().setFromQuaternion(q);
		parca.push(
			<mesh key={`c${i}`} geometry={geo} position={orta.toArray()} rotation={[e.x, e.y, e.z]} scale={[1, boy, 1]} castShadow>
				<meshStandardMaterial color={renk} roughness={0.55} metalness={0.15} transparent={op < 1} opacity={op} />
			</mesh>,
		);
		if (i > 0)
			parca.push(
				<mesh key={`k${i}`} geometry={kure} position={a.toArray()}>
					<meshStandardMaterial color={renk} roughness={0.55} metalness={0.15} transparent={op < 1} opacity={op} />
				</mesh>,
			);
	}
	return <group userData={{denetim: {montaj: true, sinif: 'boru', icineGirebilir: ['boru', 'zemin', 'yapi', 'tesisat']}}}>{parca}</group>;
};

/** Sifon (U dirsek) + içindeki su. (x,y,z) = dirseğin dibi. */
const Sifon: React.FC<{x: number; y: number; z: number; su: number}> = ({x, y, z, su: su0}) => {
	const suRenk = useKavramRengi('su', SU);
	const cz = React.useContext(CizimIlerleme);
	const su = su0 * ara(cz, [0.5, 0.8], [0, 1]);
	const egri = useMemo(() => {
		const c = new THREE.CatmullRomCurve3([
			new THREE.Vector3(-0.0, 0.28, 0),
			new THREE.Vector3(0, 0.08, 0),
			new THREE.Vector3(0.06, 0, 0),
			new THREE.Vector3(0.12, 0.08, 0),
			new THREE.Vector3(0.12, 0.16, -0.06),
		]);
		return new THREE.TubeGeometry(c, 40, 0.045, 12, false);
	}, []);
	const suGeo = useMemo(() => {
		const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.02, 0.02, 0), new THREE.Vector3(0.06, 0.0, 0), new THREE.Vector3(0.1, 0.02, 0), new THREE.Vector3(0.12, 0.1, 0)]);
		return new THREE.TubeGeometry(c, 30, 0.028, 10, false);
	}, []);
	return (
		<group position={[x, y, z]} scale={1.35} userData={{denetim: {montaj: true, sinif: 'tesisat'}}}>
			<mesh geometry={egri}>
				<meshStandardMaterial color="#d6dbe0" transparent opacity={0.5} depthWrite={false} roughness={0.3} />
			</mesh>
			{su > 0.01 ? (
				<mesh geometry={suGeo} scale={[1, Math.max(0.05, su), 1]}>
					<meshBasicMaterial color={suRenk} toneMapped={false} />
				</mesh>
			) : null}
		</group>
	);
};

export const Lavabo: React.FC<{x: number; f: number; z: number; su: number}> = ({x, f, z, su}) => (
	<group userData={{denetim: {montaj: true, sinif: 'tesisat'}}}>
		{kutuA([x - 0.3, x + 0.3, f + LAVABO_Y - 0.14, f + LAVABO_Y, z, z + 0.46], SERAMIK, {cizgi: 0.5})}
		{kutuA([x - 0.24, x + 0.24, f + LAVABO_Y - 0.035, f + LAVABO_Y + 0.004, z + 0.06, z + 0.4], '#e9ecef', {cizgi: 0.3})}
		{/* musluk */}
		{kutuA([x - 0.025, x + 0.025, f + LAVABO_Y, f + LAVABO_Y + 0.17, z + 0.04, z + 0.09], '#b9bec4', {cizgi: 0.4})}
		{kutuA([x - 0.025, x + 0.025, f + LAVABO_Y + 0.13, f + LAVABO_Y + 0.17, z + 0.09, z + 0.2], '#b9bec4', {cizgi: 0.4})}
		{/* ayna */}
		{kutuA([x - 0.28, x + 0.28, f + 1.2, f + 1.85, z - 0.005, z + 0.02], '#cfd8df', {cizgi: 0.5})}
		<Sifon x={x - 0.06} y={f + SIFON_Y - 0.08} z={z + 0.2} su={su} />
	</group>
);

export const Klozet: React.FC<{x: number; f: number; z: number; yan: boolean}> = ({x, f, z, yan}) => {
	const govde = useMemo(() => new THREE.CylinderGeometry(0.19, 0.15, 0.4, 20), []);
	// yan: bölme duvarına sırtını vermiş (rezervuar -x tarafında), değilse arka duvara
	const don: V3 = yan ? [0, Math.PI / 2, 0] : [0, 0, 0];
	return (
		<group position={[x, f, yan ? z : z]} rotation={don} userData={{denetim: {montaj: true, sinif: 'tesisat'}}}>
			{kutuA([-0.22, 0.22, 0.42, 0.84, 0, 0.2], SERAMIK, {cizgi: 0.5})}
			<Kenarli geo={govde} konum={[0, 0.2, 0.42]} renk={SERAMIK} cizgi={0.35} />
			{kutuA([-0.2, 0.2, 0.4, 0.44, 0.22, 0.64], '#ecebe7', {cizgi: 0.4})}
		</group>
	);
};

const Dus: React.FC<{x: number; f: number; z: number}> = ({x, f, z}) => (
	<group userData={{denetim: {montaj: true, sinif: 'tesisat'}}}>
		{kutuA([x - 0.42, x + 0.42, f + 0.005, f + 0.1, z, z + 0.84], SERAMIK, {cizgi: 0.5})}
		{kutuA([x - 0.42, x - 0.4, f + 0.1, f + 1.95, z, z + 0.84], '#dbe6ec', {cizgi: 0.5, opak: 0.45})}
		{/* duş başlığı borusu + başlık */}
		{kutuA([x - 0.02, x + 0.02, f + 0.9, f + 1.95, z + 0.01, z + 0.05], '#b9bec4', {cizgi: 0.35})}
		{kutuA([x - 0.07, x + 0.07, f + 1.88, f + 1.92, z + 0.05, z + 0.25], '#b9bec4', {cizgi: 0.35})}
	</group>
);

/** Izgaralı gider (gully) — dış duvarın dibinde, zeminde. */
const Gully: React.FC<{x: number; z: number}> = ({x, z}) => (
	<group userData={{denetim: {montaj: true, sinif: 'tesisat'}}}>
		{kutuA([x - 0.22, x + 0.22, 0.005, 0.2, z - 0.22, z + 0.22], '#b7b3ac', {cizgi: 0.5})}
		{kutuA([x - 0.17, x + 0.17, 0.2, 0.215, z - 0.17, z + 0.17], '#55534f', {cizgi: 0.3})}
	</group>
);

/** Parçacıklar bir yol boyunca (su: mavi, aşağı; hava: açık gri, yukarı). */
const Akim: React.FC<{yol: Yol; sn: number; renk: string; adet?: number; hiz?: number; r?: number}> = ({yol, sn, renk, adet = 26, hiz = 1.4, r = 0.035}) => {
	const ref = React.useRef<THREE.InstancedMesh>(null);
	const uz = useMemo(() => {
		const d = [0];
		for (let i = 1; i < yol.length; i++) d.push(d[i - 1] + new THREE.Vector3(...yol[i]).distanceTo(new THREE.Vector3(...yol[i - 1])));
		return d;
	}, [yol]);
	const top = uz[uz.length - 1] || 1;
	React.useLayoutEffect(() => {
		const m = ref.current;
		if (!m) return;
		const o = new THREE.Object3D();
		const aralik = top / adet;
		for (let i = 0; i < adet; i++) {
			const ham = sn * hiz - i * aralik;
			const gor = ham >= 0 ? 1 : 0;
			const s = ((ham % top) + top) % top;
			let k = 1;
			while (k < uz.length - 1 && uz[k] < s) k++;
			const a = new THREE.Vector3(...yol[k - 1]);
			const b = new THREE.Vector3(...yol[k]);
			const u = (s - uz[k - 1]) / Math.max(1e-6, uz[k] - uz[k - 1]);
			o.position.copy(a.lerp(b, Math.min(1, Math.max(0, u))));
			o.scale.setScalar(gor);
			o.updateMatrix();
			m.setMatrixAt(i, o.matrix);
		}
		m.instanceMatrix.needsUpdate = true;
	}, [sn, adet, hiz, top, uz, yol]);
	return (
		<instancedMesh ref={ref} args={[undefined, undefined, adet]}>
			<sphereGeometry args={[r, 10, 8]} />
			<meshBasicMaterial color={renk} toneMapped={false} />
		</instancedMesh>
	);
};

/** Ev kabuğu: döşemeler, dış duvarlar (arka duvar dahil), bölme duvarları, beşik çatı. */
const EvKabuk: React.FC<{cx: number; tugla: boolean; altBanyo: boolean; vurgu: number; kolonDis: boolean}> = ({cx, tugla, altBanyo, vurgu, kolonDis}) => {
	const x0 = cx - W / 2;
	const x1 = cx + W / 2;
	const duvarRenk = tugla ? '#c98f70' : '#f3f1ec';
	const tug = useMemo(() => (tugla ? tekrarliDoku('blok', L / 1.6, TAVAN / 0.8) : null), [tugla]);
	const parca: React.ReactNode[] = [];
	// zemin kat döşemesi + üst kat döşemesi (kesitte kalın görünür) + tavan
	parca.push(<React.Fragment key="d0">{kutuA([x0 + 0.01, x1 - 0.01, 0.01, ZEMIN_UST, -L, 0], '#d9d7d2')}</React.Fragment>);
	parca.push(<React.Fragment key="d1">{kutuA([x0 + T + 0.01, x1 - T - 0.01, KAT1_ALT, KAT1_UST, -L + T + 0.01, 0], '#e6c38e', {cizgi: 0.5})}</React.Fragment>);
	parca.push(<React.Fragment key="tv">{kutuA([x0 + T + 0.01, x1 - T - 0.01, TAVAN, TAVAN + 0.12, -L + T + 0.01, 0], '#e6c38e', {cizgi: 0.5})}</React.Fragment>);
	// dış duvarlar (sol, sağ) + arka duvar
	parca.push(<React.Fragment key="ds">{kutuA([x0, x0 + T, ZEMIN_UST + 0.01, TAVAN + 0.12, -L, 0], duvarRenk, {map: tug})}</React.Fragment>);
	parca.push(<React.Fragment key="dg">{kutuA([x1 - T, x1, ZEMIN_UST + 0.01, TAVAN + 0.12, -L, 0], duvarRenk, {map: tug})}</React.Fragment>);
	parca.push(<React.Fragment key="da">{kutuA([x0 + T + 0.01, x1 - T - 0.01, ZEMIN_UST + 0.01, KAT1_ALT - 0.01, -L, -L + T], '#e4e2dd', {cizgi: 0.4})}</React.Fragment>);
	// üst kat arka duvarı: banyo kısmı ıslak duvar (vurgu turuncuya döner)
	const islakRenk = `#${new THREE.Color('#e4e2dd').lerp(new THREE.Color('#f0c79a'), vurgu).getHexString()}`;
	parca.push(<React.Fragment key="da1">{kutuA([x0 + T + 0.01, cx + 0.4, KAT1_UST + 0.01, TAVAN - 0.01, -L, -L + T], '#e4e2dd', {cizgi: 0.4})}</React.Fragment>);
	parca.push(<React.Fragment key="da2">{kutuA([cx + 0.46, x1 - T - 0.01, KAT1_UST + 0.01, TAVAN - 0.01, -L, -L + T], islakRenk, {cizgi: 0.4})}</React.Fragment>);
	parca.push(<React.Fragment key="da3">{kutuA([cx + 0.4, cx + 0.46, KAT1_UST + 0.01, TAVAN - 0.01, -L, -L + T], '#e4e2dd', {cizgi: 0.3})}</React.Fragment>);
	// bölme duvarları (banyo solu)
	parca.push(<React.Fragment key="b1">{kutuA([cx + 0.34, cx + 0.46, KAT1_UST + 0.01, TAVAN - 0.01, -L + T + 0.01, 0], '#ecebe7', {cizgi: 0.45})}</React.Fragment>);
	if (altBanyo) parca.push(<React.Fragment key="b0">{kutuA([cx + 0.34, cx + 0.46, ZEMIN_UST + 0.01, KAT1_ALT - 0.01, -L + T + 0.01, 0], '#ecebe7', {cizgi: 0.45})}</React.Fragment>);
	// çatı: iki eğimli plaka + mahya
	const X = W / 2;
	const uzX = X + SACAK;
	const aci = Math.atan(EGIM);
	const boy = uzX / Math.cos(aci);
	const ortaY = TAVAN + 0.14 + (X - uzX / 2) * EGIM;
	for (const s of [-1, 1]) {
		parca.push(
			<group key={`c${s}`} position={[cx + s * (X - uzX / 2 + SACAK), ortaY, -L / 2]} rotation={[0, 0, -s * aci]}>
				<Kutu b={[boy, 0.14, L + 0.1]} k={[0, 0, 0]} renk="#b9b6b1" cizgi={0.45} />
			</group>,
		);
	}
	// alın üçgenleri arka tarafta (çatı arası kapalı görünsün)
	const ucgen = useMemo(() => {
		const s = new THREE.Shape();
		s.moveTo(-X + 0.02, 0);
		s.lineTo(X - 0.02, 0);
		s.lineTo(0, X * EGIM - 0.04);
		s.closePath();
		return new THREE.ExtrudeGeometry(s, {depth: 0.18, bevelEnabled: false});
	}, [X]);
	parca.push(<Kenarli key="al" geo={ucgen} konum={[cx, TAVAN + 0.13, -L + 0.01]} renk={duvarRenk} cizgi={0.4} tekYuz />);
	void kolonDis;
	return <group userData={{denetim: {montaj: true, sinif: 'yapi'}}}>{parca}</group>;
};

/** Toprak bloğu: kesit yüzü z = 0, üstü y = 0. */
const Toprak: React.FC<{x0: number; x1: number}> = ({x0, x1}) => (
	<group userData={{denetim: {sinif: 'zemin'}}}>
		{kutuA([x0, x1, TOPRAK_ALT, -0.005, -L - 6, 0], '#cdb59a', {cizgi: 0.4, golge: false})}
	</group>
);

/** Bir evin bütün tesisatı (armatürler, borular, sifonlar, ana boru, çatı ucu). */
const EvTesisat: React.FC<{k: TesisatKolon; d: Duzen; sifonSu: number}> = ({k, d, sifonSu}) => {
	const katlar = [false, ...(k.altBanyo ? [true] : [])];
	const parca: React.ReactNode[] = [];
	for (const alt of katlar) {
		const f = katTaban(alt);
		const y = yollar(d, alt, k);
		parca.push(<Lavabo key={`l${alt}`} x={d.lavaboX} f={f} z={d.lavaboZ} su={sifonSu} />);
		parca.push(<Klozet key={`k${alt}`} x={d.klozetX} f={f} z={d.klozetZ} yan={d.klozetYan} />);
		if (k.dus !== false) parca.push(<Dus key={`d${alt}`} x={d.dusX} f={f} z={d.dusZ} />);
		parca.push(<BoruHatti key={`lk${alt}`} yol={[[d.lavaboX - 0.06, f + LAVABO_Y - 0.13, d.lavaboZ + 0.2], [d.lavaboX - 0.06, f + SIFON_Y + 0.19, d.lavaboZ + 0.2]]} r={0.03} renk="#b9bec4" />);
		parca.push(<BoruHatti key={`yl${alt}`} yol={y.lavabo.slice(2)} r={0.05} />);
		parca.push(<BoruHatti key={`yk${alt}`} yol={y.klozet} r={0.075} />);
		if (k.dus !== false) parca.push(<BoruHatti key={`yd${alt}`} yol={y.dus} r={0.055} />);
	}
	// ana boru: kanaldan çatının üstüne (içeride çatıyı deler; dışarıda saçağın üstüne çıkar)
	const ust = d.dis ? TAVAN + 1.3 : catiY(d.kolonX - d.cx) + 0.7;
	parca.push(<BoruHatti key="st" yol={[[d.kolonX, -0.55, d.kolonZ], [d.kolonX, ust, d.kolonZ]]} r={0.095} renk={d.dis ? '#55595e' : BORU} />);
	parca.push(<React.Fragment key="stb">{kutuA([d.kolonX - 0.12, d.kolonX + 0.12, ust, ust + 0.1, d.kolonZ - 0.12, d.kolonZ + 0.12], BORU_KOYU, {cizgi: 0.4, denetim: {sinif: 'boru', icineGirebilir: ['boru', 'yapi']}})}</React.Fragment>);
	if (k.gully) parca.push(<Gully key="g" x={GULLY_X(d)} z={GULLY_Z} />);
	return <group>{parca}</group>;
};

/** Çatı yüzeyinin x'teki yüksekliği (ev merkezine göre). */
const catiY = (dx: number) => TAVAN + 0.14 + 0.08 + (W / 2 - Math.abs(dx)) * EGIM;

const capaKur = (_k: TesisatKolon, d: Duzen): Record<TesisatCapa, V3> => {
	const f = KAT1_UST;
	const z = 0.02;
	const ust = d.dis ? TAVAN + 1.3 : catiY(d.kolonX - d.cx) + 0.7;
	return {
		lavabo: [d.lavaboX, f + LAVABO_Y - 0.05, d.lavaboZ + 0.4],
		sifon: [d.lavaboX, f + SIFON_Y - 0.06, d.lavaboZ + 0.2],
		klozet: d.klozetYan ? [d.klozetX + 0.42, f + 0.45, d.klozetZ] : [d.klozetX, f + 0.45, d.klozetZ + 0.5],
		dus: [d.dusX, f + 1.0, d.dusZ + 0.45],
		kolon: [d.kolonX, f + 1.3, d.kolonZ],
		'cati-boru': [d.kolonX, ust, d.kolonZ],
		dal: [(d.lavaboX + d.kolonX) / 2, f + 0.2, ARKA + 0.06],
		gully: [GULLY_X(d), 0.22, GULLY_Z],
		banyo: [(d.bx0 + d.bx1) / 2, f + 2.0, -1.2],
		zemin: [d.cx + W / 2 + 1.0, 0.0, z],
		'alt-banyo': [(d.bx0 + d.bx1) / 2, ZEMIN_UST + 2.0, -1.2],
		kanal: [d.cx + W / 2 + 1.6, -0.78, -0.4],
	};
};

export const TesisatKesit: SahneBilesen<TesisatKesitP> = ({sn, sure, p, kamera}) => {
	const suRenk = useKavramRengi('su', SU);
	const kolonlar = (p.kolonlar ?? []).slice(0, 2);
	const n = Math.max(1, kolonlar.length);
	const ARA_X = 3.4;
	const cxs = kolonlar.map((_, i) => (i - (n - 1) / 2) * (W + ARA_X));
	const duzenler = kolonlar.map((k, i) => duzenKur(k, cxs[i]));
	// iki evde soldaki ev aynalanır: iki evin tesisatı da dış kenarda kalır (etiket kılavuzu evi boydan boya geçmez)
	const ayna = kolonlar.map((_, i) => n === 2 && i === 0);
	const mx = (i: number, v: V3): V3 => (ayna[i] ? [2 * cxs[i] - v[0], v[1], v[2]] : v);
	const capalar = kolonlar.map((k, i) => {
		const c = capaKur(k, duzenler[i]);
		return Object.fromEntries(Object.entries(c).map(([a, v]) => [a, mx(i, v)])) as Record<TesisatCapa, V3>;
	});
	const czDis = React.useContext(CizimIlerleme);
	const kt = kolonlar.map((k) => (k.t === undefined || k.t <= 0.8 ? 0 : k.t));
	// ev t anına kadar yok; sonra çizgiden boyaya (kitin çizim evresi) 1,2 sn'de dolar
	const kolonU = kolonlar.map((_, i) => (kt[i] === 0 ? 1 : ara(sn, [kt[i], kt[i] + 1.2], [0, 1])));
	const gorunur = kolonlar.map((_, i) => kt[i] === 0 || sn >= kt[i]);
	const yan = (i: number) => (duzenler[i].dis || kolonlar[i].gully ? 0.6 : 0);
	const xAralik = (i: number): [number, number] => (ayna[i] ? [cxs[i] - W / 2 - SACAK - yan(i), cxs[i] + W / 2 + SACAK] : [cxs[i] - W / 2 - SACAK, cxs[i] + W / 2 + SACAK + yan(i)]);
	const vurgu = p.duvarVurgu ? yumusat(ara(sn, [p.duvarVurgu.t, p.duvarVurgu.t + 0.8], [0, 1])) : 0;
	const vurguKolon = p.duvarVurgu?.kolon ?? 0;
	// kadraj: evin tamamı + çatı ucu + toprak (etiket sütunu payı)
	const etiketVar = (p.etiketler ?? []).length > 0;
	const metinler = (p.etiketler ?? []).map((e) => e.metin);
	const enUzunPx = Math.max(0, ...metinler.map((m) => m.length * ETIKET_BOY * 0.53 + 24));
	const yUst = Math.max(...duzenler.map((d) => (d.dis ? TAVAN + 1.5 : catiY(d.kolonX - d.cx) + 0.9)), catiY(0) + 0.3) + 0.4 + (kolonlar.some((k) => k.baslik) ? 1.8 : 0);
	const yAlt = -1.1;
	const merkezY = (yUst + yAlt) / 2;
	const banyoKadraj = (p.kadraj ?? (n === 1 ? 'banyo' : 'ev')) === 'banyo';
	const kadraj = (gorunen: number[]) => {
		if (banyoKadraj) {
			const i = gorunen[0] ?? 0;
			const d0 = duzenler[i];
			const xa = cxs[i] - W / 2 - SACAK - 0.2;
			const xb = cxs[i] + W / 2 + SACAK + (d0.dis || kolonlar[i].gully ? 0.9 : 0.4);
			const zeminGerek = kolonlar[i].altBanyo || kolonlar[i].gully || d0.dis || (p.etiketler ?? []).some((e) => e.n === 'kanal' || e.n === 'zemin' || e.n === 'gully');
			const ya = zeminGerek ? -1.0 : -0.5;
			const yb = Math.max(d0.dis ? TAVAN + 1.5 : catiY(d0.kolonX - d0.cx) + 0.95, catiY(0) + 0.2) + 0.5 + (kolonlar[i].baslik ? 1.6 : 0);
			const kap = !etiketVar ? 0.78 : Math.min(0.56, 1 - (2 * (enUzunPx + 130)) / 1920);
			return {cx: (xa + xb) / 2, cy: (ya + yb) / 2, d: Math.max((xb - xa) / (0.953 * kap), (yb - ya) / (0.536 * 0.8))};
		}
		const xa = Math.min(...gorunen.map((i) => xAralik(i)[0]));
		const xb = Math.max(...gorunen.map((i) => xAralik(i)[1]));
		const kap = !etiketVar ? 0.8 : Math.min(n === 1 ? 0.6 : 0.7, 1 - (2 * (enUzunPx + 130)) / 1920);
		return {cx: (xa + xb) / 2, cy: merkezY, d: Math.max((xb - xa + 1.5) / (0.953 * kap), (yUst - yAlt) / (0.536 * 0.78))};
	};
	const hepsi = kolonlar.map((_, i) => i);
	const kd = kadraj(hepsi);
	const sonT = Math.max(sure, 2);
	const an = (t: number, k: {cx: number; cy: number; d: number}) => {
		const f = Math.min(1, t / Math.max(1, sonT));
		const dd = k.d * (1.03 - 0.07 * f);
		return {t, p: [k.cx + dd * (0.05 - 0.08 * f), k.cy + dd * 0.08, dd] as V3, h: [k.cx, k.cy, -0.8] as V3};
	};
	// aşamalı kadraj: geç gelen ev çizilene kadar kamera görünen eve bakar, sonra ikisine açılır
	const gecT = Math.max(0, ...kt);
	const anlar = gecT > 0 && !banyoKadraj
		? (() => {
				const ilk = kadraj(kolonlar.map((_, i) => i).filter((i) => kt[i] === 0));
				return [an(0, ilk), an(Math.max(0.3, gecT - 0.1), ilk), an(gecT + 1.6, kd), an(Math.max(sonT, gecT + 2.2), kd)];
			})()
		: [an(0, kd), an(sonT, kd)];
	const kam = (() => {
		if (kamera) return kamera;
		if (!p.yakin?.length) return kameraOrnekle(anlar);
		const yk = [...p.yakin].sort((a, b) => a.t - b.t);
		const anahtar = yk.map((y) => {
			if (!y.n || y.n === 'genel') return an(y.t, kd);
			const i = Math.min(n - 1, Math.max(0, y.kolon ?? 0));
			if (kt[i] > y.t + 0.05) return an(y.t, kd);
			const c = capalar[i][y.n] ?? capalar[i].banyo;
			const dd = kd.d * Math.min(1, Math.max(0.15, y.olcek ?? 0.35));
			return {t: y.t, p: [c[0] + dd * 0.05, c[1] + dd * 0.1, c[2] + dd] as V3, h: c};
		});
		// ilk yakın plan geç başlıyorsa sahne genel kadrajla açılır (kamera boşluğa bakmasın)
		// (aşamalı kadrajın o ana kadarki anahtarları korunur: geç gelen ev çizilirken kamera ikisine açılır)
		if (anahtar[0].t > 0.3) anahtar.unshift(...anlar.filter((a) => a.t < anahtar[0].t - 0.3));
		// anahtarlar arası bekleme: kamera bir sonraki anahtara son 1,6 sn'de gider (20 sn'lik yavaş kayma yok)
		const yol = kameraBeklet(anahtar);
		const son = yol[yol.length - 1];
		return kameraOrnekle([...yol, {...son, t: Math.max(sonT, son.t + 1)}]);
	})();
	// su ve hava akımları
	const akimlar: React.ReactNode[] = [];
	for (const [i, k] of kolonlar.entries()) {
		const d = duzenler[i];
		if (!gorunur[i] || kolonU[i] < 0.8) continue;
		const katlar = [false, ...(k.altBanyo ? [true] : [])];
		for (const s of p.su ?? []) {
			if (sn < s.t) continue;
			const kaynaklar = s.kaynak === 'hepsi' || !s.kaynak ? (['lavabo', 'klozet', 'dus'] as const) : ([s.kaynak] as const);
			for (const alt of katlar) {
				const y = yollar(d, alt, k);
				for (const kay of kaynaklar) {
					if (kay === 'dus' && k.dus === false) continue;
					const yol = y[kay];
					const asagi: Yol = kay === 'lavabo' && k.gully ? yol : [...yol, [d.kolonX, 0.05, d.kolonZ]];
					akimlar.push(<Akim key={`s${i}${alt}${kay}${s.t}`} yol={asagi.map((v) => mx(i, v))} sn={sn - s.t} renk={suRenk} />);
				}
			}
		}
		if (p.hava && sn >= p.hava.t) {
			const ust = d.dis ? TAVAN + 1.3 : catiY(d.kolonX - d.cx) + 0.7;
			akimlar.push(<Akim key={`h${i}`} yol={([[d.kolonX, KAT1_UST + 0.2, d.kolonZ], [d.kolonX, ust + 0.05, d.kolonZ], [d.kolonX, ust + 1.0, d.kolonZ]] as V3[]).map((v) => mx(i, v))} sn={sn - p.hava.t} renk="#c9ced4" adet={16} hiz={1.0} r={0.045} />);
		}
		// kanalizasyon gazı: kuru sifondan geri, lavabonun gideriyle banyoya
		if (p.gaz && p.kuru && sn >= p.gaz.t && sn >= p.kuru.t + Math.max(1, p.kuru.sure ?? 3) * 0.8) {
			for (const alt of katlar) {
				const f = katTaban(alt);
				const geri: Yol = [...yollar(d, alt, k).lavabo].reverse();
				geri.push([d.lavaboX, f + LAVABO_Y + 0.12, d.lavaboZ + 0.2], [d.lavaboX + 0.08, f + LAVABO_Y + 0.6, d.lavaboZ + 0.45], [d.lavaboX - 0.05, f + LAVABO_Y + 1.1, d.lavaboZ + 0.7]);
				akimlar.push(<Akim key={`g${i}${alt}`} yol={geri.map((v) => mx(i, v))} sn={sn - p.gaz.t} renk="#8f9a3c" adet={22} hiz={0.55} r={0.065} />);
			}
		}
	}
	// sifondaki su: akış sırasında hafifçe dalgalanır; boş evde (kuru) buharlaşıp dibe iner
	const sifonSu = p.kuru ? 1 - 0.92 * ara(sn, [p.kuru.t, p.kuru.t + Math.max(1, p.kuru.sure ?? 3)], [0, 1]) : 1;
	const toprakX0 = Math.min(...cxs) - W / 2 - 8;
	const toprakX1 = Math.max(...cxs) + W / 2 + 8;
	// Yalnız o karede etkin olan etiket çapaları ışın denetimine girer. Kimlikler etiket sırasına
	// bağlıdır; aynı 3B çapaya iki etiket gelirse çizimdeki küçük düşey ayrım burada da korunur.
	const etkinCapalar: Record<string, V3> = {};
	const etkinCapaSay = new Map<string, number>();
	(p.etiketler ?? []).forEach((e, no) => {
		const i = Math.min(n - 1, Math.max(0, e.kolon ?? 0));
		const anahtar = `${i}:${e.n}`;
		const kac = etkinCapaSay.get(anahtar) ?? 0;
		etkinCapaSay.set(anahtar, kac + 1);
		const op = yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * kolonU[i] * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]));
		if (op <= 0.5) return;
		// Toprak altındaki kanal bilerek görünmez: kesikli gizli hat olarak çizilir, etiketi o hattı gösterir.
		// Işın denetimine girmez (zemin her zaman önündedir; etiket "örtülü çapa" diye gizleniyordu).
		if (e.n === 'kanal') return;
		const c0 = capalar[i][e.n] ?? capalar[i].banyo;
		etkinCapalar[`etiket-${no}`] = [c0[0], c0[1] - 0.12 * kac, c0[2]];
	});
	return (
		<Sahne3D
			sn={sn}
			kamera={kam}
			zemin={false}
			golgeAlan={18}
			isik={[-20, 40, 34]}
			capalar={etkinCapalar}
			ust={(_an, izd, capaGorunurluk) => {
				const kose: {x: number; y: number}[] = [];
				for (const cx of cxs) for (const x of [cx - W / 2 - SACAK, cx + W / 2 + SACAK + 0.6]) for (const y of [yAlt, yUst]) kose.push(izd([x, y, 0]));
				const kutu = {x0: Math.min(...kose.map((q) => q.x)), x1: Math.max(...kose.map((q) => q.x)), y0: Math.min(...kose.map((q) => q.y)), y1: Math.max(...kose.map((q) => q.y))};
				const girdi: DisEtiketGirdi[] = [];
				const solSira: number[] = [];
				const sagSira: number[] = [];
				const capaSay = new Map<string, number>();
				(p.etiketler ?? []).forEach((e, no) => {
					const i = Math.min(n - 1, Math.max(0, e.kolon ?? 0));
					const c0 = capalar[i][e.n] ?? capalar[i].banyo;
					const anahtarC = `${i}:${e.n}`;
					const kac = capaSay.get(anahtarC) ?? 0;
					capaSay.set(anahtarC, kac + 1);
					const c: V3 = [c0[0], c0[1] - 0.12 * kac, c0[2]]; // ikinci etiket biraz aşağıdan (sıra: önce gelen üstte, kılavuzlar kesişmez)
					const s = izd(c);
					const yon: 'sol' | 'sag' = n === 2 ? (i === 0 ? 'sol' : 'sag') : 'sag';
					// çapa kadraj dışındaysa (yakın planda) etiket görünmez: kılavuz boşluğa gitmesin
					const op = yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * kolonU[i] * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]));
					const icinde = c[0] > cxs[i] - W / 2 && c[0] < cxs[i] + W / 2 && e.n !== 'cati-boru' && e.n !== 'zemin' && e.n !== 'gully' && e.n !== 'kanal';
					const pay = duzenler[i].dis || kolonlar[i].gully ? 0.85 : 0.5;
					const cikis = icinde && n === 2 ? izd([yon === 'sag' ? cxs[i] + W / 2 + pay : cxs[i] - W / 2 - pay, c[1], 0.02]) : undefined;
					(yon === 'sol' ? solSira : sagSira).push(no);
					girdi.push({ax: s.x, ay: s.y, metin: e.metin, op, yon, no, cikisSol: yon === 'sol' ? cikis : undefined, cikisSag: yon === 'sag' ? cikis : undefined, capaId: `etiket-${no}`, capaGorunur: capaGorunurluk[`etiket-${no}`]?.gorunur});
				});
				// taraf içi sıra: çapanın 3B yüksekliğine göre (üstteki üstte), sahne boyunca sabit
				const yuk = (no: number) => {
					const e = (p.etiketler ?? [])[no];
					const i = Math.min(n - 1, Math.max(0, e.kolon ?? 0));
					return (capalar[i][e.n] ?? capalar[i].banyo)[1];
				};
				for (const dizi of [solSira, sagSira]) dizi.sort((a, b) => yuk(b) - yuk(a)).forEach((no, s) => {
					const g = girdi.find((q) => q.no === no);
					if (g) g.sira = s;
				});
				const bulutlar = (p.etiketler ?? []).map((e, k) => {
					if (!e.isaret) return null;
					const i = Math.min(n - 1, Math.max(0, e.kolon ?? 0));
					const c = izd(capalar[i][e.n] ?? capalar[i].banyo);
					const u = yumusat(ara(sn, [e.t, e.t + 0.8], [0, 1])) * kolonU[i];
					const kadrajda = Math.min(ara(c.x, [-40, 40], [0, 1]), ara(c.x, [1880, 1960], [1, 0]), ara(c.y, [-40, 40], [0, 1]), ara(c.y, [1000, 1080], [1, 0]));
					const op = kadrajda * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0])) * (capaGorunurluk[`etiket-${k}`]?.gorunur === false ? 0 : 1);
					return (
						<React.Fragment key={`b${k}`}>
							<RevizyonBulutu x={c.x} y={c.y} r={58} u={u} op={op} />
							<Delta x={c.x + 46} y={c.y - 58} n={k + 1} op={ara(u, [0.7, 1], [0, 1]) * op} />
						</React.Fragment>
					);
				});
				const kamUzak = Math.hypot(_an.p[0] - _an.h[0], _an.p[1] - _an.h[1], _an.p[2] - _an.h[2]);
				const baslikOp = ara(kamUzak / Math.max(1, kd.d), [0.72, 0.9], [0, 1]);
				const basliklar = kolonlar.map((k, i) => {
					if (!k.baslik) return null;
					const s = izd([cxs[i], catiY(0) + 0.9, 0]);
					return (
						<div key={`t${i}`} style={{position: 'absolute', left: s.x - 300, width: 600, top: Math.max(36, s.y - 30), textAlign: 'center', opacity: kolonU[i] * baslikOp, fontFamily: TEKNIK, fontWeight: 600, fontSize: 40, letterSpacing: 1.5, color: PAFTA.grafit}}>
							{k.baslik}
						</div>
					);
				});
				const gizli = duzenler.map((d, i) => {
					if (!gorunur[i]) return null;
					const pts = [[d.kolonX, 0, d.kolonZ] as V3, ...kanalYolu(d)].map((v) => izd(mx(i, v)));
					return <polyline key={`g${i}`} points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={PAFTA.grafit} strokeWidth={3} strokeDasharray="12 9" opacity={0.75 * kolonU[i]} />;
				});
				return (
					<>
						<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
							{gizli}
						</svg>
						{basliklar}
						{bulutlar}
						{girdi.length ? <KenarEtiketleri kutu={kutu} etiketler={girdi} ustPay={120} /> : null}
					</>
				);
			}}
		>
			<Toprak x0={toprakX0} x1={toprakX1} />
			{kolonlar.map((k, i) =>
				gorunur[i] ? (
					<CizimIlerleme.Provider key={i} value={Math.min(czDis, kolonU[i])}>
						<group position={[ayna[i] ? 2 * cxs[i] : 0, 0, 0]} scale={[ayna[i] ? -1 : 1, 1, 1]}>
							<EvKabuk cx={cxs[i]} tugla={!!k.tugla} altBanyo={!!k.altBanyo} vurgu={i === vurguKolon ? vurgu : 0} kolonDis={duzenler[i].dis} />
							<EvTesisat k={k} d={duzenler[i]} sifonSu={sifonSu} />
						</group>
					</CizimIlerleme.Provider>
				) : null,
			)}
			{akimlar}
		</Sahne3D>
	);
};

// ================================================================ SİFON DETAYI (2B pafta çizimi)
export type SifonDetayCapa = 'sifon' | 'su' | 'savak' | 'kol' | 'havalandirma' | 'kolon' | 'dusus' | 'gaz' | 'agiz';
export type SifonDetayP = {
	mod?: 'sifon' | 'dallar';
	baslik?: string;
	// --- sifon modu
	/** Boru çapı yazısı ("2 in"). */
	cap?: string;
	/** Eğim yazısı ve (istenirse) daha dik eğime geçiş. */
	egim?: {metin: string; t?: number; son?: {metin: string; t: number}};
	/** Kol uzunluğu yazısı ("8 ft"); son eğimde ikinci yazı. */
	uzunluk?: {metin: string; t?: number; son?: string};
	/** Kolun düşüşü = çap ölçüsü. */
	dusus?: {metin: string; t: number};
	/** Kol fazla uzun/dik: havalandırma ağzı savağın altına iner, kırmızı vurgu. */
	asim?: {t: number; metin?: string};
	/** Sifon emmesi: akan su contayı çeker (su seviyesi düşer). */
	emme?: {t: number};
	/** Havalandırmadan hava girer, sifon dolu kalır. */
	hava?: {t: number};
	/** Boş ev: su contası `sure` sn içinde buharlaşır, seviye dibe iner, conta kopar; `metin` suyun yanında. */
	buharlasma?: {t: number; sure?: number; metin?: string};
	/** Conta koptuktan sonra kanalizasyon gazı havalandırma/kol tarafından sifonun üstünden geçip odaya çıkar. */
	gaz?: {t: number; metin?: string};
	/** Giriş: 'lavabo' (varsayılan, lavabodan inen boru) | 'suzgec' (yer süzgeci: döşeme kesiti ve ızgara, ağız döşeme hizasında). */
	giris?: 'lavabo' | 'suzgec';
	/** Sifondaki sıvı: 'su' (mavi) | 'glikol' (yeşil antifriz, buharlaşmaz). */
	sivi?: 'su' | 'glikol';
	/** Başlangıç: 'dolu' (varsayılan) | 'kuru' (conta baştan kopuk, dipte ince birikinti). */
	bas?: 'dolu' | 'kuru';
	/** Su dökülür: ağızdan inen akış, seviye savağa yükselir, conta geri gelir (gaz durur). */
	dolum?: {t: number; metin?: string};
	etiketler?: {t: number; n: SifonDetayCapa; metin: string; bitis?: number}[];
	// --- dallar modu
	dallar?: {ad: string; uzunluk: number; cap?: string; t?: number}[];
};


export const SifonDetay: SahneBilesen<SifonDetayP> = ({sn, sure, p}) => {
	const suRenk0 = useKavramRengi('su', SU);
	const suRenk = p.sivi === 'glikol' ? '#6fae4f' : suRenk0;
	const yazi = useYazi();
	const olc = 1 + 0.02 * ara(sn, [0, Math.max(1, sure)], [0, 1]);
	const cizU = yumusat(ara(sn, [0.05, 0.9], [0, 1]));
	const baslik = p.baslik ? (
		<div style={{position: 'absolute', left: 0, width: 1920, top: 110, textAlign: 'center', fontFamily: TEKNIK, fontSize: 32, letterSpacing: 3, color: PAFTA.grafitAcik, opacity: ara(sn, [0.1, 0.5], [0, 1])}}>{p.baslik}</div>
	) : null;
	if (p.mod === 'dallar') {
		const dallar = (p.dallar ?? []).slice(0, 3);
		const enUzun = Math.max(1, ...dallar.map((d) => d.uzunluk));
		const kolonX = 1560;
		const olcek = 1050 / enUzun; // px / m
		const y0 = 330;
		const ara2 = dallar.length > 2 ? 190 : 250;
		return (
			<AbsoluteFill style={{background: PAFTA.kagit}}>
				<AbsoluteFill style={{transform: `scale(${olc})`, transformOrigin: '50% 48%'}}>
					{baslik}
					<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
						{/* ana boru */}
						<rect x={kolonX - 22} y={200} width={44} height={600} fill="#e7e1d2" stroke={PAFTA.grafit} strokeWidth={3} opacity={cizU} />
						<text x={kolonX} y={196} textAnchor="middle" fontFamily={MONO} fontSize={26} fill={PAFTA.grafitAcik} opacity={cizU}>
							STACK
						</text>
						{dallar.map((d, i) => {
							const u = yumusat(ara(sn, [d.t ?? 0.3, (d.t ?? 0.3) + 1.2], [0, 1]));
							const y = y0 + i * ara2;
							const bx = kolonX - 22 - d.uzunluk * olcek;
							const xUc = kolonX - 22 - (kolonX - 22 - bx) * u;
							const kalin = 12 + 12 * (d.uzunluk / enUzun);
							return (
								<g key={i}>
									<rect x={bx} y={y - kalin / 2} width={kolonX - 22 - bx} height={kalin} fill="none" stroke={PAFTA.grafitAcik} strokeWidth={1.6} strokeDasharray="10 8" opacity={0.55 * cizU} />
									<rect x={xUc} y={y - kalin / 2} width={kolonX - 22 - xUc} height={kalin} fill="#e7e1d2" stroke={PAFTA.grafit} strokeWidth={2.4} />
									{/* armatür ucu */}
									<circle cx={xUc} cy={y} r={20} fill={PAFTA.kagit} stroke={PAFTA.redline} strokeWidth={3} opacity={u} />
									{/* ölçü çizgisi */}
									<g opacity={ara(u, [0.8, 1], [0, 1])} stroke={PAFTA.grafit} strokeWidth={2}>
										<line x1={bx} y1={y + 52} x2={kolonX - 22} y2={y + 52} />
										<line x1={bx} y1={y + 38} x2={bx} y2={y + 66} />
										<line x1={kolonX - 22} y1={y + 38} x2={kolonX - 22} y2={y + 66} />
									</g>
								</g>
							);
						})}
					</svg>
					{dallar.map((d, i) => {
						const u = yumusat(ara(sn, [d.t ?? 0.3, (d.t ?? 0.3) + 1.2], [0, 1]));
						const y = y0 + i * ara2;
						const bx = kolonX - 22 - d.uzunluk * olcek;
						const orta = (bx + kolonX - 22) / 2;
						const uzunMetin = `${String(d.uzunluk).replace(/\.0$/, '')} m`;
						return (
							<React.Fragment key={i}>
								<div style={{position: 'absolute', left: bx - 24, top: y - 86, fontFamily: yazi, fontWeight: 600, fontSize: 40, color: PAFTA.grafit, opacity: u, whiteSpace: 'nowrap'}}>
									{d.ad}
								</div>
								<div style={{position: 'absolute', left: orta - 200, width: 400, top: y + 64, textAlign: 'center', fontFamily: MONO, fontSize: 34, color: PAFTA.redline, opacity: ara(u, [0.8, 1], [0, 1])}}>
									{uzunMetin}
									{d.cap ? <span style={{color: PAFTA.grafitAcik, fontSize: 28}}>{`  ·  ${d.cap}`}</span> : null}
								</div>
							</React.Fragment>
						);
					})}
				</AbsoluteFill>
			</AbsoluteFill>
		);
	}
	// ---------------------------------------------------- sifon modu
	// geometri (px): lavabo borusu üstte; U dirsek; savak (kolun başladığı dudak); kol eğimli sağa; havalandırma T'si.
	// Kural: kolun düşüşü boru çapını (2R) geçerse havalandırma ağzının üstü savak seviyesinin altına iner.
	const R = 30;
	const dibX = 600;
	const dibY = 520; // U'nun dikey bacaklarının alt ucu (dirsek bunun 75 px altında)
	const savakX = dibX + 150;
	const kolY0 = dibY - 110; // kolun başındaki merkez hattı
	const savak = kolY0 + R - 2; // savak: kol tabanının başladığı seviye (su bu seviyeye kadar durur)
	const KOL = 760;
	const egimBas = (2 * R) / KOL; // başlangıç: düşüş tam çap kadar (izin verilen en uzun kol)
	const egimSon = egimBas * 1.5;
	const egU = p.egim?.son ? yumusat(ara(sn, [p.egim.son.t, p.egim.son.t + 1.2], [0, 1])) : 0;
	const egim = egimBas + (egimSon - egimBas) * egU;
	const asimU = p.asim ? yumusat(ara(sn, [p.asim.t, p.asim.t + 1.0], [0, 1])) : 0;
	// dik eğimde izin verilen kol kısalır (düşüş yine çap kadar); aşımda kol eski boyuna uzar
	const kolBoy = KOL / (egim / egimBas) + (KOL - KOL / (egim / egimBas)) * asimU;
	const ventX = savakX + R * 2 + kolBoy;
	const ventY = kolY0 + kolBoy * egim;
	const emmeU = p.emme ? yumusat(ara(sn, [p.emme.t, p.emme.t + 1.6], [0, 1])) : 0;
	const havaU = p.hava ? yumusat(ara(sn, [p.hava.t, p.hava.t + 1.0], [0, 1])) : 0;
	const suSeviye0 = savak + (1 - havaU) * emmeU * 90;
	// boş ev: su yavaşça (doğrusal) buharlaşır; dip = dirseğin iç üst yüzü, su bunun altına inince conta kopar
	const buhSure = Math.max(1.5, p.buharlasma?.sure ?? 4);
	const buhU = p.buharlasma ? ara(sn, [p.buharlasma.t, p.buharlasma.t + buhSure], [0, 1]) : 0;
	const dip = dibY + 75 - R;
	const kuruSeviye = dibY + 75 + R * 0.45;
	const kuruBas = p.bas === 'kuru';
	const dolU = p.dolum ? yumusat(ara(sn, [p.dolum.t + 0.3, p.dolum.t + 1.7], [0, 1])) : 0;
	const seviye1 = kuruBas ? kuruSeviye : suSeviye0;
	const seviye2 = seviye1 + (kuruSeviye - seviye1) * buhU;
	const suSeviye = seviye2 + (savak - seviye2) * dolU;
	// contanın koptuğu an: seviye dip + 3'ü geçtiği an; gaz bundan önce başlamaz; su dökülünce durur
	const tKop = kuruBas ? 0 : p.buharlasma ? p.buharlasma.t + buhSure * Math.min(1, Math.max(0, (dip + 3 - savak) / (kuruSeviye - savak))) : Infinity;
	const gazBas = p.gaz ? Math.max(p.gaz.t, tKop) : Infinity;
	const gazU = (sn >= gazBas ? yumusat(ara(sn, [gazBas, gazBas + 0.8], [0, 1])) : 0) * (1 - dolU);
	// giriş ağzı: lavabo borusu üstte (y 170), yer süzgeci döşeme hizasında (y 250)
	const suzgec = p.giris === 'suzgec';
	const agizY = suzgec ? 250 : 170;
	// gazın yolu: ana borudan havalandırma T'sine, kol boyunca, dirseğin üstündeki boşluktan, giriş bacağından yukarı odaya
	const gazYol: [number, number][] = [
		[ventX, ventY + 150],
		[ventX, ventY],
		[savakX + R * 2, kolY0],
		[savakX, kolY0 + R],
		[savakX, dibY + 20],
		[dibX, dibY + 75 - R * 0.25],
		[dibX - 150, dibY + 20],
		[dibX - 150, agizY],
		[dibX - 150, agizY - (suzgec ? 130 : 100)],
	];
	const ventAltinda = ventY - R > savak + 1; // havalandırma ağzının üstü savağın altında
	const kirmizi = ventAltinda && asimU > 0.01;
	const yol = `M ${dibX - 150} ${agizY} L ${dibX - 150} ${dibY} Q ${dibX - 150} ${dibY + 75} ${dibX} ${dibY + 75} Q ${savakX} ${dibY + 75} ${savakX} ${dibY} L ${savakX} ${kolY0 + R} Q ${savakX} ${kolY0} ${savakX + R * 2} ${kolY0} L ${ventX} ${ventY}`;
	const etiketYeri: Record<SifonDetayCapa, [number, number]> = {
		sifon: [dibX, dibY + 75 + R],
		su: suSeviye > dibY ? [dibX, Math.min(dibY + 75 + R - 8, suSeviye + 10)] : [dibX - 150, Math.max(dibY - 20, suSeviye + 12)],
		gaz: [dibX - 150, agizY + 70],
		agiz: [dibX - 150, agizY],
		savak: [savakX + R * 2, savak],
		kol: [(savakX + ventX) / 2, (kolY0 + ventY) / 2 - R],
		havalandirma: [ventX, ventY - 190],
		kolon: [ventX, ventY + 140],
		dusus: [ventX + 60, (kolY0 + ventY) / 2],
	};
	const etiketler = (p.etiketler ?? []).map((e) => ({...e, op: yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]))}));
	const uzT = p.uzunluk?.t ?? 0.8;
	const dusT = p.dusus?.t ?? 0;
	return (
		<AbsoluteFill style={{background: PAFTA.kagit}}>
			<AbsoluteFill style={{transform: `scale(${olc})`, transformOrigin: '50% 50%'}}>
				{baslik}
				<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
					<defs>
						<clipPath id="sifonSu">
							<rect x={0} y={suSeviye} width={savakX + R + 2} height={1080} />
						</clipPath>
					</defs>
					{/* boru: dış hat (kalın grafit), iç (kâğıt) */}
					<path d={yol} fill="none" stroke={PAFTA.grafit} strokeWidth={R * 2 + 6} strokeLinecap="butt" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - cizU} />
					<path d={yol} fill="none" stroke={PAFTA.kagit} strokeWidth={R * 2 - 6} strokeLinecap="butt" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - cizU} />
					{/* su contası: borunun içi, su seviyesinin altı (U kısmı) */}
					<path d={yol} fill="none" stroke={suRenk} strokeWidth={R * 2 - 8} strokeLinecap="butt" strokeLinejoin="round" clipPath="url(#sifonSu)" opacity={0.85 * cizU} />
					{/* havalandırma T'si: dikey boru (üstü havaya, altı ana boruya) */}
					<rect x={ventX - R - 3} y={ventY - 230} width={R * 2 + 6} height={390} fill={PAFTA.kagit} stroke={kirmizi ? PAFTA.redline : PAFTA.grafit} strokeWidth={kirmizi ? 5 : 3} opacity={cizU} />
					{/* kolun ağzı (havalandırmaya girdiği yer) */}
					<line x1={ventX - R - 3} y1={ventY - R} x2={ventX - R - 3} y2={ventY + R} stroke={PAFTA.kagit} strokeWidth={4} opacity={cizU} />
					{/* savak seviyesi (kesikli) */}
					<line x1={dibX - 230} y1={savak} x2={p.asim || p.dusus || p.hava || p.emme || p.egim ? ventX + 38 : savakX + R + 40} y2={savak} stroke={kirmizi ? PAFTA.redline : PAFTA.grafitAcik} strokeWidth={2.4} strokeDasharray="14 10" opacity={cizU} />
					{kirmizi ? <circle cx={ventX - R} cy={ventY - R} r={34} fill="none" stroke={PAFTA.redline} strokeWidth={4} opacity={asimU} /> : null}
					{/* düşüş ölçüsü */}
					{p.dusus ? (
						<g opacity={yumusat(ara(sn, [dusT, dusT + 0.6], [0, 1]))} stroke={kirmizi ? PAFTA.redline : PAFTA.grafit} strokeWidth={2.2}>
							<line x1={ventX + 60} y1={kolY0} x2={ventX + 60} y2={ventY} />
							<line x1={ventX + 46} y1={kolY0} x2={ventX + 74} y2={kolY0} />
							<line x1={ventX + 46} y1={ventY} x2={ventX + 74} y2={ventY} />
						</g>
					) : null}
					{/* hava okları: havalandırmadan aşağı, kola */}
					{havaU > 0.01 ? (
						<g opacity={havaU} stroke={PAFTA.mavi} strokeWidth={4} fill="none">
							{[0, 1, 2].map((i) => {
								const yy = ventY - 200 + ((sn * 90 + i * 60) % 170);
								return <path key={i} d={`M ${ventX} ${yy} l -12 -16 M ${ventX} ${yy} l 12 -16`} />;
							})}
						</g>
					) : null}
					{/* emme okları: akan su contayı kola doğru çeker */}
					{emmeU > 0.01 && havaU < 0.99 ? (
						<g opacity={(1 - havaU) * ara(emmeU, [0, 0.3], [0, 1])} stroke={PAFTA.redline} strokeWidth={4} fill="none">
							{[0, 1].map((i) => {
								const x = savakX + 140 + ((sn * 140 + i * 180) % Math.max(200, kolBoy - 180));
								const y = kolY0 + (x - savakX - R * 2) * egim;
								return <path key={i} d={`M ${x} ${y} l -18 -12 M ${x} ${y} l -18 12`} />;
							})}
						</g>
					) : null}
					{/* buharlaşma: iki bacaktaki su yüzeyinden yükselen ince dalgalı çizgiler */}
					{buhU > 0.001 && buhU < 0.999 ? (
						<g stroke={PAFTA.mavi} strokeWidth={2.6} fill="none" strokeLinecap="round">
							{[dibX - 150, savakX].flatMap((bx, j) =>
								[0, 1].map((i) => {
									const f = ((sn * 0.7 + i * 0.5 + j * 0.25) % 1 + 1) % 1;
									const y = Math.max(dibY - 60, suSeviye) - 12 - f * 70;
									return <path key={`${j}${i}`} d={`M ${bx - 8 + i * 12} ${y} q 6 -9 0 -18 q -6 -9 0 -18`} opacity={0.75 * (1 - f) * ara(buhU, [0, 0.05, 0.95, 1], [0, 1, 1, 0])} />;
								}),
							)}
						</g>
					) : null}
					{/* kanalizasyon gazı: kopmuş contanın üstünden odaya */}
					{gazU > 0.01
						? (() => {
								const uz = [0];
								for (let i = 1; i < gazYol.length; i++) uz.push(uz[i - 1] + Math.hypot(gazYol[i][0] - gazYol[i - 1][0], gazYol[i][1] - gazYol[i - 1][1]));
								const L = uz[uz.length - 1];
								const nokta = (s: number): [number, number] => {
									let k = 1;
									while (k < uz.length - 1 && uz[k] < s) k++;
									const u = (s - uz[k - 1]) / Math.max(1, uz[k] - uz[k - 1]);
									return [gazYol[k - 1][0] + (gazYol[k][0] - gazYol[k - 1][0]) * u, gazYol[k - 1][1] + (gazYol[k][1] - gazYol[k - 1][1]) * u];
								};
								return (
									<g>
										{Array.from({length: 12}, (_, i) => {
											const s = ((sn - gazBas) * 190 + (i * L) / 12) % L;
											const [x, y] = nokta(s);
											const son = ara(s, [0, 60, L - 140, L], [0, 1, 1, 0]);
											return <circle key={i} cx={x} cy={y} r={9} fill="#98a04f" opacity={0.8 * gazU * son} />;
										})}
									</g>
								);
							})()
						: null}
					{/* yer süzgeci: girişin iki yanında taralı döşeme kesiti, ağızda ızgara */}
					{suzgec ? (
						<g opacity={cizU}>
							<defs>
								<pattern id="dosemeTarama" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
									<line x1="0" y1="0" x2="0" y2="14" stroke={PAFTA.grafitAcik} strokeWidth={2} />
								</pattern>
							</defs>
							{[[dibX - 150 - R - 3 - 230, dibX - 150 - R - 3], [dibX - 150 + R + 3, dibX - 150 + R + 3 + 230]].map(([a, b], i) => (
								<rect key={i} x={a} y={agizY - 4} width={b - a} height={48} fill="url(#dosemeTarama)" stroke={PAFTA.grafit} strokeWidth={2.4} />
							))}
							<line x1={dibX - 150 - R - 240} y1={agizY - 4} x2={dibX - 150 + R + 240} y2={agizY - 4} stroke={PAFTA.grafit} strokeWidth={3} />
							{[-18, -6, 6, 18].map((dx) => (
								<line key={dx} x1={dibX - 150 + dx} y1={agizY - 10} x2={dibX - 150 + dx} y2={agizY + 4} stroke={PAFTA.grafit} strokeWidth={4} />
							))}
							<line x1={dibX - 150 - R - 6} y1={agizY - 10} x2={dibX - 150 + R + 6} y2={agizY - 10} stroke={PAFTA.grafit} strokeWidth={4} />
						</g>
					) : null}
					{/* su dökülüyor: ağızdan inen akış */}
					{p.dolum && sn >= p.dolum.t && sn < p.dolum.t + 2 ? (
						<g opacity={ara(sn, [p.dolum.t, p.dolum.t + 0.2, p.dolum.t + 1.6, p.dolum.t + 2], [0, 1, 1, 0])}>
							<line x1={dibX - 150} y1={agizY - 120} x2={dibX - 150} y2={Math.min(suSeviye, agizY + 260 * ara(sn, [p.dolum.t, p.dolum.t + 0.5], [0, 1]))} stroke={suRenk} strokeWidth={16} strokeLinecap="round" />
						</g>
					) : null}
					{/* kol uzunluğu ölçüsü */}
					{p.uzunluk ? (
						<g stroke={PAFTA.grafit} strokeWidth={2} opacity={ara(sn, [uzT, uzT + 0.5], [0, 1])}>
							<line x1={savakX + R * 2} y1={712} x2={ventX} y2={712} />
							<line x1={savakX + R * 2} y1={698} x2={savakX + R * 2} y2={726} />
							<line x1={ventX} y1={698} x2={ventX} y2={726} />
						</g>
					) : null}
				</svg>
				{p.cap ? <div style={{position: 'absolute', left: dibX - 400, top: 210, fontFamily: MONO, fontSize: 32, color: PAFTA.grafitAcik, opacity: cizU}}>{`Ø ${p.cap}`}</div> : null}
				{p.egim ? (
					<div style={{position: 'absolute', left: (savakX + ventX) / 2 - 300, width: 600, top: (kolY0 + ventY) / 2 + 44, textAlign: 'center', fontFamily: MONO, fontSize: 32, color: egU > 0.5 ? PAFTA.redline : PAFTA.grafit, opacity: ara(sn, [p.egim.t ?? 0.6, (p.egim.t ?? 0.6) + 0.5], [0, 1])}}>
						{egU > 0.5 && p.egim.son ? p.egim.son.metin : p.egim.metin}
					</div>
				) : null}
				{p.uzunluk ? (
					<div style={{position: 'absolute', left: (savakX + R * 2 + ventX) / 2 - 200, width: 400, top: 730, textAlign: 'center', fontFamily: MONO, fontSize: 34, color: PAFTA.grafit, opacity: ara(sn, [uzT, uzT + 0.5], [0, 1])}}>
						{egU > 0.5 && p.uzunluk.son && asimU < 0.5 ? p.uzunluk.son : p.uzunluk.metin}
					</div>
				) : null}
				{p.dusus ? (
					<div style={{position: 'absolute', left: ventX + 100, top: (kolY0 + ventY) / 2 - 22, fontFamily: MONO, fontSize: 30, color: kirmizi ? PAFTA.redline : PAFTA.grafit, opacity: yumusat(ara(sn, [dusT, dusT + 0.6], [0, 1])), whiteSpace: 'nowrap'}}>
						{p.dusus.metin}
					</div>
				) : null}
				{p.asim?.metin ? (
					<div style={{position: 'absolute', left: Math.min(ventX - 300, 1880 - 600), width: 600, top: ventY + 178, textAlign: 'center', fontFamily: yazi, fontWeight: 700, fontSize: 38, color: PAFTA.redline, opacity: asimU, whiteSpace: 'nowrap'}}>{p.asim.metin}</div>
				) : null}
				{p.buharlasma?.metin ? (
					<div style={{position: 'absolute', right: 1920 - (dibX - 150 - R - 30), top: suzgec ? agizY + 62 : savak - 150, textAlign: 'right', fontFamily: MONO, fontSize: 30, color: PAFTA.mavi, opacity: yumusat(ara(sn, [p.buharlasma.t, p.buharlasma.t + 0.6], [0, 1])), whiteSpace: 'nowrap'}}>
						{p.buharlasma.metin}
					</div>
				) : null}
				{p.dolum?.metin ? (
					<div style={{position: 'absolute', left: dibX - 150 + R + 34, top: suzgec ? agizY - 110 : 196, fontFamily: yazi, fontWeight: 700, fontSize: 38, color: PAFTA.mavi, opacity: yumusat(ara(sn, [p.dolum.t + 0.4, p.dolum.t + 0.9], [0, 1])), whiteSpace: 'nowrap'}}>{p.dolum.metin}</div>
				) : null}
				{p.gaz?.metin ? (
					<div style={{position: 'absolute', left: dibX - 150 + R + 34, top: suzgec ? agizY - 110 : 196, fontFamily: yazi, fontWeight: 700, fontSize: 38, color: '#6f7636', opacity: gazU, whiteSpace: 'nowrap'}}>{p.gaz.metin}</div>
				) : null}
				{/* etiketler: kılavuz çizgili, çapanın solunda (sağ kenar taşmasın) */}
				{etiketler.map((e, i) => {
					const [ax, ay] = etiketYeri[e.n];
					const genislik = e.metin.length * ETIKET_BOY * 0.55 + 30;
					const tx = Math.max(ax - 150, genislik + 90);
					const ty = e.n === 'sifon' ? ay + 70 : e.n === 'kolon' ? ay + 40 : ay - 80;
					return (
						<React.Fragment key={i}>
							<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: e.op}}>
								<polyline points={`${ax},${ay} ${tx},${ty} ${tx - 20},${ty}`} fill="none" stroke={RENK.yazi} strokeWidth={1.8} />
								<circle cx={ax} cy={ay} r={4.5} fill={RENK.yazi} />
							</svg>
							<div style={{position: 'absolute', right: 1920 - tx + 28, top: ty - 26, fontFamily: yazi, fontWeight: 600, fontSize: ETIKET_BOY, color: RENK.yazi, opacity: e.op, whiteSpace: 'nowrap'}}>
								<span style={{padding: '3px 11px', background: 'rgba(250,249,246,0.95)'}}>{e.metin}</span>
							</div>
						</React.Fragment>
					);
				})}
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
