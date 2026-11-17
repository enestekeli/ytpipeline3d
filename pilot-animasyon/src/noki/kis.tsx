/**
 * Kış parçaları (2026-11-17, çatı arası menfezleri videosu): ısıtılmayan küçük bahçe kulübesi.
 * Kar örtüsü / buz sırtı / sarkıt seçenekleri EskiEv (beşik) ve KesitEv ile aynı mantık (parcalar.tsx → KAR, BUZ, Sarkitlar).
 * Ölçek gerçek: 3,0 × 2,4 m taban, 2,15 m duvar — evin yanında küçük durur (kulübe yerine iki katlı ev çiziliyordu).
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {BUZ, KAR, Kenarli, Kutu, Pencere, Sarkitlar, tekrarliDoku} from './parcalar';

type V3 = [number, number, number];

export const KULUBE = {w: 3.0, d: 2.4, H: 2.15, o: 0.25, egim: 0.45};

/** Küçük ahşap bahçe kulübesi; beşik çatı, mahya x ekseninde, ön yüz +z. */
export const Kulube: React.FC<{k: V3; don?: number; kar?: boolean; buz?: boolean}> = ({k, don = 0, kar = false, buz = false}) => {
	const {w, d, H, o, egim} = KULUBE;
	const yuk = (d / 2) * Math.tan(egim);
	const ucgen = useMemo(() => {
		const s = new THREE.Shape();
		s.moveTo(-d / 2, 0);
		s.lineTo(d / 2, 0);
		s.lineTo(0, yuk);
		s.closePath();
		const g = new THREE.ExtrudeGeometry(s, {depth: w, bevelEnabled: false});
		g.translate(0, 0, -w / 2);
		g.rotateY(Math.PI / 2);
		return g;
	}, [w, d, yuk]);
	const kaplama = tekrarliDoku('eskiSiding', w / 1.2, H / 1.2);
	const yarim = d / 2 + o;
	const uz = yarim / Math.cos(egim);
	const yc = yuk - (yarim / 2) * Math.tan(egim) + 0.06;
	const alin = '#7d5a37';
	return (
		<group position={k} rotation={[0, don, 0]} userData={{denetim: {montaj: true}}}>
			<Kutu b={[w + 0.08, 0.12, d + 0.08]} renk="#d8d5cf" cizgi={0.4} />
			<Kutu b={[w, H - 0.12, d]} k={[0, 0.12, 0]} renk="#d6b48a" map={kaplama} cizgi={0.4} />
			{/* kapı + küçük pencere (ön yüz) */}
			<Kutu b={[0.85, 1.7, 0.05]} k={[0.55, 0.12, d / 2 + 0.025]} renk="#8c6a45" cizgi={0.5} golgeAt={false} />
			<Pencere eski w={0.55} h={0.4} k={[-0.75, 1.15, d / 2]} />
			<group position={[0, H, 0]}>
				<Kenarli geo={ucgen} renk="#d6b48a" map={kaplama} cizgi={0.4} esik={30} />
				{[1, -1].map((s) => (
					<group key={s} position={[0, yc, (s * yarim) / 2]} rotation={[s * egim, 0, 0]}>
						<Kutu b={[w + 0.5, 0.1, uz]} k={[0, -0.05, 0]} renk="#9a948c" cizgi={0.45} />
						{/* alın tahtası panelin ucunun hemen dışında (panelin içine girmez) */}
						<Kutu b={[w + 0.46, 0.14, 0.05]} k={[0, -0.13, s * (uz / 2 + 0.027)]} renk={alin} cizgi={0.45} />
						{/* kar ve buz yan yana (iç içe değil), kendi montajları: geometri denetimi tarar */}
						{kar ? (() => {
							const a = -uz / 2 + 0.12;
							const b = uz / 2 - 0.03 - (buz ? 0.36 : 0);
							return <Kutu b={[w + 0.42, 0.11, b - a]} k={[0, 0.051, (s * (a + b)) / 2]} renk={KAR} cizgi={0.3} denetim={{montaj: true, sinif: 'kar'}} />;
						})() : null}
						{buz ? <Kutu b={[w + 0.38, 0.2, 0.36 - 0.004]} k={[0, 0.051, s * (uz / 2 - 0.03 - 0.18)]} renk={BUZ} cizgi={0.35} denetim={{montaj: true, sinif: 'kar'}} /> : null}
					</group>
				))}
				{buz
					? [1, -1].map((s) => {
							// alın tahtasının dış alt köşesi (en alçak noktası)
							const L = uz / 2 + 0.052;
							const y = yc - 0.13 * Math.cos(egim) - L * Math.sin(egim);
							const z = s * (yarim + 0.052 * Math.cos(egim) - 0.13 * Math.sin(egim));
							return (
								<group key={s} userData={{denetim: {montaj: true, sinif: 'kar'}}}>
									<Sarkitlar a={[-(w + 0.3) / 2, y - 0.008, z]} b={[(w + 0.3) / 2, y - 0.008, z]} boy={0.4} tohum={s > 0 ? 13 : 17} />
								</group>
							);
						})
					: null}
			</group>
		</group>
	);
};
