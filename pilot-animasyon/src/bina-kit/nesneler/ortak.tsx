/**
 * Nesne kütüphanesi — ortak tipler ve ilkeller (2026-11-16).
 *
 * Bir nesne = katalog girdisi (nesneler.json: yer, kutu, çapa adları, durumlar, kelimeler) + bileşen
 * (yerel eksenlerde çizer) + çapa işlevi (yerel konumlar). Sahne (oda-kesit.tsx) nesneyi duvara/zemine/
 * tavana yerleştirir: döndürür, taşır, denetim kökünü (montaj + sınıf) kendisi koyar.
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Kutu} from '../../noki/parcalar';
import type {DenetimVeri} from '../denetim';
import type {V3} from '../temel';
import katalogHam from './nesneler.json';

export type Kutu6 = [number, number, number, number, number, number];
export type NesneYer = 'zemin' | 'duvar' | 'tavan';
export type DurumSema = {tur: 'sayi' | 'mantik' | 'metin'; enAz?: number; enCok?: number; aciklama?: string};
/** 2. aşama: bileşeni olmayan, CC0 GLTF modelinden çizilen nesnenin kaynağı (nesneler/gltf.tsx). */
export type GltfKaynak = {
	/** "public/modeller/<ad>.glb" (araclar/model-hazirla.mjs üretir). */
	gltf: string;
	lisans: 'CC0';
	/** Modelin indirildiği sayfa. */
	url: string;
	yazar: string;
	/** Kaynak dosyanın (indirilen .gltf/.glb) sha256'sı: hangi sürümden üretildiği. */
	kaynakSha256?: string;
	/** "y" (glTF varsayılanı) | "z" (Z-yukarı dışa aktarılmış). */
	eksen?: 'y' | 'z';
	/** Y çevresinde derece (önü +z'ye baksın). */
	don?: number;
	/** EdgesGeometry eşik açısı (derece); yoğun ağda büyüt. Varsayılan 30. */
	esik?: number;
	/** Çizgi saydamlığı (Kenarli `cizgi`), varsayılan 0.45 (kutuA ile aynı). */
	cizgi?: number;
	/** Varsayılan kil rengi. */
	renk?: string;
	/** Malzeme adı alt dizesi → renk (ör. {"glass": "#3c4249"}). */
	renkler?: Record<string, string>;
};
export type NesneKatalogGirdi = {
	en: string;
	aile: string;
	sinif: string;
	yer: NesneYer;
	aciklama: string;
	kutu: Kutu6;
	varsayilanY: number;
	kelimeler: string[];
	capalar: Record<string, string>;
	icKutu?: Kutu6;
	sarkar?: {alan: string; varsayilan: number};
	durumlar: Record<string, DurumSema>;
	durumSozlugu?: {ad: string; durum: string; deger: unknown}[];
	tepki?: {isik?: 'acik' | 'cek'};
	isikKaynagi?: boolean;
	/** GLTF nesnesi (bileşen yok): model kaynağı ve çapaların yerel konumları. */
	kaynak?: GltfKaynak;
	capaKonum?: Record<string, V3>;
};
export const NESNE_KATALOGU = (katalogHam as unknown as {nesneler: Record<string, NesneKatalogGirdi>}).nesneler;

/** Bileşene sahneden gelen bağlam. */
export type NesneBaglam = {
	/** Plan JSON'unda nesneye yazılmış durumlar (katalogdaki `durumlar`). */
	durum: Record<string, unknown>;
	/** Sahne olaylarından gelen anlık değerler (0..1): isik = lamba yanık, cek = ip aşağıda. */
	olay: {isik: number; cek: number};
	/** Oda ölçüleri (tavan nesneleri sarkma boyunu buradan bilir). */
	oda: {H: number};
};
export type NesneBilesen = React.FC<NesneBaglam>;
export type NesneKaydi = {
	Bilesen: NesneBilesen;
	/** Yerel çapa konumları; anahtarlar katalogdaki `capalar` ile birebir aynı. */
	capalar: (b: NesneBaglam) => Record<string, V3>;
};

/** [x0,x1,y0,y1,z0,z1] kutusu (taban merkezli Kutu üstüne). */
export const kutuA = (a: Kutu6, renk: string, ek: {map?: THREE.Texture | null; cizgi?: number; opak?: number; golge?: boolean; denetim?: DenetimVeri} = {}) => {
	const [x0, x1, y0, y1, z0, z1] = a;
	if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return null;
	return <Kutu b={[x1 - x0, y1 - y0, z1 - z0]} k={[(x0 + x1) / 2, y0, (z0 + z1) / 2]} renk={renk} map={ek.map ?? null} cizgi={ek.cizgi ?? 0.45} opak={ek.opak} golgeAt={ek.golge ?? true} denetim={ek.denetim} />;
};

export const MALZEME = {
	seramik: '#f7f6f3',
	plastik: '#f4f2ec',
	krom: '#b9bec4',
	su: '#4f86c6',
	ayna: '#cfd8df',
	koyu: '#3a3a38',
};

// ---------------------------------------------------------------- taramalı hacim (bölge, alan)
const taramaOnbellek = new Map<string, THREE.CanvasTexture>();
const taramaDokusu = (renk: string, hafif = false) => {
	const anahtar = renk + (hafif ? ':h' : '');
	const v = taramaOnbellek.get(anahtar);
	if (v) return v;
	const c = document.createElement('canvas');
	c.width = 128;
	c.height = 128;
	const g = c.getContext('2d')!;
	g.fillStyle = renk;
	g.globalAlpha = hafif ? 0.1 : 0.22;
	g.fillRect(0, 0, 128, 128);
	g.globalAlpha = hafif ? 0.6 : 0.85;
	g.strokeStyle = renk;
	g.lineWidth = hafif ? 4 : 7;
	for (let k = -128; k <= 256; k += 32) {
		g.beginPath();
		g.moveTo(k, 128);
		g.lineTo(k + 128, 0);
		g.stroke();
	}
	const t = new THREE.CanvasTexture(c);
	t.wrapS = THREE.RepeatWrapping;
	t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(5, 5);
	taramaOnbellek.set(anahtar, t);
	return t;
};

/** Taramalı yarı saydam hacim: çapraz çizgili doku + kenar çizgileri. Çarpışma denetimi dışı. */
export const TaramaHacim: React.FC<{a: Kutu6; renk: string; u: number; hafif?: boolean}> = ({a, renk, u, hafif = false}) => {
	const boy: V3 = [a[1] - a[0], a[3] - a[2], a[5] - a[4]];
	const geo = useMemo(() => new THREE.BoxGeometry(...boy), [boy[0], boy[1], boy[2]]);
	const kenar = useMemo(() => new THREE.EdgesGeometry(geo), [geo]);
	if (u <= 0.001 || boy.some((b) => b < 0.01)) return null;
	return (
		<group position={[(a[0] + a[1]) / 2, (a[2] + a[3]) / 2, (a[4] + a[5]) / 2]} userData={{denetim: {disi: true}}}>
			<mesh geometry={geo} userData={{denetim: {disi: true}}}>
				<meshBasicMaterial map={taramaDokusu(renk, hafif)} transparent opacity={(hafif ? 0.75 : 0.9) * u} depthWrite={false} side={THREE.DoubleSide} />
			</mesh>
			<lineSegments geometry={kenar} userData={{denetim: {disi: true}}}>
				<lineBasicMaterial color={renk} transparent opacity={u} />
			</lineSegments>
		</group>
	);
};
