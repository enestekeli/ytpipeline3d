/**
 * Bina kiti — detayPafta (2026-11-17): GENEL 2B detay paftası. Bir mekanizmanın içi (düğme, kaçak akım
 * rölesi, sifon…) yeni sahne tipi yazmadan plan JSON'undan ilkellerle çizilir.
 *
 * İlkeller (p.ogeler, listedeki sırayla; sonraki üstte): tarama, kutu, halka, vida, toprak, kablo, kontak,
 * akis, olcu, yazi. Konumlar pafta ızgarasında: x 0..100, y 0..56.25 (1 birim = 19.2 px, y aşağı).
 * Zamanlı olaylar: t (belirir), bitis (söner), vurgu (kırmızıya döner), kaydir (öteye gider, geri gelir),
 * kontak ac/kapa, akis dur/seyrel (akış bağlı olduğu kontak açılınca kendiliğinden durur), halka don.
 * Etiketler kenar etiketi düzeniyle (KenarEtiketleri), hedef "id" ya da "id.capa".
 * Geometri ve denetim detay/geometri.mjs'te (derleyici de aynısını kullanır).
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {etiketDenetimi} from './denetim';
import {okParcalari, 
	AKIS_R,
	BIRIM,
	DIS_BOY,
	DOLGULAR,
	type DetayOge,
	GECIS,
	KALINLIK,
	type N2,
	OLCU_BOY,
	RENKLER,
	type RenkAdi,
	STILLER,
	type StilAdi,
	TOPRAK_G,
	VIDA_G,
	akisYolu,
	hedefCoz,
	icerikKutusu,
	kutuYazisi,
	olcuGeo,
	yaziKutusu,
	yaziOlcu,
	yazilar,
	yolNoktasi,
	yolUzunluk,
} from './detay/geometri.mjs';

/** kutu / tarama: boyut olayında anlık g × h (boyut.sure sn, varsayılan 1,6, içinde doğrusal). */
const boyutAl = (o: DetayOge, sn: number): [number, number] => {
	if (!o.boyut) return [o.g!, o.h!];
	const u = yumusat(ara(sn, [o.boyut.t, o.boyut.t + (o.boyut.sure ?? 1.6)], [0, 1]));
	return [o.g! + (o.boyut.g - o.g!) * u, o.h! + (o.boyut.h - o.h!) * u];
};
import {Delta} from './pafta';
import type {SahneBilesen} from './sahneler-a';
import {type DisEtiketGirdi, KenarEtiketleri} from './sahneler-d';
import {MONO, PAFTA, TEKNIK, ara, useKavramRengi, yumusat} from './temel';

export type DetayEtiket = {t: number; n: string; metin: string; bitis?: number; delta?: number; yon?: 'sol' | 'sag' | 'ust' | 'alt'};
export type DetayPaftaP = {baslik?: string; ogeler?: DetayOge[]; etiketler?: DetayEtiket[]};

const B = BIRIM;
const KESIK = '16 10';

/** Kontağın kapalılığı 0..1 (1 = kapalı, akım geçer). */
export const kontakKapali = (o: DetayOge, sn: number) => {
	let v = o.acik ? 0 : 1;
	const olay = [
		...(o.ac !== undefined ? [{t: o.ac, v: 0}] : []),
		...(o.kapa !== undefined ? [{t: o.kapa, v: 1}] : []),
	].sort((a, b) => a.t - b.t);
	for (const e of olay) v += (e.v - v) * yumusat(ara(sn, [e.t, e.t + GECIS.kontak], [0, 1]));
	return v;
};

export const DetayPafta: SahneBilesen<DetayPaftaP> = ({sn, sure, p}) => {
	const hataRenk = useKavramRengi('hata', PAFTA.redline);
	const suRenk = useKavramRengi('su', RENKLER.su);
	const ogeler = (p.ogeler ?? []).filter(Boolean);
	const olc = 1 + 0.02 * ara(sn, [0, Math.max(1, sure)], [0, 1]);
	const cizU = yumusat(ara(sn, [0.05, 0.9], [0, 1]));
	const renk = (ad: RenkAdi | undefined, yoksa: RenkAdi) => {
		const r = ad ?? yoksa;
		return r === 'hata' ? hataRenk : r === 'su' ? suRenk : RENKLER[r];
	};
	const dolgu = (o: DetayOge, yoksa: keyof typeof DOLGULAR = 'yok') => (o.dolgu === 'su' ? suRenk + '33' : DOLGULAR[o.dolgu ?? yoksa]);
	// sahnenin ilk yarım saniyesinde gelen öğe ilk karede yarı görünür başlar: kesme geçişinde 2–4 karelik boş kâğıt
	// flaş gibi okunuyordu (2026-11-20)
	const giris = (o: {t?: number}) => {
		const u = o.t === undefined ? cizU : yumusat(ara(sn, [o.t, o.t + GECIS.belir], [0, 1]));
		return o.t === undefined || o.t <= 0.5 ? 0.55 + 0.45 * u : u;
	};
	const op = (o: {t?: number; bitis?: number}) => giris(o) * (o.bitis === undefined ? 1 : ara(sn, [o.bitis, o.bitis + GECIS.son], [1, 0]));
	const vurgulu = (o: DetayOge) => !!o.vurgu && sn >= o.vurgu.t && (o.vurgu.bitis === undefined || sn < o.vurgu.bitis);
	const kayma = (o: DetayOge): N2 => {
		if (!o.kaydir) return [0, 0];
		const k = o.kaydir;
		const u = yumusat(ara(sn, [k.t, k.t + GECIS.kaydir], [0, 1]) * (k.bitis === undefined ? 1 : ara(sn, [k.bitis, k.bitis + GECIS.geriKaydir], [1, 0])));
		return [(k.dx ?? 0) * u * B, (k.dy ?? 0) * u * B];
	};
	const kontaklar = new Map(ogeler.filter((o) => o.tur === 'kontak' && o.id).map((o) => [o.id!, o]));
	const yaziStil = (stil: StilAdi, boy: number, renkAd?: RenkAdi): React.CSSProperties => {
		const s = STILLER[stil];
		return {fontFamily: s.font === 'mono' ? MONO : TEKNIK, fontWeight: s.kalin, fontSize: boy, letterSpacing: s.ls, lineHeight: `${boy * 1.25}px`, color: renk(renkAd, s.renk), whiteSpace: 'nowrap'};
	};

	const ciz = (o: DetayOge, i: number): React.ReactNode => {
		const g = op(o);
		if (g <= 0.001) return null;
		const vr = vurgulu(o);
		const [dx, dy] = kayma(o);
		const tasi = dx || dy ? `translate(${dx} ${dy})` : undefined;
		switch (o.tur) {
			case 'tarama': {
				const aralik = (o.aralik ?? 22 / B) * B;
				const parcalar: [number, number][] = [];
				const [tg, th] = boyutAl(o, sn);
				const x0 = o.x!;
				const x1 = o.x! + tg;
				let x = x0;
				for (const [a, b] of [...(o.delikler ?? [])].map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((p, q) => p[0] - q[0])) {
					if (a > x) parcalar.push([x, Math.min(a, x1)]);
					x = Math.max(x, b);
				}
				if (x < x1) parcalar.push([x, x1]);
				const pid = `dp-tarama-${i}`;
				return (
					<g key={i} opacity={g} transform={tasi}>
						<defs>
							<pattern id={pid} width={aralik} height={aralik} patternUnits="userSpaceOnUse" patternTransform={`rotate(${o.aci ?? 45})`}>
								<line x1={0} y1={0} x2={0} y2={aralik} stroke={renk(o.renk, 'grafitAcik')} strokeWidth={2} />
							</pattern>
						</defs>
						{parcalar.map(([a, b], k) => (
							<React.Fragment key={k}>
								{o.dolgu && o.dolgu !== 'yok' ? <rect x={a * B} y={o.y! * B} width={(b - a) * B} height={th * B} fill={dolgu(o)} /> : null}
								<rect x={a * B} y={o.y! * B} width={(b - a) * B} height={th * B} fill={`url(#${pid})`} stroke={vr ? hataRenk : PAFTA.grafit} strokeWidth={KALINLIK.tarama} />
							</React.Fragment>
						))}
					</g>
				);
			}
			case 'kutu': {
				const k = o.kalinlik ?? KALINLIK.kutu;
				const [bg, bh] = boyutAl(o, sn);
				return (
					<g key={i} opacity={g} transform={tasi}>
						{o.boyut?.enAz ? <rect x={o.x! * B} y={o.y! * B} width={o.boyut.g * B} height={o.boyut.h * B} fill="none" stroke={hataRenk} strokeWidth={2.4} strokeDasharray="10 7" /> : null}
						<rect x={o.x! * B} y={o.y! * B} width={bg * B} height={bh * B} rx={(o.kose ?? 0) * B} fill={dolgu(o)} stroke={vr ? hataRenk : renk(o.renk, 'grafit')} strokeWidth={vr ? k * 1.3 : k} strokeDasharray={o.kesikli ? KESIK : undefined} />
					</g>
				);
			}
			case 'halka': {
				const k = o.kalinlik ?? KALINLIK.halka;
				const cx = o.x! * B;
				const cy = o.y! * B;
				const rx = o.rx! * B;
				const ry = (o.ry ?? o.rx!) * B;
				const don = o.don ? o.don.aci * yumusat(ara(sn, [o.don.t, o.don.t + GECIS.kontak], [0, 1])) : 0;
				const cizgi = vr ? hataRenk : renk(o.renk, 'grafit');
				return (
					<g key={i} opacity={g} transform={tasi}>
						<g transform={don ? `rotate(${don} ${cx} ${cy})` : undefined}>
							<ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={dolgu(o)} stroke={cizgi} strokeWidth={vr ? k * 1.23 : k} />
							{o.dis
								? Array.from({length: o.dis}, (_, d) => {
										const a = (d * 2 * Math.PI) / o.dis!;
										return <line key={d} x1={cx + Math.cos(a) * rx} y1={cy + Math.sin(a) * ry} x2={cx + Math.cos(a) * (rx + DIS_BOY * B)} y2={cy + Math.sin(a) * (ry + DIS_BOY * B)} stroke={cizgi} strokeWidth={4} />;
									})
								: null}
							{o.dis ? <circle cx={cx} cy={cy} r={7} fill={PAFTA.grafit} /> : null}
						</g>
					</g>
				);
			}
			case 'vida': {
				const s = (o.g ?? VIDA_G) / VIDA_G;
				const x = o.x! * B;
				const y = o.y! * B;
				return (
					<g key={i} opacity={g} transform={`${tasi ?? ''} translate(${x} ${y}) scale(${s})`}>
						<rect x={-26} y={-18} width={52} height={36} rx={5} fill={vr ? '#f1b8b0' : '#d9c27a'} stroke={PAFTA.grafit} strokeWidth={2.4} />
						<circle cx={0} cy={0} r={11} fill="#efe3b8" stroke={PAFTA.grafit} strokeWidth={2.2} />
						<line x1={-8} y1={3} x2={8} y2={-3} stroke={PAFTA.grafit} strokeWidth={2.6} />
					</g>
				);
			}
			case 'toprak': {
				const w = (o.g ?? TOPRAK_G) * B;
				const x = o.x! * B;
				const y = o.y! * B;
				return (
					<g key={i} opacity={g} transform={tasi}>
						{[0, 1, 2].map((k) => (
							<line key={k} x1={x - (w / 2) * (1 - k * 0.36)} y1={y + k * w * 0.18} x2={x + (w / 2) * (1 - k * 0.36)} y2={y + k * w * 0.18} stroke={vr ? hataRenk : PAFTA.grafit} strokeWidth={4} />
						))}
					</g>
				);
			}
			case 'kablo': {
				const yol = o.yol!.map(([x, y], k) => (k === o.yol!.length - 1 ? [x * B + dx, y * B + dy] : [x * B, y * B]));
				const k = o.kalinlik ?? KALINLIK.kablo;
				return (
					<g key={i} opacity={g}>
						<polyline points={yol.map((q) => q.join(',')).join(' ')} fill="none" stroke={vr ? hataRenk : renk(o.renk, 'grafit')} strokeWidth={k} strokeDasharray={o.kesikli ? KESIK : undefined} strokeLinejoin="round" />
					</g>
				);
			}
			case 'kontak': {
				const kap = kontakKapali(o, sn);
				const k = o.kalinlik ?? KALINLIK.kontak;
				const r = vr ? hataRenk : renk(o.renk, 'grafit');
				const [ax, ay] = [o.a![0] * B, o.a![1] * B];
				const [bx, by] = [o.b![0] * B, o.b![1] * B];
				if (o.bicim === 'kopru') {
					const kopruY = Math.min(ay, by) + 8 + (1 - kap) * (o.aralik ?? 2.4) * B;
					const ped = kap > 0.5 ? '#f2c94c' : '#c89a3c';
					return (
						<g key={i} opacity={g} transform={tasi}>
							{o.sap ? <line x1={o.sap[0] * B} y1={o.sap[1] * B} x2={(ax + bx) / 2} y2={kopruY} stroke={PAFTA.grafit} strokeWidth={5} /> : null}
							<rect x={ax - 14} y={ay - 4} width={28} height={12} rx={3} fill={ped} stroke={PAFTA.grafit} strokeWidth={1.6} />
							<rect x={bx - 14} y={by - 4} width={28} height={12} rx={3} fill={ped} stroke={PAFTA.grafit} strokeWidth={1.6} />
							<rect x={ax - 18} y={kopruY} width={bx - ax + 36} height={14} rx={4} fill={vr ? '#e3a59d' : '#c9a24a'} stroke={PAFTA.grafit} strokeWidth={2} />
						</g>
					);
				}
				return (
					<g key={i} opacity={g} transform={tasi}>
						<circle cx={ax} cy={ay} r={k} fill={r} />
						<g transform={`rotate(${-32 * (1 - kap)} ${ax} ${ay})`}>
							<line x1={ax} y1={ay} x2={bx} y2={by} stroke={r} strokeWidth={k} />
						</g>
						<circle cx={bx} cy={by} r={k} fill={r} />
					</g>
				);
			}
			case 'akis': {
				const yol = akisYolu(o, ogeler);
				if (!yol) return null;
				const L = yolUzunluk(yol);
				if (L <= 0) return null;
				const kont = o.kontak ? kontaklar.get(o.kontak) : undefined;
				const akim = (kont ? kontakKapali(kont, sn) : 1) * (o.dur === undefined ? 1 : ara(sn, [o.dur, o.dur + GECIS.dur], [1, 0]));
				const goz = g * akim;
				if (goz <= 0.01) return null;
				const adet0 = o.adet ?? 7;
				const adet = o.seyrel ? Math.round(adet0 - (adet0 - o.seyrel.adet) * yumusat(ara(sn, [o.seyrel.t, o.seyrel.t + GECIS.seyrel], [0, 1]))) : adet0;
				const hiz = (o.hiz ?? 160 / B) * (o.geri ? -1 : 1);
				const r = vr ? hataRenk : renk(o.renk, 'grafit');
				return (
					<g key={i} opacity={goz}>
						{Array.from({length: adet}, (_, k) => {
							const s = (((sn * hiz + (k * L) / adet) % L) + L) % L;
							const [x, y] = yolNoktasi(yol, s);
							return <circle key={k} cx={x * B} cy={y * B} r={AKIS_R * B} fill={r} />;
						})}
					</g>
				);
			}
			case 'ok': {
				const k = o.kalinlik ?? 4;
				const cizgi = vr ? hataRenk : renk(o.renk, 'hata');
				const u = yumusat(ara(sn, [o.t ?? 0, (o.t ?? 0) + 0.7], [0, 1]));
				return (
					<g key={i} opacity={g} transform={tasi}>
						{okParcalari(o).map(([a, b], j) => {
							const bx = a[0] + (b[0] - a[0]) * u;
							const by = a[1] + (b[1] - a[1]) * u;
							const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
							const ex = (b[0] - a[0]) / L;
							const ey = (b[1] - a[1]) / L;
							const X = bx * B;
							const Y = by * B;
							return <g key={j}>
								<line x1={a[0] * B} y1={a[1] * B} x2={X - ex * 14} y2={Y - ey * 14} stroke={cizgi} strokeWidth={k} strokeLinecap="round" />
								<path d={`M ${X} ${Y} L ${X - ex * 22 - ey * 9} ${Y - ey * 22 + ex * 9} L ${X - ex * 22 + ey * 9} ${Y - ey * 22 - ex * 9} Z`} fill={cizgi} />
							</g>;
						})}
					</g>
				);
			}
			case 'olcu': {
				const q = olcuGeo(o);
				const ok = (u: N2, v: N2) => {
					// u ucunda, v yönünden gelen ok
					const L = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
					const ex = (v[0] - u[0]) / L;
					const ey = (v[1] - u[1]) / L;
					const ux = u[0] * B;
					const uy = u[1] * B;
					return `M ${ux} ${uy} L ${ux + ex * 18 - ey * 6} ${uy + ey * 18 + ex * 6} L ${ux + ex * 18 + ey * 6} ${uy + ey * 18 - ex * 6} Z`;
				};
				return (
					<g key={i} opacity={g} transform={tasi}>
						<line x1={o.a![0] * B} y1={o.a![1] * B} x2={q.a[0] * B + q.nx * 8} y2={q.a[1] * B + q.ny * 8} stroke={PAFTA.grafitAcik} strokeWidth={1.4} />
						<line x1={o.b![0] * B} y1={o.b![1] * B} x2={q.b[0] * B + q.nx * 8} y2={q.b[1] * B + q.ny * 8} stroke={PAFTA.grafitAcik} strokeWidth={1.4} />
						<line x1={q.a[0] * B} y1={q.a[1] * B} x2={q.b[0] * B} y2={q.b[1] * B} stroke={vr ? hataRenk : PAFTA.grafit} strokeWidth={2} />
						<path d={ok(q.a, q.b)} fill={vr ? hataRenk : PAFTA.grafit} />
						<path d={ok(q.b, q.a)} fill={vr ? hataRenk : PAFTA.grafit} />
					</g>
				);
			}
			case 'alev': {
				// brülör alevi: kutunun alt kenarından titreyen dilimler (dış turuncu, iç sarı, dipte mavi)
				const x0 = o.x! * B;
				const w = o.g! * B;
				const H = o.h! * B;
				const taban = (o.y! + o.h!) * B;
				const n = Math.max(3, Math.round(o.g! / 2.2));
				const dil = (cx: number, ww: number, hh: number) => `M ${cx - ww / 2} ${taban} Q ${cx - ww / 2} ${taban - hh * 0.55} ${cx} ${taban - hh} Q ${cx + ww / 2} ${taban - hh * 0.55} ${cx + ww / 2} ${taban} Z`;
				return (
					<g key={i} opacity={g} transform={tasi}>
						{Array.from({length: n}, (_, k) => {
							const cx = x0 + ((k + 0.5) * w) / n;
							const ww = (w / n) * 1.3;
							const hh = H * (0.72 + 0.2 * Math.sin(sn * 9 + k * 1.7) + 0.08 * Math.sin(sn * 23 + k * 3.1));
							return (
								<g key={k}>
									<path d={dil(cx, ww, hh)} fill={vr ? hataRenk : '#e8762b'} opacity={0.92} />
									<path d={dil(cx, ww * 0.55, hh * 0.62)} fill="#f6c343" />
									<path d={dil(cx, ww * 0.32, hh * 0.22)} fill="#4f86c6" />
								</g>
							);
						})}
					</g>
				);
			}
			case 'termometre': {
				// termometre: dolan sütun; dusus'ta iner ve kırmızıdan maviye döner
				const tw = Math.min(o.g!, 2.2) * B;
				const cx = (o.x! + o.g! / 2) * B;
				const r = tw * 0.95;
				const ust = o.y! * B + tw / 2;
				const hazne = (o.y! + o.h!) * B - r;
				const boy = hazne - ust;
				const lv0 = o.seviye ?? 0.85;
				const u = o.dusus ? yumusat(ara(sn, [o.dusus.t, o.dusus.t + 2.2], [0, 1])) : 0;
				const lv = o.dusus ? lv0 + (o.dusus.seviye - lv0) * u : lv0;
				const karis = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((j) => Math.round(parseInt(a.slice(j, j + 2), 16) * (1 - k) + parseInt(b.slice(j, j + 2), 16) * k).toString(16).padStart(2, '0')).join('');
				const sutun = karis(hataRenk, suRenk, u);
				const tepe = hazne - boy * lv;
				return (
					<g key={i} opacity={g} transform={tasi}>
						<rect x={cx - tw / 2} y={ust - tw / 2} width={tw} height={boy + tw / 2} rx={tw / 2} fill="#fbfaf6" stroke={PAFTA.grafit} strokeWidth={3} />
						<circle cx={cx} cy={hazne} r={r} fill={sutun} stroke={PAFTA.grafit} strokeWidth={3} />
						<rect x={cx - tw * 0.22} y={tepe} width={tw * 0.44} height={hazne - tepe} fill={sutun} />
						{Array.from({length: 6}, (_, k) => {
							const yy = ust + (boy * (k + 0.5)) / 6;
							return <line key={k} x1={cx + tw / 2} y1={yy} x2={cx + tw / 2 + (k % 2 ? 8 : 14)} y2={yy} stroke={PAFTA.grafit} strokeWidth={2} />;
						})}
					</g>
				);
			}
			case 'damla': {
				// su damlaları: üst kenarda büyür, alt kenara düşer
				const x0 = o.x! * B;
				const w = o.g! * B;
				const y0 = o.y! * B;
				const H = o.h! * B;
				const n = o.adet ?? 3;
				const damla = (cx: number, cy: number, rr: number) => `M ${cx} ${cy - rr * 1.8} Q ${cx + rr * 1.1} ${cy - rr * 0.2} ${cx} ${cy + rr} Q ${cx - rr * 1.1} ${cy - rr * 0.2} ${cx} ${cy - rr * 1.8} Z`;
				return (
					<g key={i} opacity={g} transform={tasi}>
						{Array.from({length: n}, (_, k) => {
							const f = (((sn * 0.75 + k / n + k * 0.13) % 1) + 1) % 1;
							const cx = x0 + ((k + 0.5) * w) / n;
							const R = Math.min(w / n / 3, 12);
							if (f < 0.4) {
								const rr = R * (0.3 + 0.7 * (f / 0.4));
								return <path key={k} d={damla(cx, y0 + rr * 1.8, rr)} fill={suRenk} />;
							}
							const d = (f - 0.4) / 0.6;
							const cy = y0 + R * 1.8 + (H - R * 2.8) * d * d;
							return <path key={k} d={damla(cx, cy, R)} fill={suRenk} opacity={1 - ara(d, [0.85, 1], [0, 1])} />;
						})}
					</g>
				);
			}
			default:
				return null;
		}
	};

	// yazılar (HTML): yazı öğeleri, kutu içi yazılar, ölçü yazıları
	const yaziCiz = (o: DetayOge, i: number): React.ReactNode => {
		const g = op(o);
		if (g <= 0.001) return null;
		const [dx, dy] = kayma(o);
		const vr = vurgulu(o);
		if (o.tur === 'yazi' && o.metin) {
			const stil = o.stil ?? 'not';
			const {boy} = yaziOlcu(o.metin, stil, o.boy);
			const k = yaziKutusu(o);
			const hiza = o.hiza ?? 'orta';
			return (
				<div key={`y${i}`} style={{position: 'absolute', left: (hiza === 'sol' ? k.x0 : hiza === 'sag' ? k.x1 - 1200 / B : (k.x0 + k.x1) / 2 - 600 / B) * B + dx, width: 1200, top: k.y0 * B + dy, height: (k.y1 - k.y0) * B, textAlign: hiza === 'sol' ? 'left' : hiza === 'sag' ? 'right' : 'center', opacity: g, ...yaziStil(stil, boy, vr ? 'hata' : o.renk)}}>
					{o.metin}
				</div>
			);
		}
		if (o.tur === 'kutu' && o.metin) {
			const {boy, stil} = kutuYazisi(o);
			return (
				<div key={`y${i}`} style={{position: 'absolute', left: o.x! * B + dx, width: o.g! * B, top: o.y! * B + dy, height: o.h! * B, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', opacity: g, ...yaziStil(stil, boy, vr ? 'hata' : undefined)}}>
					{o.metin}
				</div>
			);
		}
		if (o.tur === 'olcu' && o.metin) {
			const q = olcuGeo(o);
			const {h} = yaziOlcu(o.metin, 'mono', OLCU_BOY);
			return (
				<div key={`y${i}`} style={{position: 'absolute', left: q.yaziMerkez[0] * B - 300 + dx, width: 600, top: q.yaziMerkez[1] * B - h / 2 + dy, textAlign: 'center', opacity: g}}>
					<span style={{...yaziStil('mono', OLCU_BOY, vr ? 'hata' : 'grafit'), padding: '0 6px', background: 'rgba(243,239,228,0.92)'}}>{o.metin}</span>
				</div>
			);
		}
		return null;
	};

	// denetim: yazı kutuları preflight'a (etiketlerle çakışma, altyazı bandı)
	etiketDenetimi(
		yazilar(ogeler).map((y) => ({metin: y.metin, x0: y.kutu.x0 * B, y0: y.kutu.y0 * B, x1: y.kutu.x1 * B, y1: y.kutu.y1 * B, kilavuz: [], op: op(ogeler[y.i])})),
	);

	const etiketler = (p.etiketler ?? []).flatMap((e) => {
		const h = hedefCoz(e.n, ogeler);
		if (!h.nokta) return [];
		const o = yumusat(ara(sn, [e.t, e.t + 0.5], [0, 1])) * (e.bitis === undefined ? 1 : ara(sn, [e.bitis, e.bitis + 0.5], [1, 0]));
		return [{e, ax: h.nokta[0] * B, ay: h.nokta[1] * B, op: o}];
	});
	// etiket sütunları çizimin yanına dizilir; boydan boya tarama (tavan, döşeme kesiti) sütunu kenara itmesin
	const govde = ogeler.filter((o) => o.tur !== 'tarama');
	const icerik = icerikKutusu(govde.length ? govde : ogeler);
	// "üst" etiket çizimin üstüne dizilir: çizim başlığın hemen altından başlıyorsa etiket başlığa ve tavan
	// taramasına biniyordu (2026-11-20) → o durumda sağ sütuna
	const ustYer = icerikKutusu(ogeler).y0 - (p.baslik ? 160 : 40) > 70;
	const kenar: DisEtiketGirdi[] = etiketler.filter((x) => x.op > 0.001).map((x) => ({ax: x.ax, ay: x.ay, metin: x.e.metin, op: x.op, yon: x.e.yon === 'ust' && !ustYer ? 'sag' : x.e.yon}));
	return (
		<AbsoluteFill style={{background: PAFTA.kagit}}>
			<AbsoluteFill style={{transform: `scale(${olc})`, transformOrigin: '50% 50%'}}>
				{p.baslik ? <div style={{position: 'absolute', left: 0, width: 1920, top: 110, textAlign: 'center', fontFamily: TEKNIK, fontSize: 32, letterSpacing: 3, color: PAFTA.grafitAcik, opacity: ara(sn, [0, 0.3], [0.6, 1])}}>{p.baslik}</div> : null}
				<svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
					{ogeler.map(ciz)}
				</svg>
				{ogeler.map(yaziCiz)}
				<KenarEtiketleri etiketler={kenar} kutu={icerik} />
				{etiketler.map((x, i) => (x.e.delta ? <Delta key={i} x={x.ax + 24} y={x.ay - 34} n={x.e.delta} op={x.op} /> : null))}
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
