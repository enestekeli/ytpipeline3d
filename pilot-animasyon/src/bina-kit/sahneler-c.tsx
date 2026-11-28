/**
 * Bina kiti — sahne tipleri C (kütüphane 1. paket, REFERANS-KATALOG.md):
 * icMekan (E1 iç mekân + manken), akis (D1 parçacık akışı), belge (C1 belge sahnesi),
 * abKiyas (B8 yan yana kıyas), oranCubugu (B1), grafikLevha (B3), zamanRayi (B4), sayac (B5).
 * Işık ortamı (A1 gece/akşam) tüm sahnelerde plan alanı `ortam` ile.
 *
 * Çakışma kuralları (bina-3d-sistemi): zemin/komşu yüzeyle eş düzlem yok (≥1 cm), nesneler birbirine girmez,
 * 2D yazılar altyazı bandına (y ≥ 822) inmez.
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {KESIT, KesitEv} from '../noki/kesit';
import {Kulube} from '../noki/kis';
import {EskiEv, type EvPencereleri, GunesEv, Kutu, KutuEv, Manken, Mobilya, Pencere, RanchEv} from '../noki/parcalar';
import {Delta, RevizyonBulutu} from './pafta';
import type {SahneBilesen} from './sahneler-a';
import {KenarEtiketleri} from './sahneler-d';
import {Etiket, Kimlik, KirmiziDaire, MONO, PAFTA, RENK, Sahne3D, Sayi, type V3, ara, useYazi, yumusat} from './temel';

type EvTip = 'kutu' | 'egimli' | 'kirma' | 'besik' | 'teras' | 'kulube' | 'ranch';
/** teras: üç dar beşik çatılı ev duvar duvara (İngiliz "terrace" sırası) — tek müstakil ev bitişik nizamı anlatmıyordu. */
const TerasSira: React.FC<{k: V3}> = ({k}) => (
	<group position={k} userData={{denetim: {montaj: true, kapsayan: true}}}>
		{[-1, 0, 1].map((s) => (
			<group key={s} position={[s * 2.97, 0, 0]} scale={[0.45, 1, 1]}>
				<EskiEv k={[0, 0, 0]} w={6.6} d={6.2} tip="beşik" />
			</group>
		))}
	</group>
);
/** kar/buz yalnız beşik çatıda ve kulübede çizilir (derleyici diğer tiplerde reddeder). */
const Ev: React.FC<{tip: EvTip; k: V3; kar?: boolean; buz?: boolean; baca?: boolean; pvc?: boolean; metalBoru?: boolean; kutuBaca?: boolean; tuglaOn?: boolean; tuglaTum?: boolean; don?: number; pencereler?: EvPencereleri; saydam?: number}> = ({tip, k, kar, buz, baca, pvc, metalBoru, kutuBaca, tuglaOn, tuglaTum, don, pencereler, saydam}) =>
	tip === 'ranch' ? <RanchEv k={k} /> : tip === 'kulube' ? <Kulube k={k} kar={kar} buz={buz} /> : tip === 'teras' ? <TerasSira k={k} /> : tip === 'kutu' ? <KutuEv k={k} w={5.4} d={6.0} h={5.8} /> : tip === 'egimli' ? <GunesEv k={k} w={5.4} d={6.0} hAlt={5.4} hUst={7.1} /> : <EskiEv k={k} w={6.6} d={6.2} tip={tip === 'besik' ? 'beşik' : 'kirma'} kar={kar} buz={buz} baca={baca} pvc={pvc} metalBoru={metalBoru} kutuBaca={kutuBaca} tuglaOn={tuglaOn} tuglaTum={tuglaTum} don={don} pencereler={pencereler} saydam={saydam} />;
const EV_YUK: Record<EvTip, number> = {kutu: 6.1, egimli: 7.2, kirma: 7.6, besik: 7.6, teras: 7.6, kulube: 3.0, ranch: 4.5};

/** Vurgu işareti: pafta kimliğinde revizyon bulutu + delta, değilse kırmızı daire. */
const Isaret: React.FC<{x: number; y: number; r: number; u: number; n: number}> = ({x, y, r, u, n}) =>
	React.useContext(Kimlik) === 'pafta' ? (
		<>
			<RevizyonBulutu x={x} y={y} r={r} u={u} />
			<Delta x={x - r * 1.12} y={y - r * 1.12} n={n} op={ara(u, [0.6, 1], [0, 1])} />
		</>
	) : (
		<KirmiziDaire x={x} y={y} r={r} u={u} />
	);

const vurguRenk = () => (React.useContext(Kimlik) === 'pafta' ? PAFTA.redline : RENK.kirmizi);

// ================================================================ E1. İÇ MEKÂN (kesik oda + mobilya + manken)
export type IcMekanP = {
	oda?: 'oturma' | 'yatak';
	/** Manken figürleri (oda koordinatı, ayak tabanı). poz: ayakta | oturan. */
	insanlar?: {k: V3; don?: number; poz?: 'ayakta' | 'oturan'; t?: number}[];
	isaretler?: {t: number; n: V3; r?: number; etiket?: string; yon?: 'sol' | 'sag' | 'ust'}[];
	pencere?: boolean;
};

const ODA = {w: 7, d: 5, h: 2.7, taban: 0.3, duvar: 0.15};

export const IcMekan: SahneBilesen<IcMekanP> = ({sn, p, kamera}) => {
	const {w, d, h, taban, duvar} = ODA;
	const oda = p.oda ?? 'oturma';
	const insanlar =
		p.insanlar ??
		(oda === 'oturma'
			? [
					// kanepe arka duvarda, yüzü kameraya: oturan figür önden görünür (arkadan bakınca bacaklar kolçağa giriyor gibiydi)
					{k: [-0.8, taban, -1.55] as V3, don: 0, poz: 'oturan' as const},
					// ayakta figür kameraya üç çeyrek döner (tam profilde tek kollu, tek bacaklı görünüyordu)
					// pencerenin önünden çekildi: başı pencere işaretiyle (revizyon bulutu) üst üste biniyordu
					{k: [2.7, taban, 0.9] as V3, don: 0.3, poz: 'ayakta' as const},
				]
			: [{k: [1.6, taban, 1.2] as V3, don: -Math.PI * 0.75, poz: 'ayakta' as const}]);
	// katalogdaki 'pencere' çapası oturma odasının penceresidir (x 1,6); yatak odasında pencere x 0,6'da (bulut pencerenin kenarına, dolaba biniyordu)
	const yer = (n: V3): V3 => (oda === 'yatak' && n[0] === 1.6 && n[2] === -2.35 ? [0.6, n[1], n[2]] : n);
	const etkinCapalar = Object.fromEntries((p.isaretler ?? []).flatMap((m, i) => m.etiket && yumusat(ara(sn, [m.t, m.t + 0.6], [0, 1])) > 0.5 ? [[`isaret-${i}`, yer(m.n)]] : [])) as Record<string, V3>;
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [6.8, 4.9, 8.4], h: [-0.6, 1.0, -0.6]},
				{t: 14, p: [6.2, 4.6, 7.6], h: [-0.6, 1.0, -0.6]},
			]}
			golgeAlan={10}
			isik={[8, 12, 9]}
			capalar={etkinCapalar}
			ust={(an, izd, capaGorunurluk) =>
				(p.isaretler ?? []).map((m, i) => {
					const s = izd(yer(m.n));
					const u = yumusat(ara(sn, [m.t, m.t + 0.6], [0, 1]));
					const r = m.r ?? 44;
					// yazı sığdığı tarafa: sağ yarıdaki pencerenin etiketi sağa yazılınca kadrajdan taşıyordu
					const gerek = (m.etiket?.length ?? 0) * 28 * 0.55 + 24 + 90 + 50 + r;
					const yon = m.yon ?? (s.x + gerek > 1880 ? 'sol' : s.x - gerek < 40 ? 'sag' : s.x > 960 ? 'sag' : 'sol');
					return (
						<React.Fragment key={i}>
							<Isaret x={s.x} y={s.y} r={r} u={u} n={i + 1} />
							{m.etiket ? <Etiket x={s.x + (yon === 'sag' ? r : yon === 'sol' ? -r : 0)} y={s.y - (yon === 'ust' ? r : 0)} metin={m.etiket} op={u} yon={yon} uzak={90} boy={28} kutu capaId={`isaret-${i}`} capaGorunur={capaGorunurluk[`isaret-${i}`]?.gorunur} /> : null}
						</React.Fragment>
					);
				})
			}
		>
			{/* döşeme tablası (üstü 0,3 m'de; zeminle eş düzlem yok) + arka ve sol duvar */}
			<Kutu b={[w, taban, d]} renk="#dcd6cb" cizgi={0.45} />
			<Kutu b={[w, h, duvar]} k={[0, taban, -d / 2 + duvar / 2]} renk="#efebe3" cizgi={0.4} />
			<Kutu b={[duvar, h, d - duvar]} k={[-w / 2 + duvar / 2, taban, duvar / 2]} renk="#ebe6dd" cizgi={0.4} />
			{/* çerçeve camın kenarını tutar (iç içe, tasarım gereği): pencere tek doğrulanmış montaj */}
			{p.pencere !== false ? (
				<group userData={{denetim: {montaj: true, sinif: 'yapi'}}}>
					<Pencere w={1.6} h={1.1} k={[oda === 'oturma' ? 1.6 : 0.6, taban + 1.0, -d / 2 + duvar]} />
				</group>
			) : null}
			{oda === 'oturma' ? (
				<>
					{/* halı oturan figürün ayaklarının önünde başlar (z ≥ −0,8): ayaklar halıya 1 cm gömülüyordu */}
					<Mobilya tip="hali" k={[-1.0, taban, 0.12]} />
					<Mobilya tip="kanepe" k={[-0.8, taban, -1.5]} don={0} />
					<Mobilya tip="tv" k={[-3.0, taban, 0.6]} don={Math.PI / 2} />
					<Mobilya tip="lamba" k={[-2.8, taban, -1.8]} />
				</>
			) : (
				<>
					{/* halı yatağın önünde (z ≥ −0,15) ve ayakta figürün solunda (x ≤ 1,3) biter: ikisine de 1 cm giriyordu */}
					<Mobilya tip="hali" k={[0.0, taban, 0.75]} />
					<Mobilya tip="yatak" k={[-1.4, taban, -1.2]} />
					<Mobilya tip="dolap" k={[2.6, taban, -1.95]} />
					<Mobilya tip="lamba" k={[-2.9, taban, -2.0]} />
				</>
			)}
			{insanlar.map((m, i) => (sn >= (m.t ?? 0) ? <Manken key={i} k={m.k} don={m.don} poz={m.poz} /> : null))}
		</Sahne3D>
	);
};

// ================================================================ D1. PARÇACIK AKIŞI (boru / yol boyunca su, ısı, hava)
// hava: camgöbeği (eskiden #9a978f gri: gri çatı ve kâğıt zeminde seçilmiyordu, izleyici "hava oku yok" dedi)
const AKIS_RENK = {su: '#3f7fd1', isi: '#d9493a', hava: '#1fa3bf'};

/** Bir eğri boyunca akan noktalar — R3F ağacında (instanced güncelleme burada). */
export const Parcaciklar: React.FC<{sn: number; yol: V3[]; tur?: keyof typeof AKIS_RENK; adet?: number; hiz?: number; r?: number; op?: number}> = ({
	sn,
	yol,
	tur = 'su',
	adet = 40,
	hiz = 1.2,
	r = 0.06,
	op = 1,
}) => {
	const ref = useRef<THREE.InstancedMesh>(null);
	const anahtar = JSON.stringify(yol);
	const egri = useMemo(() => new THREE.CatmullRomCurve3(yol.map((v) => new THREE.Vector3(...v)), false, 'catmullrom', 0.05), [anahtar]);
	const uz = useMemo(() => egri.getLength(), [egri]);
	useLayoutEffect(() => {
		const m = ref.current;
		if (!m) return;
		const o = new THREE.Object3D();
		for (let i = 0; i < adet; i++) {
			const u = (((i / adet + (sn * hiz) / uz) % 1) + 1) % 1;
			o.position.copy(egri.getPointAt(u));
			o.scale.setScalar(op);
			o.updateMatrix();
			m.setMatrixAt(i, o.matrix);
		}
		m.instanceMatrix.needsUpdate = true;
	}, [sn, egri, uz, adet, hiz, op]);
	return (
		<instancedMesh ref={ref} args={[undefined, undefined, adet]}>
			<sphereGeometry args={[r, 10, 8]} />
			<meshBasicMaterial color={AKIS_RENK[tur]} toneMapped={false} />
		</instancedMesh>
	);
};

/** Saydam boru (içindeki akış görünsün). */
const Boru: React.FC<{yol: V3[]; r?: number}> = ({yol, r = 0.11}) => {
	const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(yol.map((v) => new THREE.Vector3(...v)), false, 'catmullrom', 0.05), 64, r, 12, false), [JSON.stringify(yol), r]);
	return (
		<mesh geometry={geo}>
			<meshStandardMaterial color="#d8dde4" transparent opacity={0.35} depthWrite={false} roughness={0.4} />
		</mesh>
	);
};

export type AkisP = {
	/** kesitte kazan + tuğla baca kanalı (su ısıtıcıyla) / kazan + yan duvardan PVC borular */
	baca?: boolean;
	pvc?: boolean;
	metalBoru?: boolean;
	somine?: boolean;
	/** baca ile: t'de fırın değişir (eski fırın bacadan kopar, yenisi PVC ile duvardan çıkar; bacada su ısıtıcı kalır). */
	degisim?: {t: number};
	/** Akış yolları (sahne koordinatı). boru: saydam boru çiz. t: başlama, bitis: sönme saniyesi. */
	yollar: {noktalar: V3[]; tur?: 'su' | 'isi' | 'hava'; boru?: boolean; t?: number; bitis?: number; adet?: number; hiz?: number; etiket?: string}[];
	/** Arka plan: kesit ev (varsayılan) ya da yok. */
	kesit?: boolean;
	/** Kesit evin çatısında kar örtüsü / saçakta buz sırtı + sarkıtlar. */
	kar?: boolean;
	buz?: boolean;
};

export const Akis: SahneBilesen<AkisP> = ({sn, p, kamera}) => {
	const yolSonu = (y: AkisP['yollar'][number]) => (y.bitis === undefined ? 1 : 1 - ara(sn, [y.bitis, y.bitis + 0.6], [0, 1]));
	const etkinCapalar = Object.fromEntries(p.yollar.flatMap((y, i) => y.etiket && ara(sn, [(y.t ?? 0) + 0.6, (y.t ?? 0) + 1.1], [0, 1]) * yolSonu(y) > 0.5 ?[[`yol-${i}`, y.noktalar[Math.floor(y.noktalar.length / 2)]]] : [])) as Record<string, V3>;
	return (
	<Sahne3D
		sn={sn}
		kamera={kamera ?? [
			// çatı sırtı (~7,7 m) ve temel kadrajda; iki yanda etiket sütunu payı
			{t: 0, p: [2.5, 6.2, 24], h: [0.2, 3.7, -1.5]},
			{t: 14, p: [2.0, 6.0, 22.5], h: [0.2, 3.7, -1.5]},
		]}
		golgeAlan={12}
		capalar={etkinCapalar}
		ust={(an, izd, capaGorunurluk) => {
			const kose = [-KESIT.W / 2 - 0.8, KESIT.W / 2 + 0.8].flatMap((x) => [0, KESIT.ust + KESIT.W * KESIT.egim * 0.5 + 0.3].flatMap((y) => [-KESIT.D, 0.3].map((z) => izd([x, y, z]))));
			const kutu = {x0: Math.min(...kose.map((q) => q.x)), x1: Math.max(...kose.map((q) => q.x)), y0: Math.min(...kose.map((q) => q.y)), y1: Math.max(...kose.map((q) => q.y))};
			const girdi = p.yollar.flatMap((y, i) => {
				if (!y.etiket) return [];
				const s = izd(y.noktalar[Math.floor(y.noktalar.length / 2)]);
				return [{ax: s.x, ay: s.y, metin: y.etiket, op: ara(sn, [(y.t ?? 0) + 0.6, (y.t ?? 0) + 1.1], [0, 1]) * yolSonu(y), capaId: `yol-${i}`, capaGorunur: capaGorunurluk[`yol-${i}`]?.gorunur}];
			});
			return girdi.length ? <KenarEtiketleri kutu={kutu} etiketler={girdi} /> : null;
		}}
	>
		{p.kesit !== false ? <KesitEv k={[0, 0, 0]} sacak={0.6} kar={p.kar} buz={p.buz} baca={p.baca} pvc={p.pvc} metalBoru={p.metalBoru} somine={p.somine} degisim={p.degisim ? yumusat(ara(sn, [p.degisim.t, p.degisim.t + 1.6], [0, 1])) : undefined} /> : null}
		{p.yollar.map((y, i) => {
			const op = ara(sn, [y.t ?? 0, (y.t ?? 0) + 0.5], [0, 1]) * yolSonu(y);
			return (
				<React.Fragment key={i}>
					{y.boru && (y.bitis === undefined || sn < y.bitis + 0.6) ? <Boru yol={y.noktalar} /> : null}
					{op > 0 ? <Parcaciklar sn={sn - (y.t ?? 0)} yol={y.noktalar} tur={y.tur} adet={y.adet} hiz={y.hiz} op={op} /> : null}
				</React.Fragment>
			);
		})}
	</Sahne3D>
);};

// ================================================================ C1. BELGE SAHNESİ (masada kâğıt, kamera satıra yaklaşır, kırmızı alt çizgi)
export type BelgeP = {yil: string; baslik: string; alinti: string; kaynak?: string; t?: number; satir?: number};

const BELGE = {w: 2.1, d: 2.97, px: 840, py: 1188};

export const Belge: SahneBilesen<BelgeP> = ({sn, p, kamera}) => {
	const satir = p.satir ?? 9;
	const satirY = 300 + satir * 58; // alıntı satırının kanvas y'si (taban çizgisi)
	const alintiGen = React.useRef(p.alinti.length * 12.6);
	const doku = useMemo(() => {
		const c = document.createElement('canvas');
		c.width = BELGE.px;
		c.height = BELGE.py;
		const g = c.getContext('2d')!;
		g.fillStyle = '#fbf8f1';
		g.fillRect(0, 0, c.width, c.height);
		g.fillStyle = '#2d2b27';
		g.font = 'bold 64px "Times New Roman", serif';
		g.fillText(p.yil, 70, 130);
		const sigdir = (metin: string, boy: number, kalin: string) => {
			let b = boy;
			g.font = `${kalin}${b}px "Times New Roman", serif`;
			while (b > 18 && g.measureText(metin).width > BELGE.px - 140) {
				b -= 1;
				g.font = `${kalin}${b}px "Times New Roman", serif`;
			}
			return b;
		};
		sigdir(p.baslik, 34, 'bold ');
		g.fillText(p.baslik, 70, 200);
		g.fillRect(70, 226, 700, 3);
		// yer tutucu satırlar kaynak yazısının (y 1130) üstünde biter
		for (let i = 0; i < 14; i++) {
			const y = 300 + i * 58;
			if (p.kaynak && y > 1060) break;
			if (i === satir) {
				g.fillStyle = '#1f1d1a';
				sigdir(p.alinti, 30, '');
				alintiGen.current = g.measureText(p.alinti).width;
				g.fillText(p.alinti, 70, y);
			} else {
				g.fillStyle = '#c9c3b6';
				const uz = 520 + ((i * 97) % 180);
				g.fillRect(70, y - 16, uz, 12);
			}
		}
		if (p.kaynak) {
			g.fillStyle = '#6d685e';
			sigdir(p.kaynak, 24, 'italic ');
			g.fillText(p.kaynak, 70, 1130);
		}
		const t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		t.anisotropy = 8;
		return t;
	}, [p.yil, p.baslik, p.alinti, p.kaynak, satir]);
	// kâğıt koordinatı → sahne (kâğıt masada, üst kenar −z'de)
	const kz = (py: number) => -BELGE.d / 2 + (py / BELGE.py) * BELGE.d;
	const kx = (px: number) => -BELGE.w / 2 + (px / BELGE.px) * BELGE.w;
	const t = p.t ?? 2.2;
	const satirZ = kz(satirY);
	const renk = vurguRenk();
	return (
		<Sahne3D
			sn={sn}
			zemin={false}
			kamera={kamera ?? [
				// açılış: sayfanın tamamı (başlık dahil) kadrajda
				{t: 0, p: [0.8, 4.3, 2.9], h: [0, 0.12, -0.15], fov: 34},
				{t: t, p: [0.55, 2.3, satirZ + 1.7], h: [-0.05, 0.12, satirZ], fov: 30},
				{t: t + 8, p: [0.45, 2.15, satirZ + 1.55], h: [-0.05, 0.12, satirZ], fov: 30},
			]}
			golgeAlan={4}
			isik={[3, 8, 4]}
			arka="#e9e4d8"
			ust={(an, izd) => {
				const a = izd([kx(66), 0.126, satirZ + 0.012]);
				const b = izd([kx(70 + alintiGen.current + 4), 0.126, satirZ + 0.012]);
				const u = ara(sn, [t + 0.3, t + 1.2], [0, 1]);
				// kamera satıra yaklaşınca sayfa başı (yıl, yayın) kadrajdan çıkar: sol üstte künye kalır
				const kunyeOp = ara(sn, [Math.max(0.2, t - 0.6), Math.max(0.6, t)], [0, 1]);
				return (
					<>
						<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
							<line x1={a.x} y1={a.y} x2={a.x + (b.x - a.x) * u} y2={a.y + (b.y - a.y) * u} stroke={renk} strokeWidth={5} strokeLinecap="round" opacity={u > 0 ? 0.9 : 0} />
						</svg>
						<div style={{position: 'absolute', left: 120, top: 120, opacity: kunyeOp, fontFamily: '"Times New Roman", serif', color: '#2d2b27', background: 'rgba(251,248,241,0.94)', padding: '10px 22px', borderLeft: `6px solid ${renk}`}}>
							<div style={{fontSize: 46, fontWeight: 700, lineHeight: '52px'}}>{p.yil}</div>
							<div style={{fontSize: 32, fontWeight: 700, lineHeight: '40px'}}>{p.baslik}</div>
						</div>
					</>
				);
			}}
		>
			{/* masa (ahşap) + kâğıt: kâğıt masanın 4 mm üstünde, eş düzlem yok */}
			<Kutu b={[7, 0.12, 4.6]} k={[0, 0, 0]} renk="#b98d5e" cizgi={0.25} />
			<Kutu b={[BELGE.w, 0.004, BELGE.d]} k={[0, 0.124, 0]} renk="#ffffff" map={doku} cizgi={0.2} />
			<Kutu b={[BELGE.w, 0.004, BELGE.d]} k={[1.5, 0.12, -0.35]} don={[0, 0.25, 0]} renk="#f4f0e6" cizgi={0.2} />
		</Sahne3D>
	);
};

// ================================================================ B8. A/B YAN YANA KIYAS
export type AbKiyasP = {
	/** kar: çatıda kar örtüsü; buz: saçakta buz sırtı + sarkıtlar (besik ve kulube). */
	sol: {ev: EvTip; baslik: string; deger?: string; t?: number; kar?: boolean; buz?: boolean; baca?: boolean; pvc?: boolean; metalBoru?: boolean; kutuBaca?: boolean; tuglaOn?: boolean; tuglaTum?: boolean; pencereler?: EvPencereleri; sonra?: {t: number; pencereler: EvPencereleri}; hayalet?: boolean};
	sag: {ev: EvTip; baslik: string; deger?: string; t?: number; kar?: boolean; buz?: boolean; baca?: boolean; pvc?: boolean; metalBoru?: boolean; kutuBaca?: boolean; tuglaOn?: boolean; tuglaTum?: boolean; pencereler?: EvPencereleri; sonra?: {t: number; pencereler: EvPencereleri}; hayalet?: boolean};
	/** Değerlerin belirme saniyesi. */
	tDeger?: number;
	/** Hangi tarafın değeri vurgu renginde (kırmızı) yazılır; varsayılan sag. Sorunlu taraf solda ise "sol". */
	vurgu?: 'sol' | 'sag' | 'yok';
	/** true: evler yükselme animasyonu olmadan hazır gelir (aynı ev+kulübe yeniden göründüğünde her seferinde boş arsadan kurulmasın). */
	hazir?: boolean;
	/** true: evler 35° döner, ön cepheyle birlikte sağ yan duvar da görünür (yalnız önde tuğla / her yanda tuğla farkı). */
	yan?: boolean;
	/** B evinin çevresinde pusula harfleri (N, E, S, W): her yöne eşit cam dağıtan referans ikiz için. */
	pusula?: {t: number};
};

export const AbKiyas: SahneBilesen<AbKiyasP> = ({sn, p, kamera}) => {
	const X = 6.8;
	const tablaH = 0.3;
	const taraflar = [
		{...p.sol, x: -X},
		{...p.sag, x: X},
	];
	const yazi = useYazi();
	const renk = vurguRenk();
	return (
		<Sahne3D
			sn={sn}
			// B geç geliyorsa kamera önce A'ya oturur, B belirirken ikisini birden alır (yarım kadraj boş kalmaz)
			kamera={kamera ?? ((p.sag.t ?? 0) > 1.5
				? [
						{t: 0, p: [-X * 0.62, 10.5, 30], h: [-X * 0.62, 2.4, 0]},
						{t: Math.max(0.5, (p.sag.t ?? 0) - 0.2), p: [-X * 0.6, 10.3, 29], h: [-X * 0.6, 2.4, 0]},
						{t: (p.sag.t ?? 0) + 1.4, p: [0, 13, 40], h: [0, 2.2, 0]},
						{t: (p.sag.t ?? 0) + 14, p: [0, 12.5, 37.5], h: [0, 2.2, 0]},
					]
				: [
						{t: 0, p: [0, 13, 40], h: [0, 2.2, 0]},
						{t: 14, p: [0, 12.5, 38], h: [0, 2.2, 0]},
					])}
			golgeAlan={22}
			ust={(an, izd) => {
				// iki başlık aynı satırda (perspektifte biri yukarı kaçmasın), antet şeridinin ve üst kenarın altında
				const hamY = Math.min(...taraflar.map((s) => izd([s.x, EV_YUK[s.ev] + tablaH + 1.0, 0]).y));
				const baslikY = Math.max(150, hamY);
				// kamera tek eve yakınken başlık 150 px'e sıkışıp çatının üstüne biniyordu: sıkışacağı yerde söner
				const baslikGor = ara(hamY, [70, 140], [0, 1]);
				const pop = p.pusula ? ara(sn, [p.pusula.t, p.pusula.t + 0.5], [0, 1]) : 0;
				const pusula = p.pusula ? ([['N', [X, tablaH, -4.4]], ['S', [X, tablaH, 4.4]], ['E', [X + 4.6, tablaH, 0]], ['W', [X - 4.6, tablaH, 0]]] as [string, V3][]).map(([h, n]) => {
					const q = izd(n);
					return <div key={'p' + h} style={{position: 'absolute', left: q.x - 24, top: q.y - 24, width: 48, height: 48, lineHeight: '48px', textAlign: 'center', borderRadius: 24, background: 'rgba(250,249,246,.92)', border: `2px solid ${PAFTA.grafit}`, fontFamily: MONO, fontSize: 26, fontWeight: 700, color: PAFTA.grafit, opacity: pop}}>{h}</div>;
				}) : null;
				return <>{pusula}{taraflar.map((s, i) => {
					// bacalı evde başlık sağa kayar: baca evin sol çeyreğinden yükselir, başlığın "A" harfine biniyordu
					const ham = izd([s.x, EV_YUK[s.ev] + tablaH + 1.0, 0]);
					const ust = {...ham, x: ham.x + (s.baca ? 90 : 0), y: baslikY};
					const alt = izd([s.x, 0, 4.8]);
					const op = ara(sn, [(s.t ?? 0) + 0.3, (s.t ?? 0) + 0.8], [0, 1]);
					const dop = ara(sn, [p.tDeger ?? 2, (p.tDeger ?? 2) + 0.5], [0, 1]);
					return (
						<React.Fragment key={i}>
							<div style={{position: 'absolute', left: ust.x - 300, width: 600, top: ust.y - 50, textAlign: 'center', fontFamily: yazi, fontWeight: 600, fontSize: 40, color: PAFTA.grafit, opacity: op * baslikGor}}>
								<span style={{fontFamily: MONO, fontSize: 30, color: renk, marginRight: 14}}>{i === 0 ? 'A' : 'B'}</span>
								{s.baslik}
							</div>
							{s.deger ? <Sayi x={alt.x} y={alt.y + 44} deger={s.deger} op={dop} boy={48} renk={i === ({sol: 0, sag: 1, yok: -1} as const)[p.vurgu ?? 'sag'] ? renk : PAFTA.grafit} /> : null}
						</React.Fragment>
					);
				})}</>;
			}}
		>
			{taraflar.map((s, i) => {
				const u = p.hazir ? 1 : yumusat(ara(sn, [s.t ?? 0, (s.t ?? 0) + 0.8], [0, 1]));
				// tabla evle birlikte gelir (boş tabla beklemez)
				const tu = p.hazir ? 1 : yumusat(ara(sn, [(s.t ?? 0) - 0.4, s.t ?? 0], [0, 1]));
				return (
					<group key={i}>
						{/* kaide zemin yerine geçer: evin yerin altında kalan tabanı (3–17 cm) kaideye gömülüdür, sokaktaki zemin gibi */}
						{tu > 0.01 ? <Kutu b={[9.4, tablaH * tu, 9.0]} k={[s.x, 0, 0]} renk="#e2ddd2" cizgi={0.4} denetim={{sinif: 'zemin', icineGirebilir: ['ev']}} /> : null}
						{u > 0.01 ? (
							<group position={[0, (1 - u) * -0.001, 0]} scale={[1, Math.max(0.001, u), 1]}>
								<group userData={{denetim: {sinif: 'ev'}}}>
									<Ev tip={s.ev} k={[s.x, tablaH, 0]} kar={s.kar} buz={s.buz} baca={s.baca} pvc={s.pvc} metalBoru={s.metalBoru} kutuBaca={s.kutuBaca} tuglaOn={s.tuglaOn} tuglaTum={s.tuglaTum} don={p.yan ? -0.6 : undefined} pencereler={s.sonra && sn >= s.sonra.t ? s.sonra.pencereler : s.pencereler} saydam={s.hayalet ? 0.45 : undefined} />
								</group>
							</group>
						) : null}
					</group>
				);
			})}
		</Sahne3D>
	);
};

// ================================================================ B1. ORAN ÇUBUĞU (3D sahnenin önünde parçalı yatay çubuk)
export type OranCubuguP = {
	ev?: EvTip;
	baslik?: string;
	parcalar: {ad: string; oran: number; renk?: string; t: number}[];
	/** İlk durumun etiketi (ör. "2017"); çubuğun sağ üstünde. */
	yil?: string;
	/** Zamanlı ikinci durum: aynı parçalar (aynı sırada) yeni paylara akar, etiket yil'e döner. */
	sonra?: {t: number; yil?: string; parcalar: {oran: number}[]};
};

export const OranCubugu: SahneBilesen<OranCubuguP> = ({sn, p, kamera}) => {
	const yazi = useYazi();
	const x0 = 300;
	const W = 1320;
	const y = 752;
	const H = 50;
	// sonra: paylar [t, t+1.2] içinde yeni değerlere akar (toplam hep 100'e ölçeklenir)
	const u2 = p.sonra ? yumusat(ara(sn, [p.sonra.t, p.sonra.t + 1.2], [0, 1])) : 0;
	let acc = 0;
	const kutu = p.parcalar.map((q, i) => {
		const bas = acc;
		const hedef = p.sonra?.parcalar[i]?.oran ?? q.oran;
		const oran = q.oran + (hedef - q.oran) * u2;
		acc += oran;
		return {...q, oran, bas};
	});
	const toplam = Math.max(1, acc);
	const yilOp1 = p.yil ? 1 - u2 : 0;
	const yilOp2 = p.sonra?.yil ? u2 : 0;
	const varsayilan = [vurguRenk(), '#c9a46c', '#9aa6b4', '#cfc8bb'];
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [9, 6.5, 24], h: [-2.5, 1.2, -2.5]},
				{t: 14, p: [8.5, 6.3, 23], h: [-2.5, 1.2, -2.5]},
			]}
			golgeAlan={14}
			ust={() => (
				<>
					{p.baslik ? <div style={{position: 'absolute', left: x0, top: y - 140, fontFamily: yazi, fontSize: 32, fontWeight: 600, color: PAFTA.grafit}}>{p.baslik}</div> : null}
					{p.yil ? <div style={{position: 'absolute', left: x0 + W - 200, width: 200, textAlign: 'right', top: y - 140, fontFamily: MONO, fontSize: 34, fontWeight: 600, color: PAFTA.grafit, opacity: yilOp1 * ara(sn, [0.2, 0.7], [0, 1])}}>{p.yil}</div> : null}
					{p.sonra?.yil ? <div style={{position: 'absolute', left: x0 + W - 200, width: 200, textAlign: 'right', top: y - 140, fontFamily: MONO, fontSize: 34, fontWeight: 600, color: vurguRenk(), opacity: yilOp2}}>{p.sonra.yil}</div> : null}
					<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
						<rect x={x0} y={y} width={W} height={H} fill="rgba(242,238,227,0.92)" stroke={PAFTA.grafit} strokeWidth={1.5} />
						{kutu.map((q, i) => {
							const u = yumusat(ara(sn, [q.t, q.t + 0.7], [0, 1]));
							const xs = x0 + (q.bas / toplam) * W;
							const w = (q.oran / toplam) * W * u;
							return <rect key={i} x={xs} y={y} width={w} height={H} fill={q.renk ?? varsayilan[i % varsayilan.length]} opacity={0.9} />;
						})}
					</svg>
					{kutu.map((q, i) => {
						const op = ara(sn, [q.t + 0.4, q.t + 0.8], [0, 1]);
						const xs = x0 + (q.bas / toplam) * W;
						return (
							<div key={i} style={{position: 'absolute', left: xs + 8, top: y - 72, fontFamily: yazi, color: PAFTA.grafit, opacity: op, whiteSpace: 'nowrap'}}>
								<div style={{fontSize: 26, fontWeight: 600}}>{q.ad}</div>
								<div style={{fontFamily: MONO, fontSize: 22, color: PAFTA.grafitAcik}}>{Math.round((q.oran / toplam) * 100)}%</div>
							</div>
						);
					})}
				</>
			)}
		>
			<Ev tip={p.ev ?? 'kutu'} k={[3.5, 0, -4.5]} />
		</Sahne3D>
	);
};

// ================================================================ B3. GRAFİK LEVHASI (sahnede ayakta duran levhada çizilen grafik)
type GrafikSeri = {ad: string; degerler: number[]; renk?: string; t: number; sure?: number};
export type GrafikLevhaP = {
	baslik: string;
	xler: string[];
	/** Tek seri (sayılı). seriler verilirse kullanılmaz. */
	degerler?: number[];
	/** 1–3 adlı çizgi serisi; her biri kendi zamanında [t, t+sure] çizilir, adı çizginin ucunda. */
	seriler?: GrafikSeri[];
	/** Nitel grafik: eksen sayısı, değer ve birim yazılmaz; yalnız göreli eğilim (anlatım sayı vermediğinde). */
	nitel?: boolean;
	/** Aynı levhada ikinci panel: t anında başlık ve seriler bunlarla değişir (ör. büyük metro → küçük metro). */
	ikinci?: {t: number; baslik: string; seriler: GrafikSeri[]};
	ymax?: number;
	birim?: string;
	tur?: 'cizgi' | 'cubuk';
	/** Vurgulanan nokta indisi (kırmızı). */
	vurgu?: number;
	t0?: number;
	sure?: number;
	/** Her değerin kendi zamanı (anlatım sayıyı söylerken o çubuk/nokta çizilir); verilirse t0/sure yerine. */
	tler?: number[];
	/** Eşik çizgisi: değerde yatay kesikli kırmızı çizgi ve yanında yazı (ör. küf sınırı %70). */
	esik?: {deger: number; etiket?: string; t: number};
};

const LEVHA = {w: 6, h: 3.6, px: 1200, py: 720};

export const GrafikLevha: SahneBilesen<GrafikLevhaP> = ({sn, p: p0, kamera}) => {
	// seriler kullanılan levhada tek seri yok: eski yol boş diziyle güvenli
	const p = useMemo(() => ({...p0, degerler: p0.degerler ?? []}), [p0]);
	const kanvas = useMemo(() => {
		const c = document.createElement('canvas');
		c.width = LEVHA.px;
		c.height = LEVHA.py;
		const t = new THREE.CanvasTexture(c);
		t.colorSpace = THREE.SRGBColorSpace;
		t.anisotropy = 8;
		return {c, t};
	}, []);
	const t0 = p.t0 ?? 0.8;
	const u = ara(sn, [t0, t0 + (p.sure ?? 3)], [0, 1]);
	// değer başına zaman: k[i] = o değerin çizilme ilerlemesi (0..1)
	const tler = p.tler && p.tler.length === p.degerler.length ? p.tler : null;
	const kler = tler ? tler.map((t) => yumusat(ara(sn, [t, t + 0.8], [0, 1]))) : null;
	const esikOp = p.esik ? ara(sn, [p.esik.t, p.esik.t + 0.5], [0, 1]) : 0;
	// seriler: ikinci panel zamanı geldiyse onun başlığı ve serileri çizilir
	const panel = p.ikinci && sn >= p.ikinci.t ? p.ikinci : null;
	const seriler = panel ? panel.seriler : p.seriler;
	const baslik = panel ? panel.baslik : p.baslik;
	const seriK = (seriler ?? []).map((s) => yumusat(ara(sn, [s.t, s.t + (s.sure ?? 2.5)], [0, 1])));
	const anahtar = `${u.toFixed(3)}|${kler ? kler.map((k) => k.toFixed(3)).join(',') : ''}|${esikOp.toFixed(3)}|${panel ? 2 : 1}|${seriK.map((k) => k.toFixed(3)).join(',')}`;
	const renk = vurguRenk();
	useLayoutEffect(() => {
		const g = kanvas.c.getContext('2d')!;
		const {px, py} = LEVHA;
		g.fillStyle = '#fbfaf6';
		g.fillRect(0, 0, px, py);
		g.fillStyle = '#2f2e2a';
		g.font = '600 44px Arial, sans-serif';
		g.fillText(baslik, 60, 80);
		const ox = 120;
		const oy = 620;
		const gw = 1000;
		const gh = 440;
		g.strokeStyle = '#2f2e2a';
		g.lineWidth = 3;
		g.beginPath();
		g.moveTo(ox, oy - gh);
		g.lineTo(ox, oy);
		g.lineTo(ox + gw, oy);
		g.stroke();
		// ölçek iki panelin bütün serilerinden: panel değişince eksen oynamaz
		const tumDeger = p.seriler ? [...p.seriler, ...(p.ikinci?.seriler ?? [])].flatMap((s) => s.degerler) : (p.degerler ?? []);
		const ymax = p.ymax ?? Math.max(...tumDeger) * 1.15;
		const n = p.xler.length;
		const pay = (p.tur ?? 'cizgi') === 'cubuk' ? 110 : 30;
		const xAt = (i: number) => ox + (n === 1 ? gw / 2 : (i / (n - 1)) * (gw - 2 * pay) + pay);
		const yAt = (v: number) => oy - (v / ymax) * gh;
		g.fillStyle = '#6c685f';
		g.font = '30px Arial, sans-serif';
		p.xler.forEach((x, i) => {
			g.fillText(x, xAt(i) - g.measureText(x).width / 2, oy + 44);
		});
		// yüzde birimi değerlerin içinde yazılı: eksen başına ayrıca yazılmaz (ilk değerin üstüne biniyordu)
		if (!p.nitel && p.birim && p.birim !== '%' && p.birim !== '$') g.fillText(p.birim, ox - 10, oy - gh - 20);
		let son = u * (n - 1);
		if (kler) {
			son = kler[0] > 0 ? 0 : -1;
			for (let i = 1; i < n; i++) if (kler[i] > 0) son = i - 1 + kler[i];
		}
		// çubukta i. çubuğun boyu: tler varsa kendi zamanı, yoksa sıra ile
		const cubukK = (i: number) => (kler ? kler[i] : Math.max(0, Math.min(1, son - i + 1)));
		// para: "$197,554" (binlik ayraçlı, işaret başta); büyük sayılar binlik ayraçla
		// ondalık hane değerlerin kendisinden: 0.30 ve 0.060 gibi küçük değerler 0.1'e yuvarlanmaz (aynı grafikte aynı hane)
		const ond = Math.min(3, Math.max(1, ...(p.degerler ?? []).map((d: number) => (Number.isInteger(d) ? 0 : (String(d).split('.')[1] ?? '').length))));
		const sayi = (v: number) => (Number.isInteger(v) ? (Math.abs(v) >= 10000 ? v.toLocaleString('en-US') : String(v)) : v.toFixed(ond));
		const deger = (v: number) => `${p.birim === '$' ? '$' : ''}${sayi(v)}${p.birim === '%' ? '%' : ''}`;
		if (seriler) {
			// adlı seriler: her çizgi kendi zamanında soldan sağa çizilir; ad, çizginin ulaştığı uçta
			const varsayilan = [renk, '#4d4a44', '#7f9bb3'];
			const adlar: {yazi: string; c: string; x: number; y: number; w: number}[] = [];
			seriler.forEach((s, j) => {
				const k = seriK[j];
				if (k <= 0) return;
				const m = s.degerler.length;
				const xS = (i: number) => ox + (m === 1 ? gw / 2 : (i / (m - 1)) * (gw - 2 * pay) + pay);
				const son = k * (m - 1);
				const i0 = Math.min(m - 1, Math.floor(son));
				const f = son - i0;
				const uX = i0 < m - 1 ? xS(i0) + (xS(i0 + 1) - xS(i0)) * f : xS(m - 1);
				const uY = yAt(i0 < m - 1 ? s.degerler[i0] + (s.degerler[i0 + 1] - s.degerler[i0]) * f : s.degerler[m - 1]);
				const c = s.renk ?? varsayilan[j % varsayilan.length];
				g.strokeStyle = c;
				g.lineWidth = 7;
				g.lineJoin = 'round';
				g.beginPath();
				g.moveTo(xS(0), yAt(s.degerler[0]));
				for (let i = 1; i <= i0; i++) g.lineTo(xS(i), yAt(s.degerler[i]));
				g.lineTo(uX, uY);
				g.stroke();
				g.fillStyle = c;
				g.beginPath();
				g.arc(uX, uY, 10, 0, Math.PI * 2);
				g.fill();
				// ad çizginin ucunda (sağ kenara taşarsa sola alınır), sayısal ise değer de
				g.font = '600 34px Arial, sans-serif';
				const yazi = s.ad + (!p.nitel && k > 0.98 ? '  ' + deger(s.degerler[m - 1]) : '');
				const w = g.measureText(yazi).width;
				const tx = Math.min(uX + 18, px - 30 - w);
				adlar.push({yazi, c, x: tx, y: uY + (tx < uX + 18 ? -22 : 11), w});
			});
			// yakın biten serilerin adları üst üste binmesin: yukarıdan aşağı en az 46 px aralık
			adlar.sort((a, b) => a.y - b.y);
			for (let i = 1; i < adlar.length; i++) if (adlar[i].y - adlar[i - 1].y < 46) adlar[i].y = adlar[i - 1].y + 46;
			for (const a of adlar) {
				g.font = '600 34px Arial, sans-serif';
				g.fillStyle = '#fbfaf6';
				g.fillRect(a.x - 6, a.y - 32, a.w + 12, 42);
				g.fillStyle = a.c;
				g.fillText(a.yazi, a.x, a.y);
			}
			kanvas.t.needsUpdate = true;
			return;
		}
		// eşik çizgisi (değerlerin arkasında; değer yazıları zeminli, çizgi onları kesmez)
		if (p.esik && esikOp > 0) {
			const y = yAt(p.esik.deger);
			g.save();
			g.globalAlpha = esikOp;
			g.strokeStyle = '#c8372d';
			g.lineWidth = 4;
			g.setLineDash([22, 14]);
			g.beginPath();
			g.moveTo(ox, y);
			g.lineTo(ox + gw, y);
			g.stroke();
			g.setLineDash([]);
			// yazı başlık satırının sağında, kesikli çizgi örneğiyle (çubuk değerlerine binmesin)
			if (p.esik.etiket) {
				g.font = '600 30px Arial, sans-serif';
				const m = p.esik.etiket;
				const w = g.measureText(m).width;
				const xs = px - 60 - w;
				g.fillStyle = '#c8372d';
				g.fillText(m, xs, 130);
				g.setLineDash([16, 10]);
				g.beginPath();
				g.moveTo(xs - 80, 120);
				g.lineTo(xs - 14, 120);
				g.stroke();
				g.setLineDash([]);
			}
			g.restore();
		}
		if ((p.tur ?? 'cizgi') === 'cubuk') {
			p.degerler.forEach((v, i) => {
				const k = cubukK(i);
				if (k <= 0) return;
				const bw = Math.min(110, (gw / n) * 0.6);
				g.fillStyle = i === p.vurgu ? renk : '#b9b2a5';
				g.fillRect(xAt(i) - bw / 2, yAt(v * k), bw, oy - yAt(v * k));
				// değer çubuğun üstünde (anlatım sayıyı söylerken grafikte de okunsun); nitel grafikte sayı yok
				if (k > 0.98 && !p.nitel) {
					const m = deger(v);
					g.font = '600 36px Arial, sans-serif';
					const mw = g.measureText(m).width;
					if (p.esik) {
						g.fillStyle = '#fbfaf6';
						g.fillRect(xAt(i) - mw / 2 - 6, yAt(v) - 50, mw + 12, 42);
					}
					g.fillStyle = i === p.vurgu ? renk : '#2f2e2a';
					g.fillText(m, xAt(i) - mw / 2, yAt(v) - 16);
				}
			});
		} else {
			g.strokeStyle = '#4d4a44';
			g.lineWidth = 6;
			g.beginPath();
			for (let i = 0; i <= Math.floor(son) && i < n; i++) {
				if (i === 0) g.moveTo(xAt(0), yAt(p.degerler[0]));
				else g.lineTo(xAt(i), yAt(p.degerler[i]));
			}
			const i0 = Math.floor(son);
			if (i0 < n - 1) {
				const f = son - i0;
				g.lineTo(xAt(i0) + (xAt(i0 + 1) - xAt(i0)) * f, yAt(p.degerler[i0] + (p.degerler[i0 + 1] - p.degerler[i0]) * f));
			}
			g.stroke();
			p.degerler.forEach((v, i) => {
				if (i > son + 0.001 || (kler && kler[i] <= 0)) return;
				g.fillStyle = i === p.vurgu ? renk : '#4d4a44';
				g.beginPath();
				g.arc(xAt(i), yAt(v), i === p.vurgu ? 14 : 9, 0, Math.PI * 2);
				g.fill();
				if (n <= 7 && !p.nitel) {
					const m = deger(v);
					g.font = '600 32px Arial, sans-serif';
					g.fillText(m, xAt(i) - g.measureText(m).width / 2, yAt(v) - 26);
				}
			});
		}
		kanvas.t.needsUpdate = true;
	}, [anahtar, kanvas, p, renk]);
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [3.2, 2.9, 10.5], h: [0, 2.35, 0]},
				{t: 14, p: [2.6, 2.7, 9.2], h: [0, 2.35, 0]},
			]}
			golgeAlan={8}
			isik={[5, 10, 9]}
		>
			{/* ayaklar zeminde, levha ayakların üstünde (0,6 m), kenarlar ayrı kutu değil — eş düzlem yok */}
			<Kutu b={[0.14, 0.62, 0.3]} k={[-2.2, 0, 0]} renk="#cfc9bd" cizgi={0.35} />
			<Kutu b={[0.14, 0.62, 0.3]} k={[2.2, 0, 0]} renk="#cfc9bd" cizgi={0.35} />
			<Kutu b={[LEVHA.w, LEVHA.h, 0.1]} k={[0, 0.62, 0]} renk="#ffffff" map={kanvas.t} cizgi={0.4} />
		</Sahne3D>
	);
};

// ================================================================ B4. ZAMAN RAYI (yıl çentikli ahşap ray + olay işaretleri + dönem bantları)
export type ZamanRayiP = {
	bas: number;
	son: number;
	adim?: number;
	olaylar: {yil: number; t: number; etiket: string; yukseklik?: number}[];
	bantlar?: {bas: number; son: number; t: number; etiket?: string; renk?: string}[];
};
/** Örtüşen dönem bantlarını satırlara dağıtır (ilk bant satır 0; yılları bir önceki satırdakiyle kesişen alt satıra). */
const bantSatirlari = (bantlar: {bas: number; son: number}[]) => {
	const satirSon: number[] = [];
	return bantlar.map((b) => {
		let r = satirSon.findIndex((son) => son <= b.bas);
		if (r < 0) {
			r = satirSon.length;
			satirSon.push(b.son);
		} else satirSon[r] = b.son;
		return r;
	});
};

export const ZamanRayi: SahneBilesen<ZamanRayiP> = ({sn, p, kamera}) => {
	const bantSatir = bantSatirlari(p.bantlar ?? []);
	const bantSatirSayisi = Math.max(1, ...bantSatir.map((r) => r + 1));
	const L = 16;
	const xYil = (y: number) => -L / 2 + ((y - p.bas) / (p.son - p.bas)) * L;
	const adim = p.adim ?? 10;
	const yillar: number[] = [];
	// uç yıllara ve olay yıllarına çok yakın ara çentik yazısı atlanır ("20202025", "18991900" iç içe geçiyordu)
	const pay = Math.max(3, adim * 0.3);
	for (let y = Math.ceil(p.bas / adim) * adim; y <= p.son; y += adim) if (Math.abs(y - p.bas) >= pay && Math.abs(y - p.son) >= pay && p.olaylar.every((o) => Math.abs(y - o.yil) >= pay || y === o.yil)) yillar.push(y);
	yillar.unshift(p.bas);
	yillar.push(p.son);
	const yazi = useYazi();
	const renk = vurguRenk();
	const bantRenk = (b: {renk?: string}, i: number) => b.renk ?? (i % 2 ? '#2f6f8f' : renk);
	const etkinCapalar = Object.fromEntries(p.olaylar.flatMap((o, i) => ara(sn, [o.t + 0.4, o.t + 0.8], [0, 1]) > 0.5 ? [[`olay-${i}`, [xYil(o.yil), 0.18 + (o.yukseklik ?? 1.0), 0.12] as V3]] : [])) as Record<string, V3>;
	return (
		<Sahne3D
			sn={sn}
			kamera={kamera ?? [
				{t: 0, p: [0, 9.5, 22], h: [0, 1.4, 0]},
				{t: 14, p: [0.4, 9.2, 21], h: [0, 1.4, 0]},
			]}
			golgeAlan={14}
			capalar={etkinCapalar}
			ust={(an, izd, capaGorunurluk) => (
				<>
					{yillar.map((y) => {
						const s = izd([xYil(y), 0, 1.35]);
						return (
							<div key={y} style={{position: 'absolute', left: s.x - 60, width: 120, top: s.y, textAlign: 'center', fontFamily: MONO, fontSize: 24, color: PAFTA.grafit}}>
								{y}
							</div>
						);
					})}
					{p.olaylar.map((o, i) => {
						const h = o.yukseklik ?? 1.0;
						const s = izd([xYil(o.yil), 0.18 + h, 0.12]);
						return <Etiket key={i} x={s.x} y={s.y} metin={`${o.yil} · ${o.etiket}`} op={ara(sn, [o.t + 0.4, o.t + 0.8], [0, 1])} yon="ust" uzak={46 + (i % 2) * 52} boy={28} kutu capaId={`olay-${i}`} capaGorunur={capaGorunurluk[`olay-${i}`]?.gorunur} />;
					})}
					{(p.bantlar ?? []).map((b, i) => {
						if (!b.etiket) return null;
						const s = izd([(xYil(b.bas) + xYil(b.son)) / 2, 0, 2.3 + bantSatirSayisi * 0.42]);
						return (
							<div key={i} style={{position: 'absolute', left: s.x - 200, width: 400, top: s.y - 8 + (bantSatirSayisi > 1 ? bantSatir[i] * 34 : (i % 2) * 34), textAlign: 'center', fontFamily: yazi, fontSize: 26, fontWeight: 600, color: bantRenk(b, i), opacity: ara(sn, [b.t + 0.5, b.t + 0.9], [0, 1])}}>
								{b.etiket}
							</div>
						);
					})}
				</>
			)}
		>
			{/* ray (zemin üstünde, alt yüz görünmez), çentikler rayın üstünde */}
			<Kutu b={[L + 0.6, 0.18, 0.5]} k={[0, 0, 0]} renk="#c79a66" cizgi={0.35} />
			{yillar.map((y) => (
				<Kutu key={y} b={[0.05, 0.05, 0.5]} k={[xYil(y), 0.18, 0]} renk="#7a5a36" cizgi={0.2} golgeAt={false} />
			))}
			{/* dönem bantları: rayın önünde ayrı şerit (zeminden 1 cm yukarıda) — çentiklerle kesişmez; yılları örtüşen bant bir alt satıra iner */}
			{(p.bantlar ?? []).map((b, i) => {
				const u = yumusat(ara(sn, [b.t, b.t + 0.7], [0, 1]));
				const x0 = xYil(b.bas);
				const w = (xYil(b.son) - x0) * u;
				// bitişik bantlar arasında 6 cm boşluk, sırayla iki renk (tek şerit gibi okunmasın)
				return w > 0.07 ? <Kutu key={i} b={[w - 0.06, 0.03, 0.34]} k={[x0 + w / 2, 0.01, 0.62 + bantSatir[i] * 0.42]} renk={bantRenk(b, i)} cizgi={0} golgeAt={false} /> : null;
			})}
			{p.olaylar.map((o, i) => {
				const u = yumusat(ara(sn, [o.t, o.t + 0.5], [0, 1]));
				const h = (o.yukseklik ?? 1.0) * u;
				return h > 0.01 ? <Kutu key={i} b={[0.2, h, 0.2]} k={[xYil(o.yil), 0.23, 0]} renk={renk} cizgi={0.3} /> : null;
			})}
		</Sahne3D>
	);
};

// ================================================================ B5. SAYAÇ / KADRAN (dolan kırmızı dilim + değer)
export type SayacP = {kadranlar: {deger: number; max: number; birim: string; etiket: string; t: number}[]};
/** Sayaç değeri: 10.000 ve üstü binlik ayraçlı; para birimi ($) sayının başında. */
const sayacSayi = (v: number, hedef: number, birim: string) => {
	const ond = Number.isInteger(hedef) ? 0 : Math.min(2, (String(hedef).split('.')[1] ?? '').length);
	const s = Math.abs(hedef) >= 1000 ? v.toLocaleString('en-US', {minimumFractionDigits: ond, maximumFractionDigits: ond}) : v.toFixed(ond);
	return birim === '$' ? '$' + s : s;
};

export const Sayac: SahneBilesen<SayacP> = ({sn, sure, p}) => {
	const yazi = useYazi();
	const pafta = React.useContext(Kimlik) === 'pafta';
	const renk = vurguRenk();
	const n = p.kadranlar.length;
	const R = n > 1 ? 190 : 210;
	const cy = 420;
	// aynı birimli kadranlar ortak ölçek kullanır (eğri karşılaştırma olmasın)
	const olcek = (b: string) => Math.max(...p.kadranlar.filter((q) => q.birim === b).map((q) => Math.max(q.max, q.deger)));
	const ondalik = (d: number) => Math.min(2, (String(d).split('.')[1] ?? '').length);
	// sayarken ekrandaki değer 1 iken birim tekil ("1 cases" değil "1 case"; "inches" → "inch")
	const tekil = (birim: string, deger: string) => {
		if (Number(deger) !== 1 || birim.length < 3 || !/s$/i.test(birim) || /ss$/i.test(birim)) return birim;
		return /(ch|sh|x)es$/i.test(birim) ? birim.slice(0, -2) : birim.slice(0, -1);
	};
	return (
		<div style={{position: 'absolute', inset: 0, background: pafta ? PAFTA.kagit : '#f2f0ec', transform: `scale(${1 + 0.04 * Math.min(1, sn / Math.max(1, sure))})`, transformOrigin: '50% 45%'}}>
			{p.kadranlar.map((k, i) => {
				const cx = 960 + (i - (n - 1) / 2) * 620;
				const u = yumusat(ara(sn, [k.t, k.t + 2.2], [0, 1]));
				const v = k.deger * u;
				const a = (v / olcek(k.birim)) * Math.PI * 2;
				const x = cx + Math.sin(a) * R;
				const y = cy - Math.cos(a) * R;
				const buyuk = a > Math.PI ? 1 : 0;
				// tam tur (değer = ölçek) yayı sıfıra çöker: o durumda dilim yerine tam daire
				const tam = v / olcek(k.birim) >= 0.9995;
				const dilim = u > 0.001 && !tam ? `M ${cx} ${cy} L ${cx} ${cy - R} A ${R} ${R} 0 ${buyuk} 1 ${x} ${y} Z` : '';
				// kadranlar ilk saniyede belirir (boş), dolum k.t'de başlar
				const op = ara(sn, [0.1, 0.7], [0, 1]);
				return (
					<React.Fragment key={i}>
						<svg width={1920} height={1080} style={{position: 'absolute', inset: 0, opacity: op}}>
							<circle cx={cx} cy={cy} r={R} fill="#fbfaf6" stroke={PAFTA.grafit} strokeWidth={3} />
							{Array.from({length: 12}, (_, j) => {
								const b = (j / 12) * Math.PI * 2;
								return <line key={j} x1={cx + Math.sin(b) * (R - 16)} y1={cy - Math.cos(b) * (R - 16)} x2={cx + Math.sin(b) * R} y2={cy - Math.cos(b) * R} stroke={PAFTA.grafit} strokeWidth={2} />;
							})}
							{dilim ? <path d={dilim} fill={renk} opacity={0.78} /> : null}
							{tam ? <circle cx={cx} cy={cy} r={R - 1.5} fill={renk} opacity={0.78} /> : null}
							<line x1={cx} y1={cy} x2={x} y2={y} stroke={PAFTA.grafit} strokeWidth={4} strokeLinecap="round" />
							<circle cx={cx} cy={cy} r={9} fill={PAFTA.grafit} />
						</svg>
						<div style={{position: 'absolute', left: cx - 300, width: 600, top: cy + R + 26, textAlign: 'center', opacity: op, whiteSpace: 'nowrap'}}>
							{/* dolum başlamadan değer yazılmaz ("0 in" okunuyordu): yerine soluk tire */}
							<span style={{fontFamily: MONO, fontSize: 64, fontWeight: 500, color: sn < k.t ? '#b9b3a6' : i === n - 1 && n > 1 ? renk : PAFTA.grafit}}>{sn < k.t ? '' : sayacSayi(v, k.deger, k.birim)}</span>
							{/* değer gelmeden birim de yazılmaz ("— in" boş yer tutucu gibi okunuyordu) */}
							<span style={{fontFamily: yazi, fontSize: 32, marginLeft: 10, color: PAFTA.grafit, opacity: sn < k.t ? 0 : 1}}>{k.birim === '$' ? '' : tekil(k.birim, v.toFixed(ondalik(k.deger)))}</span>
							<div style={{fontFamily: yazi, fontSize: 34, fontWeight: 500, color: PAFTA.grafit, marginTop: 2}}>{k.etiket}</div>
						</div>
					</React.Fragment>
				);
			})}
		</div>
	);
};

// kesit ölçüleri dışa (akış yollarını planlarken)
export const KESIT_OLCU = KESIT;
