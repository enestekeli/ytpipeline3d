/** 軒 kalibrasyonu — anahtar kareli kamera yolu (Catmull-Rom) + 3D→ekran izdüşümü. */
import {useThree} from '@react-three/fiber';
import React, {useLayoutEffect} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';

export type V3 = [number, number, number];
export type Anahtar = {t: number; p: V3; h: V3; fov?: number};

const cr = (p0: number, p1: number, p2: number, p3: number, u: number) =>
	0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);

/** sn → {p, h, fov}. Anahtarlar saniye sırasında olmalı. */
export const kameraYolu = (A: Anahtar[]) => (sn: number) => {
	let i = 0;
	while (i < A.length - 2 && sn >= A[i + 1].t) i++;
	const u0 = Math.min(1, Math.max(0, (sn - A[i].t) / (A[i + 1].t - A[i].t)));
	const u = u0 * u0 * (3 - 2 * u0) * 0.5 + u0 * 0.5;
	const a = A[Math.max(0, i - 1)];
	const b = A[i];
	const c = A[i + 1];
	const d = A[Math.min(A.length - 1, i + 2)];
	const k = (s: 'p' | 'h') => [0, 1, 2].map((j) => cr(a[s][j], b[s][j], c[s][j], d[s][j], u)) as V3;
	const fov = cr(a.fov ?? 30, b.fov ?? 30, c.fov ?? 30, d.fov ?? 30, u);
	return {p: k('p'), h: k('h'), fov};
};

export type KameraAn = ReturnType<ReturnType<typeof kameraYolu>>;

/** Sahne içi kamera: yol(saniye). ofset = bu sekansın küresel başlangıç saniyesi. */
export const Kamera: React.FC<{yol: (sn: number) => KameraAn; ofset?: number}> = ({yol, ofset = 0}) => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	useLayoutEffect(() => {
		const {p, h, fov} = yol(ofset + frame / fps);
		camera.fov = fov;
		camera.near = 0.3;
		camera.far = 600;
		camera.position.set(...p);
		camera.lookAt(...h);
		camera.updateProjectionMatrix();
	}, [frame, fps, camera, yol, ofset]);
	return null;
};

/** 3D noktayı ekran pikseline çevirir (2D etiketler için). */
export const izdus = (an: KameraAn, nokta: V3, w = 1920, h = 1080, kaydir = 0) => {
	const cam = new THREE.PerspectiveCamera(an.fov, w / h, 0.3, 600);
	if (kaydir) cam.setViewOffset(w, h, 0, kaydir, w, h);
	cam.position.set(...an.p);
	cam.lookAt(...an.h);
	cam.updateMatrixWorld();
	cam.updateProjectionMatrix();
	const v = new THREE.Vector3(...nokta).project(cam);
	return {x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h};
};
