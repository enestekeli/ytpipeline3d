/**
 * Çarpışma denetimi (2026-11-12). Yalnız inputProps.denetim === true iken çalışır; videoyu değiştirmez.
 *
 * 3B: sahnedeki her opak Mesh'in dünya koordinatlı yönlü kutusu (OBB) 4 mm küçültülür; küçültülmüş kutular
 *     kesişiyorsa iki parça birbirinin İÇİNE giriyor demektir (değmek sayılmaz). Eksen hizalı kesişim hacmi de
 *     raporlanır. Konsola tek satır yazar: "DENETIM3D {json}".
 * 2B: KenarEtiketleri etiket kutularını ve kılavuz çizgilerini "DENETIM2D {json}" satırıyla bildirir; kesişimleri
 *     tarama aracı hesaplar.
 */
import {useThree} from '@react-three/fiber';
import React, {useLayoutEffect, useSyncExternalStore} from 'react';
import {getInputProps, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {OBB} from 'three/examples/jsm/math/OBB.js';

export const denetimAcik = (): boolean => {
	try {
		return (getInputProps() as {denetim?: boolean}).denetim === true;
	} catch {
		return false;
	}
};

export type DenetimVeri = {
	/** Parçanın semantik sınıfı; izinler renk/geometri yerine bu kararlı adla eşleşir. */
	sinif?: string;
	/** Bu parçanın içine girmesine izin verilen karşı parça sınıfları. */
	icineGirebilir?: string[];
	/** Hacim ifade etmeyen teknik çizgi/dekor; 3B çarpışma ölçümüne katılmaz. */
	disi?: boolean;
	/** Bu kökün içindeki hazır bileşen bağlantıları tek bir doğrulanmış montajdır. */
	montaj?: boolean;
	/** İç içe montajları tek montajda birleştirir (ör. duvar duvara bitişik evlerden oluşan teras sırası). */
	kapsayan?: boolean;
};

// Sahneye sonradan giren geometri (asenkron yüklenen GLTF) denetçileri yeniden ölçtürür.
let denetimSurumu = 0;
const denetimAboneleri = new Set<() => void>();
export const denetimYenile = () => {
	denetimSurumu++;
	for (const f of denetimAboneleri) f();
};
const useDenetimSurumu = () =>
	useSyncExternalStore(
		(f) => {
			denetimAboneleri.add(f);
			return () => denetimAboneleri.delete(f);
		},
		() => denetimSurumu,
	);

type Govde = {v: THREE.Vector3[]; n: THREE.Vector3[]; e: THREE.Vector3[]};
type Parca = {m: THREE.Mesh; obb: OBB; kutu: THREE.Box3; renk: string; veri: DenetimVeri; montaj?: THREE.Object3D; govde?: Govde | null};

/** İnce ayar: OBB kaba bir kutudur; üçgen prizma (beşik alın üçgeni) ya da koni gibi kutu olmayan bir parçanın
 *  kutusu boş köşeleri de kapsar, üstüne oturan kar örtüsü "çarpışıyor" görünür. OBB'ler kesişince parçaların
 *  dünya köşe noktaları üzerinde ayırma ekseni testi (SAT) yapılır. Aday eksenler: yüz normalleri ve kenar yönlerinin
 *  çapraz çarpımları. Herhangi bir eksende izdüşümler ayrıksa köşe noktalarının dışbükey zarfları, dolayısıyla
 *  parçalar da kesişmez (iç bükey bir parçada da doğru: zarf parçayı kapsar). Yani bu adım hiçbir gerçek çakışmayı
 *  gizleyemez; yalnız kutu yaklaşımının sahte çakışmalarını eler. */
const GOVDE_KOSE_SINIRI = 256;
const yonEkle = (liste: THREE.Vector3[], d: THREE.Vector3) => {
	const L = d.length();
	if (L < 1e-9) return;
	const u = d.clone().divideScalar(L);
	for (const x of liste) if (Math.abs(x.dot(u)) > 0.9999) return;
	liste.push(u);
};
const govdeAl = (p: Parca): Govde | null => {
	if (p.govde !== undefined) return p.govde;
	p.govde = null;
	const g = p.m.geometry;
	const pos = g.attributes.position as THREE.BufferAttribute | undefined;
	if (!pos || pos.count > GOVDE_KOSE_SINIRI) return null;
	const v: THREE.Vector3[] = [];
	for (let i = 0; i < pos.count; i++) v.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(p.m.matrixWorld));
	const idx = g.index;
	const ucgen = idx ? idx.count / 3 : pos.count / 3;
	const n: THREE.Vector3[] = [];
	const e: THREE.Vector3[] = [];
	const ab = new THREE.Vector3();
	const ac = new THREE.Vector3();
	const bc = new THREE.Vector3();
	for (let t = 0; t < ucgen; t++) {
		const i0 = idx ? idx.getX(t * 3) : t * 3;
		const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
		const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
		ab.subVectors(v[i1], v[i0]);
		ac.subVectors(v[i2], v[i0]);
		bc.subVectors(v[i2], v[i1]);
		yonEkle(n, new THREE.Vector3().crossVectors(ab, ac));
		yonEkle(e, ab);
		yonEkle(e, ac);
		yonEkle(e, bc);
	}
	if (!n.length) return null;
	p.govde = {v, n, e};
	return p.govde;
};
const izdusum = (v: THREE.Vector3[], ax: THREE.Vector3): [number, number] => {
	let lo = Infinity;
	let hi = -Infinity;
	for (const q of v) {
		const f = q.dot(ax);
		if (f < lo) lo = f;
		if (f > hi) hi = f;
	}
	return [lo, hi];
};
/** true: iki parça arasında ayırma ekseni var (kesişim yok ya da OBB küçültmesiyle aynı 2×4 mm temas payının altında). */
const govdeAyrik = (a: Parca, b: Parca, pay = 0.008): boolean => {
	const ga = govdeAl(a);
	const gb = govdeAl(b);
	if (!ga || !gb) return false;
	const ayir = (ax: THREE.Vector3) => {
		const [a0, a1] = izdusum(ga.v, ax);
		const [b0, b1] = izdusum(gb.v, ax);
		return Math.min(a1, b1) - Math.max(a0, b0) < pay;
	};
	for (const ax of ga.n) if (ayir(ax)) return true;
	for (const ax of gb.n) if (ayir(ax)) return true;
	const c = new THREE.Vector3();
	for (const ea of ga.e)
		for (const eb of gb.e) {
			c.crossVectors(ea, eb);
			const L = c.length();
			if (L < 1e-6) continue;
			if (ayir(c.divideScalar(L))) return true;
		}
	return false;
};

const denetimVerisi = (o: THREE.Object3D): DenetimVeri => {
	const sonuc: DenetimVeri = {};
	for (let q: THREE.Object3D | null = o; q; q = q.parent) {
		const v = q.userData?.denetim as DenetimVeri | undefined;
		if (!v) continue;
		if (sonuc.sinif === undefined && v.sinif !== undefined) sonuc.sinif = v.sinif;
		if (sonuc.icineGirebilir === undefined && v.icineGirebilir !== undefined) sonuc.icineGirebilir = v.icineGirebilir;
		if (v.disi) sonuc.disi = true;
	}
	return sonuc;
};

const montajKoku = (o: THREE.Object3D): THREE.Object3D | undefined => {
	let en: THREE.Object3D | undefined;
	let kapsayan: THREE.Object3D | undefined;
	for (let q: THREE.Object3D | null = o; q; q = q.parent) {
		const v = q.userData?.denetim as DenetimVeri | undefined;
		if (v?.montaj && !en) en = q;
		if (v?.montaj && v.kapsayan) kapsayan = q;
	}
	return kapsayan ?? en;
};

const izinliKesisim = (a: Parca, b: Parca) =>
	(a.veri.icineGirebilir?.includes(b.veri.sinif ?? '') ?? false) ||
	(b.veri.icineGirebilir?.includes(a.veri.sinif ?? '') ?? false);

const renkAl = (m: THREE.Mesh) => {
	const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
	return mat && mat.color ? `#${mat.color.getHexString()}` : '?';
};
const yuvarla = (v: number) => Math.round(v * 100) / 100;

export const CarpismaDenetci: React.FC = () => {
	const scene = useThree((s) => s.scene);
	const camera = useThree((s) => s.camera);
	const frame = useCurrentFrame();
	const surum = useDenetimSurumu();
	useLayoutEffect(() => {
		if (!denetimAcik()) return;
		scene.updateMatrixWorld(true);
		const parcalar: Parca[] = [];
		scene.traverse((o) => {
			const m = o as THREE.Mesh;
			if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
			const veri = denetimVerisi(m);
			if (veri.disi) return;
			const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
			if (!mat || (mat.transparent && (mat as THREE.MeshBasicMaterial).opacity < 0.6) || mat.depthWrite === false) return;
			const g = m.geometry;
			if (!g.boundingBox) g.computeBoundingBox();
			const bb = g.boundingBox!;
			const boy = bb.getSize(new THREE.Vector3());
			// düzlemler (ızgara zemin, çizgi) ve çok ince yüzeyler denetlenmez
			if (Math.min(boy.x, boy.y, boy.z) < 0.006) return;
			const obb = new OBB().fromBox3(bb);
			obb.applyMatrix4(m.matrixWorld);
			obb.halfSize.subScalar(0.004);
			if (obb.halfSize.x <= 0 || obb.halfSize.y <= 0 || obb.halfSize.z <= 0) return;
			const kutu = bb.clone().applyMatrix4(m.matrixWorld);
			parcalar.push({m, obb, kutu, renk: renkAl(m), veri, montaj: montajKoku(m)});
		});
		const carpisma: unknown[] = [];
		const kameraIcinde: unknown[] = [];
		const ara = new THREE.Box3();
		for (let i = 0; i < parcalar.length; i++) {
			if (parcalar[i].kutu.containsPoint(camera.position)) kameraIcinde.push({r: parcalar[i].renk});
			for (let j = i + 1; j < parcalar.length; j++) {
				const a = parcalar[i];
				const b = parcalar[j];
				// Yalnız açıkça doğrulanmış bileşen köklerinin kendi bağlantıları serbesttir;
				// sıradan Three/React grupları artık otomatik olarak atlanmaz.
				if (a.montaj && a.montaj === b.montaj) continue;
				if (izinliKesisim(a, b)) continue;
				if (!a.kutu.intersectsBox(b.kutu)) continue;
				if (!a.obb.intersectsOBB(b.obb)) continue;
				if (govdeAyrik(a, b)) continue;
				ara.copy(a.kutu).intersect(b.kutu);
				const d = ara.getSize(new THREE.Vector3());
				const derin = Math.min(d.x, d.y, d.z);
				if (derin < 0.01) continue;
				const ca = a.kutu.getCenter(new THREE.Vector3());
				const cb = b.kutu.getCenter(new THREE.Vector3());
				const sa = a.kutu.getSize(new THREE.Vector3());
				const sb = b.kutu.getSize(new THREE.Vector3());
				carpisma.push({
					derin: yuvarla(derin),
					a: {r: a.renk, sinif: a.veri.sinif, c: [yuvarla(ca.x), yuvarla(ca.y), yuvarla(ca.z)], s: [yuvarla(sa.x), yuvarla(sa.y), yuvarla(sa.z)]},
					b: {r: b.renk, sinif: b.veri.sinif, c: [yuvarla(cb.x), yuvarla(cb.y), yuvarla(cb.z)], s: [yuvarla(sb.x), yuvarla(sb.y), yuvarla(sb.z)]},
				});
			}
		}
		// eslint-disable-next-line no-console
		console.log('DENETIM3D ' + JSON.stringify({frame, surum, parca: parcalar.length, carpisma: carpisma.slice(0, 60), toplam: carpisma.length, kameraIcinde}));
	});
	return null;
};

export type CapaGorunurlukSonucu = Record<string, {gorunur: boolean; kadrajda: boolean; ortulu: boolean; onde?: number; orten?: string}>;

/** Kameradan 3B çapaya ışın atar. İlk opak yüz çapadan önceyse çapa örtülüdür. */
export const CapaGorunurlukDenetci: React.FC<{capalar: Record<string, [number, number, number]>; onSonuc: (sonuc: CapaGorunurlukSonucu) => void}> = ({capalar, onSonuc}) => {
	const scene = useThree((s) => s.scene);
	const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	const frame = useCurrentFrame();
	const surum = useDenetimSurumu();
	// biome-ignore lint/correctness/useExhaustiveDependencies: surum sahneye geometri girince yeniden ölçtürür
	useLayoutEffect(() => {
		scene.updateMatrixWorld(true);
		camera.updateMatrixWorld(true);
		const meshler: THREE.Mesh[] = [];
		scene.traverse((o) => {
			const m = o as THREE.Mesh;
			if (!m.isMesh || !m.visible || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
			const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
			if (!mat || (mat.transparent && (mat as THREE.MeshBasicMaterial).opacity < 0.6) || mat.depthWrite === false) return;
			meshler.push(m);
		});
		const ray = new THREE.Raycaster();
		const sonuc: CapaGorunurlukSonucu = {};
		for (const [ad, xyz] of Object.entries(capalar)) {
			const hedef = new THREE.Vector3(...xyz);
			const ndc = hedef.clone().project(camera);
			const kadrajda = ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1 && ndc.z >= -1 && ndc.z <= 1;
			const yon = hedef.clone().sub(camera.position);
			const mesafe = yon.length();
			ray.set(camera.position, yon.normalize());
			// Pay 14,5 cm: çapa çoğu kez etiketlediği nesnenin İÇİNDEDİR (boru ekseni, çatı levhası). Öndeki yüz çapaya
			// bu kadar yakınsa kılavuz çizgisi zaten o nesneyi gösterir. 5,5 cm iken boru etiketleri (yarıçap 9–14 cm)
			// "örtülü" sayılıp gizleniyordu (kit turu 2026-11-18: tesisatKesit'te Stack / Vent end / Outside stack).
			// 15 cm'lik bir duvarın arkasındaki çapa yine örtülüdür.
			const PAY = 0.145;
			ray.far = Math.max(0, mesafe - PAY);
			const ilk = ray.intersectObjects(meshler, false)[0];
			const ortulu = !!ilk && ilk.distance < mesafe - PAY;
			// onde: örten yüz çapanın kaç metre önünde; orten: o yüzün rengi (ön kontrol raporunda teşhis için)
			sonuc[ad] = {kadrajda, ortulu, gorunur: kadrajda && !ortulu, ...(ortulu ? {onde: yuvarla(mesafe - ilk.distance), orten: renkAl(ilk.object as THREE.Mesh)} : {})};
		}
		onSonuc(sonuc);
		if (denetimAcik()) console.log('DENETIMCAPA ' + JSON.stringify(Object.entries(sonuc).map(([ad, d]) => ({ad, ...d, frame}))));
	}, [camera, capalar, frame, onSonuc, scene, surum]);
	return null;
};

/** 2B: etiket kutuları + kılavuzlar (KenarEtiketleri çağırır). */
export const etiketDenetimi = (kayit: {metin: string; x0: number; y0: number; x1: number; y1: number; kilavuz: number[]; op: number; hamOp?: number; capaKadrajda?: boolean; capaId?: string}[]) => {
	if (!denetimAcik()) return;
	// eslint-disable-next-line no-console
	console.log('DENETIM2D ' + JSON.stringify(kayit.filter((k) => k.op > 0.5 || (k.hamOp ?? 0) > 0.5)));
};
