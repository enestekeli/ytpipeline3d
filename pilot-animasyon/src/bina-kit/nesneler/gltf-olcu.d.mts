type V3 = [number, number, number];
type Kutu6 = [number, number, number, number, number, number];
export type GltfEksen = 'y' | 'z';

export const GLTF_PAY: number;
export function eksenCevir(x: number, y: number, z: number, eksen?: GltfEksen, don?: number): V3;
export function modelKutusu(diziler: ArrayLike<number>[], ayar?: {eksen?: GltfEksen; don?: number}): Kutu6;
export function modelYerlesim(bb: Kutu6, kutu: Kutu6, yer?: 'zemin' | 'duvar' | 'tavan'): {olcek: number; kayma: V3; dolu: V3; kutu: Kutu6};
