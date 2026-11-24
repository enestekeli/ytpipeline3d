/**
 * Nesne kütüphanesi — banyo ve banyo elektriği nesneleri (2026-11-16).
 * Geometri sahneler-g.tsx (BanyoElektrik) ve sahneler-e.tsx (Lavabo, Klozet, Sifon) ile aynı ölçülerde,
 * ama YEREL eksenlerde: yerel z = 0 dayandığı duvarın yüzü, nesnenin önü +z; tavan nesnelerinde y = 0
 * tavanın alt yüzü. Eski sahne tipleri kendi kopyalarını kullanmaya devam eder (geçiş kademeli).
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {CizimIlerleme, Kenarli} from '../../noki/parcalar';
import {ara, type V3, useKavramRengi} from '../temel';
import {MALZEME, type NesneBilesen, type NesneKaydi, kutuA} from './ortak';

// ================================================================ küvet
const KV = {x0: -0.85, x1: 0.85, z0: 0.004, z1: 0.75, h: 0.55, k: 0.07};
const Kuvet: NesneBilesen = ({durum}) => {
	const suRenk = useKavramRengi('su', MALZEME.su);
	const su = Math.max(0, Math.min(1, Number(durum.su ?? 0)));
	const {x0, x1, z0, z1, h, k} = KV;
	return (
		<group>
			{kutuA([x0, x1, 0.004, 0.1, z0, z1], MALZEME.seramik, {cizgi: 0.5})}
			{kutuA([x0, x1, 0.1, h, z1 - k, z1], MALZEME.seramik, {cizgi: 0.5})}
			{kutuA([x0, x1, 0.1, h, z0, z0 + k], MALZEME.seramik, {cizgi: 0.5})}
			{kutuA([x0, x0 + k, 0.1, h, z0 + k, z1 - k], MALZEME.seramik, {cizgi: 0.5})}
			{kutuA([x1 - k, x1, 0.1, h, z0 + k, z1 - k], MALZEME.seramik, {cizgi: 0.5})}
			{/* musluk: arka kenarın üstünde, sağ uçta */}
			{kutuA([x1 - 0.32, x1 - 0.27, h + 0.003, h + 0.2, z0 + 0.012, z0 + 0.06], MALZEME.krom, {cizgi: 0.35})}
			{kutuA([x1 - 0.32, x1 - 0.27, h + 0.16, h + 0.2, z0 + 0.06, z0 + 0.16], MALZEME.krom, {cizgi: 0.35})}
			{su > 0.01 ? (
				<mesh position={[(x0 + x1) / 2, 0.1 + 0.2 * su + 0.002, (z0 + z1) / 2]} userData={{denetim: {disi: true}}}>
					<boxGeometry args={[x1 - x0 - 2 * k - 0.01, 0.4 * su, z1 - z0 - 2 * k - 0.01]} />
					<meshStandardMaterial color={suRenk} transparent opacity={0.45} depthWrite={false} roughness={0.2} />
				</mesh>
			) : null}
		</group>
	);
};
const kuvetCapalari = (): Record<string, V3> => {
	const {x0, x1, z0, z1, h} = KV;
	return {
		on: [(x0 + x1) / 2, h - 0.12, z1 + 0.006],
		// kenar hizasında, teknenin ortası: daha aşağısı ön kenarın arkasında kalıp örtülüyordu
		ic: [(x0 + x1) / 2, h + 0.02, (z0 + z1) / 2 + 0.1],
		ust: [(x0 + x1) / 2, h + 0.004, (z0 + z1) / 2],
		erisim: [x0 + 0.3, h, z1 + 0.25],
		musluk: [x1 - 0.295, h + 0.2, z0 + 0.1],
	};
};

// ================================================================ lavabo (+ sifon)
const LAVABO_Y = 0.86;
const SIFON_Y = 0.5;
const Sifon: React.FC<{x: number; y: number; z: number; su: number}> = ({x, y, z, su: su0}) => {
	const suRenk = useKavramRengi('su', MALZEME.su);
	const cz = React.useContext(CizimIlerleme);
	const su = su0 * ara(cz, [0.5, 0.8], [0, 1]);
	const egri = useMemo(() => {
		const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.28, 0), new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0.06, 0, 0), new THREE.Vector3(0.12, 0.08, 0), new THREE.Vector3(0.12, 0.16, -0.06)]);
		return new THREE.TubeGeometry(c, 40, 0.045, 12, false);
	}, []);
	const suGeo = useMemo(() => {
		const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.02, 0.02, 0), new THREE.Vector3(0.06, 0.0, 0), new THREE.Vector3(0.1, 0.02, 0), new THREE.Vector3(0.12, 0.1, 0)]);
		return new THREE.TubeGeometry(c, 30, 0.028, 10, false);
	}, []);
	return (
		<group position={[x, y, z]} scale={1.35}>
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
const Lavabo: NesneBilesen = ({durum}) => {
	const z = 0.02;
	return (
		<group>
			{kutuA([-0.3, 0.3, LAVABO_Y - 0.14, LAVABO_Y, z, z + 0.46], MALZEME.seramik, {cizgi: 0.5})}
			{kutuA([-0.24, 0.24, LAVABO_Y - 0.035, LAVABO_Y + 0.004, z + 0.06, z + 0.4], '#e9ecef', {cizgi: 0.3})}
			{/* musluk */}
			{kutuA([-0.025, 0.025, LAVABO_Y, LAVABO_Y + 0.17, z + 0.04, z + 0.09], MALZEME.krom, {cizgi: 0.4})}
			{kutuA([-0.025, 0.025, LAVABO_Y + 0.13, LAVABO_Y + 0.17, z + 0.09, z + 0.2], MALZEME.krom, {cizgi: 0.4})}
			<Sifon x={-0.06} y={SIFON_Y - 0.08} z={z + 0.2} su={Number(durum.su ?? 1)} />
		</group>
	);
};
const lavaboCapalari = (): Record<string, V3> => ({
	on: [0, 0.84, 0.47],
	ust: [0, LAVABO_Y, 0.25],
	musluk: [0, LAVABO_Y + 0.17, 0.1],
	sifon: [0.02, SIFON_Y - 0.05, 0.22],
});

// ================================================================ ayna (+ buğu)
const Ayna: NesneBilesen = ({durum, olay}) => {
	const bugu = durum.bugu ? 1 - olay.isik * 0.35 : 0;
	return (
		<group>
			{kutuA([-0.28, 0.28, -0.325, 0.325, 0.015, 0.04], MALZEME.ayna, {cizgi: 0.5})}
			{bugu > 0.01 ? (
				<mesh position={[0, 0, 0.048]} userData={{denetim: {disi: true}}}>
					<planeGeometry args={[0.56, 0.65]} />
					<meshBasicMaterial color="#eef2f4" transparent opacity={0.48 * bugu} depthWrite={false} />
				</mesh>
			) : null}
		</group>
	);
};
const aynaCapalari = (): Record<string, V3> => ({yuz: [0.2, 0.075, 0.05], merkez: [0, 0, 0.045]});

// ================================================================ klozet
const Klozet: NesneBilesen = () => {
	const govde = useMemo(() => new THREE.CylinderGeometry(0.19, 0.15, 0.4, 20), []);
	return (
		<group>
			{kutuA([-0.22, 0.22, 0.42, 0.84, 0, 0.2], MALZEME.seramik, {cizgi: 0.5})}
			<Kenarli geo={govde} konum={[0, 0.2, 0.42]} renk={MALZEME.seramik} cizgi={0.35} />
			{kutuA([-0.2, 0.2, 0.4, 0.44, 0.22, 0.64], '#ecebe7', {cizgi: 0.4})}
		</group>
	);
};
const klozetCapalari = (): Record<string, V3> => ({on: [0, 0.42, 0.62], ust: [0, 0.45, 0.42], rezervuar: [0, 0.84, 0.1]});

// ================================================================ çekme ipli tavan düğmesi (İngiltere)
const ipUcu = (durum: Record<string, unknown>) => Number(durum.ipUcu ?? 1.05);
const CekmeIp: NesneBilesen = ({durum, olay, oda}) => {
	const ust = -0.07;
	const alt = ipUcu(durum) - oda.H - 0.09 * olay.cek;
	const agirlik = useMemo(() => new THREE.CylinderGeometry(0.018, 0.03, 0.08, 16), []);
	return (
		<group>
			{kutuA([-0.055, 0.055, ust, -0.004, -0.055, 0.055], MALZEME.plastik, {cizgi: 0.45})}
			<mesh position={[0, (ust + alt + 0.08) / 2, 0]}>
				<cylinderGeometry args={[0.009, 0.009, Math.max(0.01, ust - alt - 0.08), 8]} />
				<meshStandardMaterial color="#d6d1c3" roughness={0.8} />
			</mesh>
			<mesh geometry={agirlik} position={[0, alt + 0.04, 0]}>
				<meshStandardMaterial color="#e9e4d6" roughness={0.6} />
			</mesh>
		</group>
	);
};
const cekmeIpCapalari = ({durum, oda}: Parameters<NesneKaydi['capalar']>[0]): Record<string, V3> => ({
	ip: [0, (ipUcu(durum) - oda.H) / 2, 0],
	'ip-ucu': [0, ipUcu(durum) + 0.02 - oda.H, 0],
	kutu: [0, -0.075, 0],
	dugme: [0, -0.09, 0],
});

// ================================================================ ABD duvar düğmesi
const DuvarDugmesi: NesneBilesen = ({olay}) => {
	const a = olay.isik * 2 - 1;
	return (
		<group>
			{kutuA([-0.05, 0.05, -0.075, 0.075, 0.003, 0.018], MALZEME.plastik, {cizgi: 0.6})}
			<mesh position={[0, 0.01 * a, 0.022]} rotation={[a * 0.35, 0, 0]}>
				<boxGeometry args={[0.016, 0.036, 0.018]} />
				<meshStandardMaterial color="#f9f8f4" roughness={0.5} />
			</mesh>
		</group>
	);
};

// ================================================================ ABD kaçak akım korumalı priz (GFCI)
const GfciPriz: NesneBilesen = () => {
	const soket = (yy: number, k: string) => (
		<React.Fragment key={k}>
			{kutuA([-0.022, 0.022, yy - 0.016, yy + 0.016, 0.013, 0.017], '#ecebe6', {cizgi: 0.3})}
			{kutuA([-0.012, -0.007, yy - 0.006, yy + 0.008, 0.017, 0.0185], MALZEME.koyu, {cizgi: 0})}
			{kutuA([0.007, 0.012, yy - 0.006, yy + 0.008, 0.017, 0.0185], MALZEME.koyu, {cizgi: 0})}
		</React.Fragment>
	);
	return (
		<group>
			{kutuA([-0.037, 0.037, -0.06, 0.06, 0.003, 0.013], MALZEME.plastik, {cizgi: 0.4})}
			{soket(0.035, 'u')}
			{soket(-0.035, 'a')}
			{kutuA([-0.02, -0.003, -0.008, 0.008, 0.013, 0.019], '#c8372d', {cizgi: 0.2})}
			{kutuA([0.003, 0.02, -0.008, 0.008, 0.013, 0.019], '#2f2f2d', {cizgi: 0.2})}
		</group>
	);
};

// ================================================================ İngiltere tıraş makinesi prizi
const TirasPrizi: NesneBilesen = () => (
	<group>
		{kutuA([-0.07, 0.07, -0.045, 0.045, 0.003, 0.017], MALZEME.plastik, {cizgi: 0.4})}
		{kutuA([-0.035, -0.022, -0.006, 0.006, 0.017, 0.0185], MALZEME.koyu, {cizgi: 0})}
		{kutuA([0.022, 0.035, -0.006, 0.006, 0.017, 0.0185], MALZEME.koyu, {cizgi: 0})}
	</group>
);
const prizCapalari = (): Record<string, V3> => ({priz: [0, 0, 0.02]});

// ================================================================ tavan lambası
const TavanLambasi: NesneBilesen = ({olay}) => {
	const geo = useMemo(() => new THREE.CylinderGeometry(0.2, 0.17, 0.06, 32), []);
	const renk = new THREE.Color('#e9e6dd').lerp(new THREE.Color('#fff6cf'), olay.isik);
	return (
		<mesh geometry={geo} position={[0, -0.035, 0]}>
			<meshStandardMaterial color={renk} emissive="#ffe9a8" emissiveIntensity={1.6 * olay.isik} roughness={0.4} />
		</mesh>
	);
};

// ================================================================ yer süzgeci (zemin gideri)
const YerSuzgeci: NesneBilesen = ({durum}) => {
	const suRenk = useKavramRengi('su', MALZEME.su);
	const su = Math.max(0, Math.min(1, Number(durum.su ?? 1)));
	const k = 0.025;
	return (
		<group>
			{/* çerçeve */}
			{kutuA([-0.1, 0.1, 0, 0.012, 0, k], MALZEME.krom, {cizgi: 0.5})}
			{kutuA([-0.1, 0.1, 0, 0.012, 0.2 - k, 0.2], MALZEME.krom, {cizgi: 0.5})}
			{kutuA([-0.1, -0.1 + k, 0, 0.012, k, 0.2 - k], MALZEME.krom, {cizgi: 0.5})}
			{kutuA([0.1 - k, 0.1, 0, 0.012, k, 0.2 - k], MALZEME.krom, {cizgi: 0.5})}
			{/* ızgara çubukları */}
			{[-0.045, 0, 0.045].map((x) => (
				<React.Fragment key={x}>{kutuA([x - 0.008, x + 0.008, 0.002, 0.011, k, 0.2 - k], MALZEME.krom, {cizgi: 0.3})}</React.Fragment>
			))}
			{/* ağız: içi su (dolu sifon) ya da karanlık (kuru) */}
			<mesh position={[0, 0.004, 0.1]} rotation={[-Math.PI / 2, 0, 0]} userData={{denetim: {disi: true}}}>
				<planeGeometry args={[0.15, 0.15]} />
				<meshBasicMaterial color={new THREE.Color(MALZEME.koyu).lerp(new THREE.Color(suRenk), su)} toneMapped={false} />
			</mesh>
		</group>
	);
};

// ================================================================ tavan lekesi (sızıntı izi)
const TavanLekesi: NesneBilesen = ({durum}) => {
	const b = Math.max(0.3, Math.min(1, Number(durum.boyut ?? 1)));
	const lekeler: [number, number, number, string, number][] = [
		[0, 0, 0.3, '#b48d63', 0.5],
		[0.08, -0.05, 0.2, '#9c7650', 0.55],
		[-0.06, 0.06, 0.13, '#86633f', 0.6],
	];
	return (
		<group scale={[b, 1, b]}>
			{lekeler.map(([x, z, r, renk, op], i) => (
				<mesh key={i} position={[x, -0.003 - i * 0.0015, z]} rotation={[Math.PI / 2, 0, 0]} userData={{denetim: {disi: true}}}>
					<circleGeometry args={[r, 28]} />
					<meshBasicMaterial color={renk} transparent opacity={op} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
				</mesh>
			))}
		</group>
	);
};

// ================================================================ duvar lekesi (tavandan inen su izi)
const DuvarLekesi: NesneBilesen = ({durum}) => {
	const b = Math.max(0.3, Math.min(1, Number(durum.boyut ?? 1)));
	// üstte geniş leke, aşağı uzayan iki iz; yerel y = 0 lekenin üst kenarı (tavana yakın), aşağı -y
	const parca: [number, number, number, number, string, number][] = [
		[0, -0.12, 0.3, 0.2, "#b48d63", 0.5],
		[0.06, -0.16, 0.18, 0.13, "#9c7650", 0.55],
		[-0.08, -0.34, 0.04, 0.22, "#a07a52", 0.45],
		[0.1, -0.3, 0.035, 0.16, "#a07a52", 0.42],
	];
	return (
		<group scale={[b, b, 1]}>
			{parca.map(([x, y, rx, ry, renk, op], i) => (
				<mesh key={i} position={[x, y, 0.004 + i * 0.0008]} scale={[rx, ry, 1]} userData={{denetim: {disi: true}}}>
					<circleGeometry args={[1, 28]} />
					<meshBasicMaterial color={renk} transparent opacity={op} depthWrite={false} toneMapped={false} />
				</mesh>
			))}
		</group>
	);
};

// ================================================================ duş başlığı (duvarda)
const DusBasligi: NesneBilesen = () => {
	const bas = useMemo(() => new THREE.CylinderGeometry(0.07, 0.05, 0.04, 20), []);
	return (
		<group>
			{kutuA([-0.015, 0.015, -0.5, 0.02, 0.005, 0.035], MALZEME.krom, {cizgi: 0.4})}
			{kutuA([-0.015, 0.015, -0.01, 0.02, 0.035, 0.24], MALZEME.krom, {cizgi: 0.4})}
			<Kenarli geo={bas} konum={[0, -0.03, 0.26]} renk={MALZEME.krom} cizgi={0.4} />
		</group>
	);
};

export const BANYO_NESNELERI: Record<string, NesneKaydi> = {
	'yer-suzgeci': {Bilesen: YerSuzgeci, capalar: () => ({izgara: [0, 0.012, 0.1], kenar: [0.1, 0.012, 0.1]})},
	'tavan-lekesi': {Bilesen: TavanLekesi, capalar: () => ({leke: [0, -0.006, 0], kenar: [0.25, -0.006, 0]})},
	'duvar-lekesi': {Bilesen: DuvarLekesi, capalar: () => ({leke: [0, -0.12, 0.008], iz: [-0.08, -0.4, 0.008]})},
	'dus-basligi': {Bilesen: DusBasligi, capalar: () => ({basi: [0, -0.06, 0.26], boru: [0, -0.3, 0.02]})},
	kuvet: {Bilesen: Kuvet, capalar: kuvetCapalari},
	lavabo: {Bilesen: Lavabo, capalar: lavaboCapalari},
	ayna: {Bilesen: Ayna, capalar: aynaCapalari},
	klozet: {Bilesen: Klozet, capalar: klozetCapalari},
	'cekme-ip': {Bilesen: CekmeIp, capalar: cekmeIpCapalari},
	'duvar-dugmesi': {Bilesen: DuvarDugmesi, capalar: () => ({dugme: [0, 0, 0.028]})},
	'gfci-priz': {Bilesen: GfciPriz, capalar: prizCapalari},
	'tiras-prizi': {Bilesen: TirasPrizi, capalar: prizCapalari},
	'tavan-lambasi': {Bilesen: TavanLambasi, capalar: () => ({lamba: [0, -0.07, 0.18], merkez: [0, -0.065, 0]})},
};
