/**
 * Nesne kütüphanesi 2. aşama — CC0 GLTF/GLB modelini kitin çizgi + kâğıt (kil) stiliyle çizen genel
 * bileşen (2026-11-17). Bileşen yazmak gerekmez: katalog girdisinde `kaynak` varsa nesne buradan çizilir.
 *
 * - Dosya public/modeller/<ad>.glb (araclar/model-hazirla.mjs üretir: yalnız üçgen ağ, doku yok).
 * - Model katalogdaki `kutu`ya tekdüze ölçeklenir; zemin/duvar nesnesinde arka yüz z0 + 4 mm'de, zemin
 *   nesnesinde taban y0'da (gltf-olcu.mjs; derleyici aynı kutuyla çakışma denetler).
 * - Malzemeler atılır: her parça `Kenarli` (düz kil + EdgesGeometry çizgisi; eşik `kaynak.esik`) ile çizilir,
 *   renk malzeme adına göre `kaynak.renkler`den, yoksa `kaynak.renk`. `CizimIlerleme` evresi Kenarli'de:
 *   önce çizgi, sonra renk.
 * - Kök `montaj: true`: modelin kendi parçaları birbirine girse de çakışma sayılmaz; dış nesnelerle her
 *   parça ayrı ayrı denetlenir.
 * - Yükleme asenkron: `delayRender` kareyi model gelene dek bekletir. odaKesit modelleri sahne kurulmadan
 *   önce yükler (useModelleriYukle), böylece ilk karede model, çakışma ve çapa denetimi birlikte görülür.
 */
import {useThree} from '@react-three/fiber';
import React, {useEffect, useRef, useState} from 'react';
import {cancelRender, continueRender, delayRender, staticFile} from 'remotion';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Kenarli} from '../../noki/parcalar';
import {denetimYenile} from '../denetim';
import type {V3} from '../temel';
import {eksenCevir, modelKutusu, modelYerlesim} from './gltf-olcu.mjs';
import {type GltfKaynak, type Kutu6, NESNE_KATALOGU, type NesneKatalogGirdi, type NesneKaydi} from './ortak';

type Parca = {ad: string; malzeme: string; geo: THREE.BufferGeometry};
type Model = {parcalar: Parca[]; kutu: Kutu6};

const anahtar = (k: GltfKaynak) => `${k.gltf}|${k.eksen ?? 'y'}|${k.don ?? 0}`;
/** Katalogdaki yol ("public/modeller/x.glb" ya da "modeller/x.glb") → staticFile yolu. */
export const modelYolu = (gltf: string) => gltf.replace(/^\.?\/?public\//, '');

const hazir = new Map<string, Model>();
const yolda = new Map<string, Promise<Model>>();

async function modelYukle(k: GltfKaynak): Promise<Model> {
	const yanit = await fetch(staticFile(modelYolu(k.gltf)));
	if (!yanit.ok) throw new Error(`GLTF modeli yüklenemedi: ${k.gltf} (HTTP ${yanit.status})`);
	const gltf = await new GLTFLoader().parseAsync(await yanit.arrayBuffer(), '');
	gltf.scene.updateMatrixWorld(true);
	const parcalar: Parca[] = [];
	gltf.scene.traverse((o) => {
		const m = o as THREE.Mesh;
		if (!m.isMesh) return;
		const g = m.geometry.clone();
		g.applyMatrix4(m.matrixWorld);
		for (const ad of Object.keys(g.attributes)) if (ad !== 'position' && ad !== 'normal') g.deleteAttribute(ad);
		for (const ad of ['position', 'normal']) {
			const a = g.getAttribute(ad) as THREE.BufferAttribute | undefined;
			if (!a) continue;
			for (let i = 0; i < a.count; i++) a.setXYZ(i, ...eksenCevir(a.getX(i), a.getY(i), a.getZ(i), k.eksen, k.don));
			a.needsUpdate = true;
		}
		if (!g.getAttribute('normal')) g.computeVertexNormals();
		g.computeBoundingBox();
		g.computeBoundingSphere();
		const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
		parcalar.push({ad: m.name, malzeme: mat?.name ?? '', geo: g});
	});
	if (!parcalar.length) throw new Error(`GLTF modelinde üçgen ağ yok: ${k.gltf}`);
	return {parcalar, kutu: modelKutusu(parcalar.map((p) => p.geo.getAttribute('position').array as ArrayLike<number>))};
}

const yukle = (k: GltfKaynak) => {
	const a = anahtar(k);
	let s = yolda.get(a);
	if (!s) {
		s = modelYukle(k).then((m) => {
			hazir.set(a, m);
			return m;
		});
		yolda.set(a, s);
	}
	return s;
};

/**
 * Modeller hazır mı? Değilse kareyi delayRender ile bekletir, yüklenince yeniden çizdirir.
 * `sonra`: canvas içinden çağrılırsa R3F karesini elle ilerletmek için (render sırasında frameloop "never").
 */
export function useModelleriYukle(kaynaklar: GltfKaynak[], sonra?: () => void): boolean {
	const anahtarlar = [...new Set(kaynaklar.map(anahtar))].sort().join(',');
	const eksik = () => kaynaklar.filter((k) => !hazir.has(anahtar(k)));
	const [, yenile] = useState(0);
	const tutamak = useRef<number | null>(null);
	const tamam = eksik().length === 0;
	if (!tamam && tutamak.current === null) tutamak.current = delayRender(`GLTF modeli bekleniyor: ${eksik().map((k) => k.gltf).join(', ')}`, {timeoutInMilliseconds: 60000});
	// biome-ignore lint/correctness/useExhaustiveDependencies: kaynaklar anahtarla izlenir
	useEffect(() => {
		const liste = eksik();
		if (!liste.length) return;
		let iptal = false;
		Promise.all(liste.map(yukle)).then(
			() => {
				if (!iptal) yenile((x) => x + 1);
			},
			(e) => cancelRender(e),
		);
		return () => {
			iptal = true;
		};
	}, [anahtarlar]);
	useEffect(() => {
		if (!tamam || tutamak.current === null) return;
		const h = tutamak.current;
		tutamak.current = null;
		// model sahneye girdi: denetçiler yeniden ölçsün, sonra (gerekirse) kare ilerlesin ve bekleme kalksın
		denetimYenile();
		setTimeout(() => {
			sonra?.();
			continueRender(h);
		}, 0);
	});
	useEffect(
		() => () => {
			if (tutamak.current !== null) continueRender(tutamak.current);
		},
		[],
	);
	return tamam;
}

/** Plan/sahne kurucusu için: bir katalog girdisinin modelini çizilmeden önce yükletmek. */
export const gltfKaynagi = (kat: NesneKatalogGirdi | undefined) => kat?.kaynak;

const renkSec = (k: GltfKaynak, malzeme: string) => {
	const ad = malzeme.toLowerCase();
	for (const [parca, renk] of Object.entries(k.renkler ?? {})) if (ad.includes(parca.toLowerCase())) return renk;
	return k.renk ?? '#ecebe7';
};

/** Katalogdaki GLTF nesnesi, yerel eksenlerde (kutunun içinde). */
export const GltfNesne: React.FC<{kat: NesneKatalogGirdi}> = ({kat}) => {
	const k = kat.kaynak as GltfKaynak;
	const advance = useThree((s) => s.advance);
	const tamam = useModelleriYukle([k], () => advance(performance.now()));
	const model = tamam ? hazir.get(anahtar(k)) : undefined;
	if (!model) return null;
	const y = modelYerlesim(model.kutu, kat.kutu, kat.yer);
	return (
		<group userData={{denetim: {montaj: true}}}>
			<group position={y.kayma} scale={y.olcek}>
				{model.parcalar.map((p, i) => (
					<Kenarli key={`${p.ad}-${i}`} geo={p.geo} renk={renkSec(k, p.malzeme)} esik={k.esik ?? 30} cizgi={k.cizgi ?? 0.45} />
				))}
			</group>
		</group>
	);
};

/** Katalogda `kaynak` olan her nesnenin kaydı: bileşen GltfNesne, çapalar katalogdaki `capaKonum`. */
export const GLTF_NESNELERI: Record<string, NesneKaydi> = Object.fromEntries(
	Object.entries(NESNE_KATALOGU)
		.filter(([, kat]) => kat.kaynak)
		.map(([ad, kat]) => {
			const Bilesen: NesneKaydi['Bilesen'] = () => <GltfNesne kat={kat} />;
			Bilesen.displayName = `Gltf(${ad})`;
			return [ad, {Bilesen, capalar: () => (kat.capaKonum ?? {}) as Record<string, V3>}];
		}),
);
